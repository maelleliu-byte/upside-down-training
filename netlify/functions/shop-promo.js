// netlify/functions/shop-promo.js
// Shop → panier : vérifie un code promo pour les articles du panier.
// Renvoie la règle (type, valeur, produits concernés, minimum) pour que le panier affiche
// la remise ; elle est de toute façon recalculée par shop-checkout au moment de payer.
// Le public ne lit jamais la table des codes : seul un code exact saisi est vérifié ici.

const { supabaseAdmin, json, cors, checkPromo, promoRule } = require('./lib/shop');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors(event), body: '' };
  if (event.httpMethod !== 'POST') return json(event, 405, { error: 'Méthode non autorisée' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(event, 400, { error: 'Requête invalide' }); }

  const items = (Array.isArray(body.items) ? body.items.slice(0, 30) : [])
    .map((it) => ({ id: String(it?.variant_id || ''), qty: Math.min(20, parseInt(it?.qty, 10) || 0) }))
    .filter((it) => /^[0-9a-f-]{36}$/i.test(it.id) && it.qty > 0);
  if (!items.length) return json(event, 400, { error: 'Ton panier est vide.' });

  const { data: variants, error } = await supabaseAdmin
    .from('shop_variants')
    .select('id, product:shop_products(id, price_cents, status)')
    .in('id', items.map((i) => i.id));
  if (error) { console.error('[shop-promo]', error); return json(event, 500, { error: 'Vérification du code impossible, réessaie.' }); }

  const lines = items
    .map((i) => ({ v: (variants || []).find((x) => x.id === i.id), qty: i.qty }))
    .filter((l) => l.v && l.v.product && l.v.product.status === 'active')
    .map((l) => ({ product_id: l.v.product.id, price_cents: l.v.product.price_cents, qty: l.qty }));

  const r = await checkPromo(body.code, lines);
  if (r.error) return json(event, 400, { error: r.error });
  return json(event, 200, { rule: promoRule(r.promo), discount_cents: r.discount });
};
