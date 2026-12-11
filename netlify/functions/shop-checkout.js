// netlify/functions/shop-checkout.js
// Panier du site → commande « en attente » + paiement SumUp (Hosted Checkout).
//
// Sécurité :
//  - Les prix, les frais de port et le stock sont relus en base : rien n'est pris au navigateur
//    à part les variantes choisies, les quantités et les coordonnées.
//  - Le stock n'est retiré qu'au paiement confirmé (shop_mark_paid), après vérification chez SumUp.
//  - Code promo : revérifié et recalculé ici (lib/shop.js checkPromo), remise sur les produits seulement.
//  - La clé SumUp reste côté serveur (variable d'env SUMUP_API_KEY).

const {
  supabaseAdmin, json, cors, shippingFor, sumupReady, sumup, checkPromo, SITE_URL, FUNCTIONS_URL,
} = require('./lib/shop');

const MAX_LINES = 30;
const MAX_QTY = 20;

function clean(v, max = 200) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors(event), body: '' };
  if (event.httpMethod !== 'POST') return json(event, 405, { error: 'Méthode non autorisée' });

  if (!sumupReady()) {
    return json(event, 503, { error: 'Le paiement en ligne ouvre très bientôt. En attendant, les pièces sont disponibles à la salle.' });
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(event, 400, { error: 'Requête invalide' }); }

  // ── Coordonnées ─────────────────────────────────────────────
  const name = clean(body.customer?.name, 120);
  const email = clean(body.customer?.email, 200).toLowerCase();
  const phone = clean(body.customer?.phone, 40);
  const delivery = body.delivery === 'poste' ? 'poste' : 'salle';
  if (body.website) return json(event, 400, { error: 'Requête invalide' }); // champ piège anti-robots
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(event, 400, { error: 'Merci de renseigner ton nom et un email valide.' });
  }
  let address = null;
  if (delivery === 'poste') {
    address = {
      line1: clean(body.address?.line1, 200),
      line2: clean(body.address?.line2, 200),
      zip: clean(body.address?.zip, 12),
      city: clean(body.address?.city, 100),
    };
    if (!address.line1 || !/^\d{5}$/.test(address.zip) || !address.city) {
      return json(event, 400, { error: 'Adresse de livraison incomplète (adresse, code postal à 5 chiffres, ville).' });
    }
  }

  // ── Panier : regroupe par variante et borne les quantités ───
  const wanted = new Map();
  for (const it of Array.isArray(body.items) ? body.items.slice(0, MAX_LINES) : []) {
    const id = clean(it?.variant_id, 40);
    const qty = parseInt(it?.qty, 10);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !(qty > 0)) continue;
    wanted.set(id, Math.min(MAX_QTY, (wanted.get(id) || 0) + qty));
  }
  if (!wanted.size) return json(event, 400, { error: 'Ton panier est vide.' });

  const { data: variants, error: vErr } = await supabaseAdmin
    .from('shop_variants')
    .select('id, color, size, stock, product:shop_products(id, name, price_cents, status)')
    .in('id', [...wanted.keys()]);
  if (vErr) { console.error('[shop-checkout]', vErr); return json(event, 500, { error: 'Erreur serveur, réessaie dans un instant.' }); }

  const lines = [];
  const problems = [];
  for (const [id, qty] of wanted) {
    const v = (variants || []).find((x) => x.id === id);
    if (!v || !v.product || v.product.status !== 'active') { problems.push({ variant_id: id, stock: 0 }); continue; }
    if (v.stock < qty) { problems.push({ variant_id: id, stock: v.stock, name: `${v.product.name} ${v.color ? v.color + ' ' : ''}${v.size}` }); continue; }
    lines.push({ variant: v, qty });
  }
  if (problems.length) {
    return json(event, 409, {
      error: 'Une partie de ton panier n’est plus disponible dans la quantité demandée. Le panier a été mis à jour.',
      stock: problems,
    });
  }

  const subtotal = lines.reduce((a, l) => a + l.variant.product.price_cents * l.qty, 0);

  // ── Code promo (facultatif, un seul par commande) ───────────
  let promoCode = null;
  let discount = 0;
  if (body.promo_code) {
    const r = await checkPromo(body.promo_code, lines.map((l) => ({
      product_id: l.variant.product.id, price_cents: l.variant.product.price_cents, qty: l.qty,
    })));
    if (r.error) return json(event, 400, { error: r.error, promo_invalid: true });
    promoCode = r.promo.code;
    discount = r.discount;
  }

  // Livraison offerte dès 100 € d'articles, remise déduite
  const shipping = shippingFor(delivery, subtotal - discount);
  const total = subtotal - discount + shipping;
  if (total < 100) return json(event, 400, { error: 'Le montant à payer doit être d’au moins 1 €.', promo_invalid: !!promoCode });

  // ── Commande en attente ─────────────────────────────────────
  const { data: order, error: oErr } = await supabaseAdmin
    .from('shop_orders')
    .insert({
      channel: 'web', status: 'pending', customer_name: name, email, phone: phone || null,
      delivery, address, subtotal_cents: subtotal, shipping_cents: shipping, total_cents: total,
      promo_code: promoCode, discount_cents: discount,
    })
    .select('id, number, public_token')
    .single();
  if (oErr) { console.error('[shop-checkout]', oErr); return json(event, 500, { error: 'Erreur serveur, réessaie dans un instant.' }); }

  const { error: iErr } = await supabaseAdmin.from('shop_order_items').insert(
    lines.map((l) => ({
      order_id: order.id,
      variant_id: l.variant.id,
      product_name: l.variant.product.name,
      color: l.variant.color || '',
      size: l.variant.size,
      unit_price_cents: l.variant.product.price_cents,
      qty: l.qty,
    }))
  );
  if (iErr) {
    console.error('[shop-checkout]', iErr);
    await supabaseAdmin.from('shop_orders').update({ status: 'failed' }).eq('id', order.id);
    return json(event, 500, { error: 'Erreur serveur, réessaie dans un instant.' });
  }

  // ── Paiement SumUp (page hébergée, 30 min) ──────────────────
  try {
    const co = await sumup('/v0.1/checkouts', {
      method: 'POST',
      body: JSON.stringify({
        checkout_reference: order.id,
        amount: total / 100,
        currency: 'EUR',
        merchant_code: process.env.SUMUP_MERCHANT_CODE,
        description: `Upside Down · commande ${order.number}`,
        return_url: `${FUNCTIONS_URL}/.netlify/functions/shop-sumup-webhook`,
        redirect_url: `${SITE_URL}/shop?commande=${order.public_token}`,
        hosted_checkout: { enabled: true },
      }),
    });
    if (!co?.id || !co?.hosted_checkout_url) throw new Error('Réponse SumUp sans lien de paiement');
    await supabaseAdmin.from('shop_orders').update({ sumup_checkout_id: co.id }).eq('id', order.id);
    return json(event, 200, { url: co.hosted_checkout_url, number: order.number });
  } catch (e) {
    console.error('[shop-checkout] SumUp', e.status, JSON.stringify(e.data || e.message));
    await supabaseAdmin.from('shop_orders').update({ status: 'failed', admin_note: 'Création du paiement SumUp impossible' }).eq('id', order.id);
    return json(event, 502, { error: 'Le paiement SumUp est momentanément indisponible. Réessaie dans quelques minutes.' });
  }
};
