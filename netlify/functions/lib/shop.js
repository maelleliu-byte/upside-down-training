// netlify/functions/lib/shop.js
// Outils communs de la boutique merch (site upsidedown-training.fr/shop et /pro).
//
// Variables d'env Netlify :
//   SUPABASE_URL, SUPABASE_SERVICE_KEY  -> déjà utilisées par les autres fonctions
//   SUMUP_API_KEY                       -> clé API SumUp (secrète, jamais dans le code)
//   SUMUP_MERCHANT_CODE                 -> code marchand SumUp (ex. MCXXXXXX)
//   SHOP_SITE_URL   (optionnel)         -> https://upsidedown-training.fr par défaut
//   SHOP_FUNCTIONS_URL (optionnel)      -> URL publique de ce site Netlify (pour le webhook SumUp)
//   SHOP_ORIGINS    (optionnel)         -> origines autorisées en plus, séparées par des virgules

const { createClient } = require('@supabase/supabase-js');
const { send, template, ADMINS } = require('./mailer');

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

const SITE_URL = (process.env.SHOP_SITE_URL || 'https://upsidedown-training.fr').replace(/\/$/, '');
const FUNCTIONS_URL = (process.env.SHOP_FUNCTIONS_URL || process.env.URL || 'https://app.upsidedown-training.fr').replace(/\/$/, '');
const SUMUP_API = 'https://api.sumup.com';
// Destinataires du mail « Nouvelle commande » : les admins habituels + les gestionnaires boutique
const ORDER_TO = [...new Set([...ADMINS, 'mittagangele@gmail.com'])];

const SHIPPING_CENTS = 600;        // livraison à domicile : 6 €
const FREE_SHIPPING_CENTS = 10000; // offerte dès 100 € d'achat

