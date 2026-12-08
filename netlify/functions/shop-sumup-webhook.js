// netlify/functions/shop-sumup-webhook.js
// Notification SumUp « CHECKOUT_STATUS_CHANGED » (adresse donnée en return_url à la création du paiement).
// Le contenu reçu n'est jamais cru tel quel : on relit le paiement chez SumUp avant de valider la commande.
// Répondre 2xx vite ; une erreur 5xx fait réessayer SumUp (1 min, 5 min, 20 min, 2 h).

const { supabaseAdmin, syncOrderWithSumup } = require('./lib/shop');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: '' };

  let payload = {};
  try { payload = JSON.parse(event.body || '{}'); } catch (_) { return { statusCode: 200, body: '' }; }
  if (payload.event_type && payload.event_type !== 'CHECKOUT_STATUS_CHANGED') return { statusCode: 200, body: '' };
  const checkoutId = String(payload.id || '').slice(0, 80);
  if (!checkoutId) return { statusCode: 200, body: '' };

  const { data: order } = await supabaseAdmin
    .from('shop_orders')
    .select('id, number, status, total_cents, sumup_checkout_id')
    .eq('sumup_checkout_id', checkoutId)
    .maybeSingle();
  if (!order) return { statusCode: 200, body: '' }; // paiement qui ne vient pas de la boutique

  try {
    await syncOrderWithSumup(order);
    return { statusCode: 200, body: '' };
  } catch (e) {
    console.error('[shop-sumup-webhook]', order.number, e.status, JSON.stringify(e.data || e.message));
    return { statusCode: 500, body: '' };
  }
};
