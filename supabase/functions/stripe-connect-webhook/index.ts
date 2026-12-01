// Webhook Stripe Connect : événements des comptes Stripe des studios externes
// (onboarding, paiements athlètes, résiliations, prélèvements refusés).
// Endpoint Stripe « comptes connectés » → /functions/v1/stripe-connect-webhook

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature',
};

const STRIPE_SECRET_KEY = Deno.env.get('STRIPE_SECRET_KEY');
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM_EMAIL =
  Deno.env.get('NOTIFY_FROM') || 'Upside Down Training <notifications@send.upsidedown-training.fr>';
const ADMINS = (Deno.env.get('NOTIFY_TO') || 'upsidedowntraining0@gmail.com')
  .split(',').map((s) => s.trim()).filter(Boolean);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL'),
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  );

  const webhookSecret = Deno.env.get('STRIPE_CONNECT_WEBHOOK_SECRET');
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');

  if (!sig || !webhookSecret) return new Response('Missing signature', { status: 400 });

  // Vérification HMAC-SHA256
  const parts = sig.split(',');
  const tPart = parts.find(p => p.startsWith('t='));
  const v1Parts = parts.filter(p => p.startsWith('v1='));
  if (!tPart || !v1Parts.length) return new Response('Invalid signature format', { status: 400 });

  const timestamp = tPart.slice(2);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${body}`));
  const computedSig = Array.from(new Uint8Array(signatureBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
  const isValid = v1Parts.some(p => p.slice(3) === computedSig);
  if (!isValid) return new Response('Invalid signature', { status: 400 });

  let event: any;
  try { event = JSON.parse(body); } catch { return new Response('Invalid JSON', { status: 400 }); }

  console.log('Connect webhook event:', event.type, 'account:', event.account);

  // ── Onboarding studio ──────────────────────────────────────────────
  if (event.type === 'account.updated') {
    const account = event.data.object;
    const onboardingComplete = account.charges_enabled === true && account.details_submitted === true;
    const { error } = await supabase
      .from('studios')
      .update({ stripe_onboarding_complete: onboardingComplete })
      .eq('stripe_account_id', account.id);
    if (error) console.error('Error updating studio:', error);
    else console.log(`Studio ${account.id}: onboarding_complete=${onboardingComplete}`);
  }

  // ── Studio déconnecté ──────────────────────────────────────────────
  if (event.type === 'account.application.deauthorized') {
    await supabase
      .from('studios')
      .update({ stripe_account_id: null, stripe_onboarding_complete: false })
      .eq('stripe_account_id', event.account);
    console.log(`Studio deauthorized: ${event.account}`);
  }

  // ── Paiement athlète : déverrouiller l'accès au programme ─────────
  if (event.type === 'checkout.session.completed' || event.type === 'invoice.payment_succeeded') {
    const obj = event.data.object;

    // Récupérer user_id et programme_slug depuis les metadata
    const meta = obj.metadata || obj.subscription_details?.metadata || {};
    const userId = meta.supabase_user_id;
    const progSlug = meta.programme_slug;

    console.log('Payment event - userId:', userId, 'progSlug:', progSlug);

    if (!userId || !progSlug) {
      console.log('Missing metadata, skipping');
      return new Response(JSON.stringify({ received: true }), { headers: corsHeaders });
    }

    // Trouver le programme
    const { data: programme } = await supabase
      .from('programmes')
      .select('id')
      .eq('slug', progSlug)
      .single();

    if (!programme) {
      console.log('Programme not found for slug:', progSlug);
      return new Response(JSON.stringify({ received: true }), { headers: corsHeaders });
    }

    // Déverrouiller l'accès
    const { error } = await supabase
      .from('programme_access')
      .upsert({ athlete_id: userId, programme_id: programme.id }, { onConflict: 'athlete_id,programme_id' });

    if (error) console.error('Error granting access:', error);
    else console.log(`Access granted: user ${userId} → programme ${progSlug}`);
  }

  // ── Prélèvement refusé (carte expirée, refusée…) ──────────────────
  // L'athlète reçoit le lien Stripe pour régler avec une nouvelle carte :
  // l'abonnement continue, pas besoin d'en recréer un. Copie au coach + admins.
  if (event.type === 'invoice.payment_failed') {
    try {
      await handlePaymentFailed(supabase, event);
    } catch (e) {
      // Jamais bloquant : Stripe ne doit pas renvoyer l'événement en boucle
      console.error('payment_failed non traité :', (e as Error).message);
    }
  }

  // ── Résiliation : révoquer l'accès ────────────────────────────────
  if (event.type === 'customer.subscription.deleted') {
    const subscription = event.data.object;
    const meta = subscription.metadata || {};
    const userId = meta.supabase_user_id;
    const progSlug = meta.programme_slug;

    if (userId && progSlug) {
      const { data: programme } = await supabase
        .from('programmes').select('id').eq('slug', progSlug).single();
      if (programme) {
        await supabase
          .from('programme_access')
          .delete()
          .eq('athlete_id', userId)
          .eq('programme_id', programme.id);
        console.log(`Access revoked: user ${userId} → programme ${progSlug}`);
      }
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});

// ── Prélèvement refusé ─────────────────────────────────────────────
async function handlePaymentFailed(supabase: any, event: any) {
  const invoice = event.data.object;
  // API Stripe ≥ 2025-03-31 (basil) : l'abonnement est dans invoice.parent
  const subDetails = invoice.parent?.subscription_details || invoice.subscription_details || {};
  const subscriptionId = subDetails.subscription || invoice.subscription || null;
  if (!subscriptionId) return; // facture hors abonnement

  // Mail au 1er échec puis à la dernière tentative (pas à chaque relance)
  const lastAttempt = !invoice.next_payment_attempt;
  if (!(invoice.attempt_count <= 1 || lastAttempt)) return;

  // La carte saisie pour régler cette facture devient la carte de l'abonnement
  if (STRIPE_SECRET_KEY && event.account) {
    const res = await fetch(`https://api.stripe.com/v1/subscriptions/${subscriptionId}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
        'Stripe-Account': event.account,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'payment_settings[save_default_payment_method]=on_subscription',
    });
    if (!res.ok) console.error('save_default_payment_method non appliqué :', await res.text());
  }

  // Programme : metadata posées par create-checkout-session, sinon prix
  let programme: any = null;
  const progSlug = subDetails.metadata?.programme_slug;
  const line = invoice.lines?.data?.[0];
  const priceRef = line?.pricing?.price_details?.price || line?.price || line?.plan;
  const priceId = typeof priceRef === 'string' ? priceRef : priceRef?.id;
  if (priceId) {
    const { data } = await supabase
      .from('programmes').select('id, name, slug').eq('stripe_price_id', priceId).maybeSingle();
    programme = data;
  }
  if (!programme && progSlug) {
    const { data } = await supabase
      .from('programmes').select('id, name, slug').eq('slug', progSlug).maybeSingle();
    programme = data;
  }

  const { data: studio } = await supabase
    .from('studios').select('name, contact_email').eq('stripe_account_id', event.account).maybeSingle();

  const progName = programme?.name || programme?.slug || 'ton programme';
  const amount = invoice.amount_due != null
    ? `${(invoice.amount_due / 100).toFixed(2).replace('.', ',')} €` : null;
  const date = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
  const rows: [string, string | null][] = [
    ['Programme', progName], ['Montant', amount], ['Date', date],
  ];
  const email = invoice.customer_email;
  const name = invoice.customer_name;

  if (email && invoice.hosted_invoice_url) {
    await sendMail([email], `Paiement refusé — mets à jour ta carte (${progName})`,
      template("Ton paiement n'est pas passé", 'Action requise', rows, {
        href: invoice.hosted_invoice_url,
        label: 'Mettre à jour ma carte',
        text:
          "Le prélèvement de ton abonnement a été refusé (carte expirée ou refusée). " +
          "Pas besoin de te réabonner : clique ci-dessous pour régler avec une nouvelle carte, " +
          "elle sera utilisée pour les prochains mois." +
          (lastAttempt ? " Sans mise à jour, l'abonnement sera bientôt résilié." : ''),
      }));
  }

  const staff = [...ADMINS, ...(studio?.contact_email ? [studio.contact_email] : [])];
  await sendMail([...new Set(staff.map((e) => e.toLowerCase()))],
    `Paiement refusé : ${name || email || 'athlète'} → ${progName}`,
    template(`${name || email || 'Athlète'} → ${progName}`, 'Paiement refusé', [
      ['Athlète', name], ['Email', email], ...rows,
      ['Studio', studio?.name || null],
      ['Relance', lastAttempt ? 'Dernière tentative' : 'Stripe va réessayer'],
    ]));
}