const ORIGINS = [
  'https://upsidedown-training.fr',
  'https://www.upsidedown-training.fr',
  ...(process.env.SHOP_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
];

function cors(event) {
  const origin = event.headers.origin || event.headers.Origin || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(event, statusCode, body) {
  return {
    statusCode,
    headers: { ...cors(event), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body),
  };
}

function eur(cents) {
  return (cents / 100).toFixed(2).replace('.', ',') + ' €';
}

function shippingFor(delivery, subtotalCents) {
  return delivery === 'poste' && subtotalCents < FREE_SHIPPING_CENTS ? SHIPPING_CENTS : 0;
}

// ── Codes promo ───────────────────────────────────────────────
// Un code par commande, remise sur les produits seulement (jamais sur la livraison).
// lines : [{ product_id, price_cents, qty }]
function normCode(c) {
  return String(c == null ? '' : c).trim().toUpperCase().replace(/\s+/g, '').slice(0, 30);
}

// Règle publique renvoyée au site (sans compteur ni note) pour afficher la remise dans le panier
function promoRule(p) {
  return { code: p.code, kind: p.kind, value: p.value, product_ids: p.product_ids || [], min_cents: p.min_cents || 0 };
}

function promoDiscount(rule, lines) {
  const all = !rule.product_ids || !rule.product_ids.length;
  const subtotal = lines.reduce((a, l) => a + l.price_cents * l.qty, 0);
  const eligible = lines
    .filter((l) => all || rule.product_ids.includes(l.product_id))
    .reduce((a, l) => a + l.price_cents * l.qty, 0);
  if (!eligible) return { discount: 0, reason: 'products' };
  if (subtotal < (rule.min_cents || 0)) return { discount: 0, reason: 'min' };
  const d = rule.kind === 'percent' ? Math.round((eligible * rule.value) / 100) : rule.value;
  return { discount: Math.min(d, eligible), reason: null };
}

// Lit et vérifie un code (actif, dates, utilisations) puis calcule la remise pour ces lignes.
// Renvoie { promo, discount } ou { error } (message pour le client).
async function checkPromo(code, lines) {
  const c = normCode(code);
  if (!c) return { error: 'Saisis un code promo.' };
  const { data: p, error } = await supabaseAdmin.from('shop_promos').select('*').eq('code', c).maybeSingle();
  if (error) { console.error('[shop promo]', error); return { error: 'Vérification du code impossible, réessaie.' }; }
  const now = Date.now();
  if (!p || !p.active) return { error: 'Ce code promo n’existe pas ou n’est plus actif.' };
  if (p.starts_at && new Date(p.starts_at).getTime() > now) return { error: 'Ce code promo n’est pas encore valable.' };
  if (p.ends_at && new Date(p.ends_at).getTime() < now) return { error: 'Ce code promo a expiré.' };
  if (p.max_uses && p.uses >= p.max_uses) return { error: 'Ce code promo a atteint son nombre maximum d’utilisations.' };
  const r = promoDiscount(p, lines);
  if (r.reason === 'products') return { error: 'Ce code promo ne s’applique à aucun article de ton panier.' };
  if (r.reason === 'min') return { error: `Ce code promo est valable dès ${eur(p.min_cents)} d’achat.` };
  return { promo: p, discount: r.discount };
}

function sumupReady() {
  return !!(process.env.SUMUP_API_KEY && process.env.SUMUP_MERCHANT_CODE);
}

async function sumup(path, options = {}) {
  const res = await fetch(SUMUP_API + path, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.SUMUP_API_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`SumUp ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// Relit le paiement chez SumUp (jamais sur la seule foi du webhook ou du navigateur)
// et met la commande à jour. Renvoie le statut de la commande après vérification.
// Premier payé, premier servi : si la dernière pièce a été prise entre-temps, la commande
// est annulée par la base (shop_mark_paid → 'sold_out') et le client est remboursé ici.
async function syncOrderWithSumup(orderRef) {
  const { data: order } = await supabaseAdmin.from('shop_orders').select('*').eq('id', orderRef.id).maybeSingle();
  if (!order) return orderRef.status;

  // Remboursement resté « en attente » (coupure entre l'annulation et l'appel SumUp) : on le termine.
  // Un remboursement « failed » ne se retente pas tout seul : l'équipe a été prévenue de le faire à la main.
  if (order.status === 'cancelled' && order.cancel_reason && order.refund_status === 'pending') {
    await refundSoldOut(order);
    return 'cancelled';
  }
  if (!order.sumup_checkout_id || !['pending', 'failed', 'expired'].includes(order.status)) return order.status;
  if (!sumupReady()) return order.status;

  const co = await sumup(`/v0.1/checkouts/${encodeURIComponent(order.sumup_checkout_id)}`);
  const status = String(co.status || '').toUpperCase();

  if (status === 'PAID') {
    const amountOk = Math.round(Number(co.amount) * 100) === order.total_cents;
    const refOk = co.checkout_reference === order.id;
    const merchantOk = !co.merchant_code || co.merchant_code === process.env.SUMUP_MERCHANT_CODE;
    const currencyOk = !co.currency || co.currency === 'EUR';
    if (!amountOk || !refOk || !merchantOk || !currencyOk) {
      console.error('[shop] paiement incohérent', order.number, { amount: co.amount, ref: co.checkout_reference });
      await supabaseAdmin.from('shop_orders')
        .update({ admin_note: `Paiement SumUp à vérifier : montant ${co.amount} ${co.currency || ''}` })
        .eq('id', order.id);
      return order.status;
    }
    const txs = co.transactions || [];
    const ok = txs.find((t) => t.status === 'SUCCESSFUL') || txs[0] || {};
    const txCode = co.transaction_code || ok.transaction_code || null;
    const txId = co.transaction_id || ok.id || null;
    const { data: result, error } = await supabaseAdmin.rpc('shop_mark_paid', { p_order: order.id, p_tx: txCode, p_tx_id: txId });
    if (error) throw error;
    if (result === 'paid') { await notifyPaid(order.id); return 'paid'; }
    if (result === 'sold_out') {
      const { data: fresh } = await supabaseAdmin.from('shop_orders').select('*').eq('id', order.id).single();
      await refundSoldOut(fresh);
      return 'cancelled';
    }
    const { data: now } = await supabaseAdmin.from('shop_orders').select('status').eq('id', order.id).single();
    return now ? now.status : order.status;
  }

  if ((status === 'FAILED' || status === 'EXPIRED') && order.status === 'pending') {
    const next = status === 'FAILED' ? 'failed' : 'expired';
    await supabaseAdmin.from('shop_orders').update({ status: next }).eq('id', order.id).eq('status', 'pending');
    return next;
  }
  return order.status;
}

// Remboursement intégral d'une commande annulée faute de stock, puis email au client.
async function refundSoldOut(order) {
  let ok = false;
  if (order.sumup_transaction_id && sumupReady()) {
    try {
      await sumup(`/v1.0/merchants/${encodeURIComponent(process.env.SUMUP_MERCHANT_CODE)}/payments/${encodeURIComponent(order.sumup_transaction_id)}/refunds`, {
        method: 'POST', body: '{}',
      });
      ok = true;
    } catch (e) {
      console.error('[shop] remboursement', order.number, e.status, JSON.stringify(e.data || e.message));
    }
  }
  await supabaseAdmin.from('shop_orders').update({ refund_status: ok ? 'done' : 'failed' }).eq('id', order.id);

  if (ok && order.email) {
    await send({
      to: [order.email],
      subject: `Commande ${order.number} annulée et remboursée · Upside Down`,
      html: template('La dernière pièce vient de partir', 'Commande annulée', [
        ['Commande', order.number],
        ['Pièce épuisée', order.cancel_reason],
        ['Remboursement', `${eur(order.total_cents)}, intégral`],
      ], {
        href: `${SITE_URL}/shop`,
        label: 'Revoir la collection',
        text:
          "Désolé : la dernière pièce a été achetée par un autre client quelques instants avant ton paiement. " +
          "Ta commande est annulée et tu es remboursé intégralement sur ta carte (comptez quelques jours selon ta banque).",
      }),
    });
  }
  if (!ok) {
    await send({
      to: ADMINS,
      subject: `⚠ Remboursement à faire à la main · ${order.number}`,
      html: template(order.number, 'Remboursement à faire', [
        ['Client', `${order.customer_name || ''} · ${order.email || ''}`],
        ['Montant', eur(order.total_cents)],
        ['Pièce épuisée', order.cancel_reason],
        ['Transaction SumUp', order.sumup_transaction_code],
      ], { href: 'https://me.sumup.com/', label: 'Ouvrir SumUp', text: "La pièce était épuisée au moment du paiement et le remboursement automatique n'a pas abouti : rembourser cette transaction depuis le tableau de bord SumUp." }),
    });
  }
}

function itemsText(items) {
  return items
    .map((i) => `${i.qty} × ${i.product_name}${i.color ? ' ' + i.color : ''} ${i.size}`)
    .join(', ');
}

function addressText(a) {
  if (!a) return null;
  return [a.line1, a.line2, `${a.zip || ''} ${a.city || ''}`.trim()].filter(Boolean).join(', ');
}

async function notifyPaid(orderId) {
  const { data: o } = await supabaseAdmin.from('shop_orders').select('*').eq('id', orderId).single();
  const { data: items } = await supabaseAdmin.from('shop_order_items').select('*').eq('order_id', orderId);
  if (!o) return;
  const its = itemsText(items || []);
  const mode = o.delivery === 'poste' ? `Livraison : ${addressText(o.address)}` : 'Retrait chez CrossFit Sandglass, 11 Grande Rue, 25410 Corcelles-Ferrières';
  const rows = [
    ['Commande', o.number],
    ['Articles', its],
    ...(o.discount_cents ? [['Code promo', `${o.promo_code} · −${eur(o.discount_cents)}`]] : []),
    ['Total', eur(o.total_cents)],
    ['Réception', mode],
  ];

  if (o.email) {
    await send({
      to: [o.email],
      subject: `Commande ${o.number} confirmée · Upside Down`,
      html: template(`Merci ${o.customer_name || ''}`.trim(), 'Commande confirmée', rows, {
        href: `${SITE_URL}/shop?commande=${o.public_token}`,
        label: 'Suivre ma commande',
        text:
          o.delivery === 'poste'
            ? 'Ton paiement est bien reçu. On prépare ta commande et on te prévient dès son envoi.'
            : 'Ton paiement est bien reçu. On te prévient dès que ta commande est prête à récupérer chez CrossFit Sandglass.',
      }),
    });
  }

  await send({
    to: ORDER_TO,
    subject: `Nouvelle commande ${o.number} · ${eur(o.total_cents)}`,
    html: template(`${o.number} · ${o.customer_name || ''}`, 'Nouvelle commande boutique', [
      ...rows,
      ['Client', `${o.customer_name || ''} · ${o.email || ''} · ${o.phone || ''}`],
    ], { href: 'https://app.upsidedown-training.fr/', label: 'Ouvrir Admin → Boutique' }),
  });
}

module.exports = {
  supabaseAdmin, cors, json, eur, shippingFor, sumupReady, sumup, syncOrderWithSumup,
  itemsText, addressText, send, template, ADMINS, normCode, promoRule, promoDiscount, checkPromo,
  SITE_URL, FUNCTIONS_URL, SHIPPING_CENTS, FREE_SHIPPING_CENTS,
};
