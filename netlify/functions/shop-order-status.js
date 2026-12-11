// netlify/functions/shop-order-status.js
// Page « merci » du site : GET ?t=<lien de suivi> → état de la commande.
// Vérifie aussi le paiement chez SumUp si le webhook n'est pas encore arrivé.
// Ne renvoie ni l'email, ni le téléphone, ni l'adresse du client.

const { supabaseAdmin, json, cors, syncOrderWithSumup } = require('./lib/shop');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors(event), body: '' };
  if (event.httpMethod !== 'GET') return json(event, 405, { error: 'Méthode non autorisée' });

  const token = String(event.queryStringParameters?.t || '');
  if (!/^[0-9a-f-]{36}$/i.test(token)) return json(event, 404, { error: 'Commande introuvable' });

  const { data: order } = await supabaseAdmin
    .from('shop_orders')
    .select('id, number, status, delivery, subtotal_cents, shipping_cents, total_cents, promo_code, discount_cents, sumup_checkout_id, customer_name, created_at, cancel_reason, refund_status, tracking')
    .eq('public_token', token)
    .maybeSingle();
  if (!order) return json(event, 404, { error: 'Commande introuvable' });

  let status = order.status;
  try { status = await syncOrderWithSumup(order); } catch (e) { console.error('[shop-order-status]', e.status, e.message); }
  const { data: after } = await supabaseAdmin.from('shop_orders').select('cancel_reason, refund_status, tracking').eq('id', order.id).single();

  const { data: items } = await supabaseAdmin
    .from('shop_order_items')
    .select('product_name, color, size, qty, unit_price_cents')
    .eq('order_id', order.id);

  return json(event, 200, {
    number: order.number,
    status,
    delivery: order.delivery,
    first_name: (order.customer_name || '').split(' ')[0],
    subtotal_cents: order.subtotal_cents,
    shipping_cents: order.shipping_cents,
    promo_code: order.promo_code,
    discount_cents: order.discount_cents || 0,
    total_cents: order.total_cents,
    sold_out: after && after.cancel_reason ? after.cancel_reason : null,
    refunded: !!(after && after.refund_status === 'done'),
    tracking: after ? after.tracking : null,
    items: items || [],
  });
};