// ── Mail (même rendu que netlify/functions/lib/mailer.js) ──────────
const APP_URL = Deno.env.get('APP_URL') || 'https://app.upsidedown-training.fr';

function esc(v: unknown) {
  if (v === null || v === undefined || v === '') return '—';
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function template(
  title: string, badge: string, rows: [string, string | null | undefined][],
  cta?: { href: string; label: string; text?: string },
) {
  const btn = cta || { href: APP_URL, label: "Ouvrir l'app" };
  const lines = rows.map(([label, value]) => `
        <tr>
          <td style="padding:6px 0;color:#8aa5a0;font-size:13px;width:120px;vertical-align:top;">${esc(label)}</td>
          <td style="padding:6px 0;color:#ffffff;font-size:14px;font-weight:600;">${esc(value)}</td>
        </tr>`).join('');
  return `<!DOCTYPE html>
<html lang="fr"><body style="margin:0;padding:24px;background:#06100e;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#0b1512;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:20px 24px;border-bottom:1px solid #1b2a26;">
        <div style="color:#2dd4bf;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">${esc(badge)}</div>
        <div style="color:#ffffff;font-size:19px;font-weight:700;margin-top:6px;">${esc(title)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lines}</table>
      </td>
    </tr>
    <tr>
      <td style="padding:0 24px 24px;">
        ${btn.text ? `<p style="margin:0 0 16px;color:#cfe0dc;font-size:14px;line-height:1.5;">${esc(btn.text)}</p>` : ''}
        <a href="${esc(btn.href)}" style="display:inline-block;background:#2dd4bf;color:#06100e;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:10px;">${esc(btn.label)}</a>
      </td>
    </tr>
  </table>
</body></html>`;
}

async function sendMail(to: string[], subject: string, html: string) {
  if (!RESEND_API_KEY) { console.warn('RESEND_API_KEY absent — email non envoyé :', subject); return; }
  if (!to.length) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM_EMAIL, to, subject, html }),
  });
  if (!res.ok) console.error('Resend', res.status, await res.text());
  else console.log('Mail envoyé →', to.join(', '), '|', subject);
}
