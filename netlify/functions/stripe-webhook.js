// netlify/functions/stripe-webhook.js
// Webhook Stripe — supporte multi-tenant (tous les studios)
// Plus besoin de table PRICE_TO_SLUG codée en dur

const { createClient } = require('@supabase/supabase-js');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { notifyPurchase, notifyPaymentFailed } = require('./lib/mailer');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const sig = event.headers['stripe-signature'];
  let stripeEvent;

  try {
    stripeEvent = stripe.webhooks.constructEvent(
      event.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature error:', err.message);
    return { statusCode: 400, body: `Webhook Error: ${err.message}` };
  }

  // ── PAIEMENT RÉUSSI ──────────────────────────────────────────
  if (
    stripeEvent.type === 'checkout.session.completed' ||
    stripeEvent.type === 'invoice.payment_succeeded'
  ) {
    const obj = stripeEvent.data.object;

    // Récupérer le priceId
    let priceId = null;
    const lineItem = obj.lines?.data?.[0];
    if (lineItem) {
      priceId = lineItem.price?.id || lineItem.plan?.id;
    }
    // Pour checkout.session.completed le price est dans les metadata ou line_items
    if (!priceId && obj.metadata?.price_id) {
      priceId = obj.metadata.price_id;
    }

    // Récupérer l'email
    let email = obj.customer_email || obj.customer_details?.email;
    if (!email && obj.customer) {
      try {
        const customer = await stripe.customers.retrieve(
          obj.customer,
          // Si c'est un compte Connect, préciser le stripeAccount
          stripeEvent.account ? { stripeAccount: stripeEvent.account } : {}
        );
        email = customer.email;
      } catch (e) {
        console.log('Could not retrieve customer:', e.message);
      }
    }

    // Récupérer athlete_id depuis les metadata (mis par create-checkout-session)
    const athleteId = obj.metadata?.athlete_id || null;

    console.log('Email:', email, 'PriceId:', priceId, 'AthleteId:', athleteId);

    if (!priceId) {
      console.log('No priceId found');
      return { statusCode: 200, body: 'OK' };
    }

    // Trouver le programme via stripe_price_id en DB (marche pour TOUS les studios)
    const PROG_FIELDS = 'id, name, slug, studio_id, price_monthly, price_oneshot';

    const { data: programme } = await supabase
      .from('programmes')
      .select(PROG_FIELDS)
      .eq('stripe_price_id', priceId)
      .maybeSingle();

    // Fallback : ancienne table PRICE_TO_SLUG pour tes programmes Upside Down existants
    const LEGACY_PRICE_TO_SLUG = {
      'price_1TThBIGfW5FegIxCy3Bd5zmi': 'affiliate',
      'price_1TThDzGfW5FegIxCGRb4q1tN': 'training',
      'price_1TVVEsGfW5FegIxCD0fssSlu': 'hyrox',
      'price_1TVVFiGfW5FegIxCmwl0GkBV': 'kids',
    };

    let programmeRow = programme || null;
    let programmeId = programme?.id;
    let studioId = programme?.studio_id;

    if (!programmeId) {
      // Essayer le fallback legacy
      const legacySlug = LEGACY_PRICE_TO_SLUG[priceId];
      if (legacySlug) {
        const { data: legacyProg } = await supabase
          .from('programmes')
          .select(PROG_FIELDS)
          .eq('slug', legacySlug)
          .maybeSingle();
        programmeRow = legacyProg || null;
        programmeId = legacyProg?.id;
        studioId = legacyProg?.studio_id;
      }
    }

    if (!programmeId) {
      console.log('No programme found for price:', priceId);
      return { statusCode: 200, body: 'OK' };
    }

    // Trouver le profil : d'abord par athleteId (metadata), sinon par email
    let profileId = athleteId;
    if (!profileId && email) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single();
      profileId = profile?.id;
    }

    if (!profileId) {
      console.log('No profile found for email:', email);
      return { statusCode: 200, body: 'OK' };
    }

    // État de l'accès AVANT l'upsert : sert à ne notifier qu'une seule fois
    // (checkout.session.completed + invoice.payment_succeeded arrivent tous
    //  les deux sur un premier achat, puis tous les mois au renouvellement)
    const { data: existingAccess } = await supabase
      .from('programme_access')
      .select('id, expires_at')
      .eq('athlete_id', profileId)
      .eq('programme_id', programmeId)
      .maybeSingle();

    const wasExpired =
      !!existingAccess?.expires_at &&
      new Date(existingAccess.expires_at) <= new Date();
    const isNewAccess = !existingAccess || wasExpired;

    // Donner l'accès
    const { error } = await supabase
      .from('programme_access')
      .upsert(
        { athlete_id: profileId, programme_id: programmeId },
        { onConflict: 'athlete_id,programme_id' }
      );

    if (error) {
      console.error('Error granting access:', error);
      return { statusCode: 500, body: 'Error' };
    }

    console.log(`✅ Accès accordé : ${email || profileId} → programme ${programmeId}`);

    // ── NOTIFICATION INTERNE ───────────────────────────────────
    if (isNewAccess) {
      try {
        const { data: fullProfile } = await supabase
          .from('profiles')
          .select('id, email, full_name, role, studio_id')
          .eq('id', profileId)
          .maybeSingle();

        if (fullProfile) {
          await notifyPurchase(supabase, {
            profile: fullProfile,
            programme: programmeRow || { id: programmeId, studio_id: studioId },
            renewal: wasExpired,
          });
        }
      } catch (e) {
        // Jamais bloquant : le paiement reste traité même si le mail échoue
        console.error('Notif achat non envoyée :', e.message);
      }
    }
  }

  // ── PRÉLÈVEMENT REFUSÉ (carte expirée, refusée…) ─────────────
  // Sans ça, l'athlète n'était jamais prévenu : Stripe finissait par résilier
  // l'abonnement et il devait en recréer un. On lui envoie le lien Stripe
  // pour payer avec une nouvelle carte, l'abonnement existant continue.
  if (stripeEvent.type === 'invoice.payment_failed') {
    const invoice = stripeEvent.data.object;
    const opts = stripeEvent.account ? { stripeAccount: stripeEvent.account } : undefined;

    // API Stripe ≥ 2025-03-31 (basil) : l'abonnement est dans invoice.parent,
    // le prix dans line.pricing.price_details. Anciens champs gardés en repli.
    const subscriptionId =
      invoice.parent?.subscription_details?.subscription || invoice.subscription || null;

    // Mail au 1er échec puis à la dernière tentative (pas à chaque relance)
    const lastAttempt = !invoice.next_payment_attempt;
    if (subscriptionId && (invoice.attempt_count <= 1 || lastAttempt)) {
      try {
        // La carte saisie pour régler cette facture devient la carte de l'abonnement
        await stripe.subscriptions.update(
          subscriptionId,
          { payment_settings: { save_default_payment_method: 'on_subscription' } },
          opts
        );
      } catch (e) {
        console.error('save_default_payment_method non appliqué :', e.message);
      }

      try {
        const line = invoice.lines?.data?.[0];
        const priceRef = line?.pricing?.price_details?.price || line?.price || line?.plan;
        const priceId = typeof priceRef === 'string' ? priceRef : priceRef?.id;
        let programme = null;
        if (priceId) {
          const { data } = await supabase
            .from('programmes')
            .select('id, name, slug, studio_id')
            .eq('stripe_price_id', priceId)
            .maybeSingle();
          programme = data;
        }
        const amount =
          invoice.amount_due != null
            ? `${(invoice.amount_due / 100).toFixed(2).replace('.', ',')} €`
            : null;
        await notifyPaymentFailed(supabase, {
          email: invoice.customer_email,
          name: invoice.customer_name,
          programme,
          amount,
          payUrl: invoice.hosted_invoice_url,
          lastAttempt,
        });
      } catch (e) {
        console.error('Notif paiement refusé non envoyée :', e.message);
      }
    }
  }

  // ── RÉSILIATION ──────────────────────────────────────────────
  if (stripeEvent.type === 'customer.subscription.deleted') {
    const subscription = stripeEvent.data.object;
    const priceId = subscription.items?.data?.[0]?.price?.id;
    const customerId = subscription.customer;

    let email = null;
    try {
      const customer = await stripe.customers.retrieve(
        customerId,
        stripeEvent.account ? { stripeAccount: stripeEvent.account } : {}
      );
      email = customer.email;
    } catch (e) {
      console.log('Could not retrieve customer for deletion:', e.message);
    }

    if (!priceId) {
      return { statusCode: 200, body: 'OK' };
    }

    // Trouver le programme
    let programmeId = null;
    const { data: programme } = await supabase
      .from('programmes')
      .select('id')
      .eq('stripe_price_id', priceId)
      .maybeSingle();
    programmeId = programme?.id;

    // Fallback legacy
    if (!programmeId) {
      const LEGACY_PRICE_TO_SLUG = {
        'price_1TThBIGfW5FegIxCy3Bd5zmi': 'affiliate',
        'price_1TThDzGfW5FegIxCGRb4q1tN': 'training',
        'price_1TVVEsGfW5FegIxCD0fssSlu': 'hyrox',
        'price_1TVVFiGfW5FegIxCmwl0GkBV': 'kids',
      };
      const legacySlug = LEGACY_PRICE_TO_SLUG[priceId];
      if (legacySlug) {
        const { data: legacyProg } = await supabase
          .from('programmes')
          .select('id')
          .eq('slug', legacySlug)
          .maybeSingle();
        programmeId = legacyProg?.id;
      }
    }

    if (!email || !programmeId) {
      console.log('Missing email or programme for deletion');
      return { statusCode: 200, body: 'OK' };
    }

    // ── GARDE-FOU ──────────────────────────────────────────────
    // Un athlète peut avoir plusieurs abonnements successifs sur le même
    // programme (résiliation puis reprise, échec de carte puis réabonnement).
    // Stripe annule l'ANCIEN plus tard : sans cette vérification on couperait
    // l'accès à quelqu'un qui paie toujours via son abonnement récent.
    let hasOtherActiveSub = null; // null = vérification impossible
    try {
      const subs = await stripe.subscriptions.list(
        { customer: customerId, status: 'all', limit: 100 },
        stripeEvent.account ? { stripeAccount: stripeEvent.account } : {}
      );
      hasOtherActiveSub = subs.data.some(
        (s) =>
          s.id !== subscription.id &&
          ['active', 'trialing'].includes(s.status) &&
          s.items?.data?.some((i) => i.price?.id === priceId)
      );
    } catch (e) {
      console.error('Impossible de lister les abonnements Stripe :', e.message);
    }

    if (hasOtherActiveSub !== false) {
      // Soit il reste un abonnement actif, soit on n'a pas pu vérifier :
      // dans le doute on garde l'accès (une révocation à tort est bien plus
      // pénible qu'un accès laissé ouvert, qui se retire à la main).
      console.log(
        hasOtherActiveSub === true
          ? `⏭️ Accès conservé : ${email} a un autre abonnement actif sur ${priceId}`
          : `⏭️ Accès conservé par précaution : vérification Stripe impossible pour ${email}`
      );
      return { statusCode: 200, body: 'OK' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', email)
      .single();

    if (profile) {
      await supabase
        .from('programme_access')
        .delete()
        .eq('athlete_id', profile.id)
        .eq('programme_id', programmeId);

      console.log(`🚫 Accès révoqué : ${email} → programme ${programmeId}`);
    }
  }

  return { statusCode: 200, body: 'OK' };
};
