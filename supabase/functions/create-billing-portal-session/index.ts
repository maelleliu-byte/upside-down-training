// Ouvre le portail client Stripe pour qu'un athlète change sa carte bancaire
// (carte expirée, refusée…) SANS recréer d'abonnement.
//
// Body : { programme_id }
// Retour : { url } → page Stripe sécurisée « Mettre à jour le moyen de paiement »
//
// Stripe Connect : l'abonnement vit sur le compte du studio, donc le portail
// est ouvert sur ce compte. Si le studio n'a pas encore de configuration de
// portail, on en crée une (changement de carte + historique des factures,
// pas de résiliation en libre-service).

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const STRIPE_SECRET_KEY = Deno.env.get('STRIPE_SECRET_KEY')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const APP_URL = Deno.env.get('APP_URL') || 'http://localhost:3000';

const stripe = new Stripe(STRIPE_SECRET_KEY, {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
});

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'No auth' }, 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) return json({ error: 'Invalid token' }, 401);

    const { programme_id } = await req.json();
    if (!programme_id) return json({ error: 'programme_id required' }, 400);

    const { data: programme } = await supabase
      .from('programmes')
      .select('id, studio_id')
      .eq('id', programme_id)
      .maybeSingle();
    if (!programme) return json({ error: 'Programme introuvable' }, 404);

    // Même règle que create-checkout-session pour choisir le compte Stripe
    let stripeAccountId: string | null = null;
    let studioSlug: string | null = null;
    if (programme.studio_id) {
      const { data: studio } = await supabase
        .from('studios')
        .select('stripe_account_id, stripe_onboarding_complete, slug')
        .eq('id', programme.studio_id)
        .single();
      if (studio?.stripe_account_id && studio?.stripe_onboarding_complete) {
        stripeAccountId = studio.stripe_account_id;
        studioSlug = studio.slug;
      }
    }
    const connectOptions = stripeAccountId ? { stripeAccount: stripeAccountId } : undefined;

    // Client Stripe de l'athlète sur ce compte
    let q = supabase
      .from('stripe_customers')
      .select('stripe_customer_id')
      .eq('user_id', user.id);
    q = stripeAccountId ? q.eq('stripe_account_id', stripeAccountId) : q.is('stripe_account_id', null);
    const { data: existing } = await q.maybeSingle();
    let customerId: string | null = existing?.stripe_customer_id || null;

    // Anciens abonnements (créés avant la table stripe_customers) : recherche par email
    if (!customerId) {
      const emails = [user.email];
      const { data: me } = await supabase
        .from('profiles').select('parent_id').eq('id', user.id).maybeSingle();
      if (me?.parent_id) {
        const { data: parent } = await supabase
          .from('profiles').select('email').eq('id', me.parent_id).maybeSingle();
        if (parent?.email) emails.unshift(parent.email);
      }
      for (const email of emails.filter(Boolean)) {
        const list = await stripe.customers.list({ email: email!, limit: 1 }, connectOptions);
        if (list.data[0]) { customerId = list.data[0].id; break; }
      }
    }
    if (!customerId) return json({ error: 'Aucun abonnement Stripe trouvé pour ce compte' }, 404);

    const returnUrl = `${studioSlug ? `${APP_URL}/${studioSlug}` : APP_URL}?portal=return`;

    let session;
    try {
      session = await stripe.billingPortal.sessions.create(
        { customer: customerId, return_url: returnUrl },
        connectOptions
      );
    } catch (e) {
      // Pas de configuration de portail sur ce compte → on en crée une et on réessaie
      const msg = (e as Error).message || '';
      if (!/configuration/i.test(msg)) throw e;
      const config = await stripe.billingPortal.configurations.create(
        {
          business_profile: {},
          features: {
            payment_method_update: { enabled: true },
            invoice_history: { enabled: true },
          },
        },
        connectOptions
      );
      session = await stripe.billingPortal.sessions.create(
        { customer: customerId, return_url: returnUrl, configuration: config.id },
        connectOptions
      );
    }

    return json({ url: session.url });
  } catch (e) {
    console.error('billing portal error', e);
    return json({ error: (e as Error).message }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}
