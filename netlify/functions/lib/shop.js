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
const SUMUP_API = 'https://api.sumup.com/v0.1';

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
async function syncOrderWithSumup(order) {
  if (!order.sumup_checkout_id || !['pending', 'failed', 'expired'].includes(order.status)) return order.status;
  if (!sumupReady()) return order.status;

  const co = await sumup(`/checkouts/${encodeURIComponent(order.sumup_checkout_id)}`);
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
    const tx = co.transaction_code || (co.transactions || []).find((t) => t.status === 'SUCCESSFUL')?.transaction_code || null;
    const { data: changed, error } = await supabaseAdmin.rpc('shop_mark_paid', { p_order: order.id, p_tx: tx });
    if (error) throw error;
    if (changed) await notifyPaid(order.id);
    return 'paid';
  }

  if ((status === 'FAILED' || status === 'EXPIRED') && order.status === 'pending') {
    const next = status === 'FAILED' ? 'failed' : 'expired';
    await supabaseAdmin.from('shop_orders').update({ status: next }).eq('id', order.id).eq('status', 'pending');
    return next;
  }
  return order.status;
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
  const mode = o.delivery === 'poste' ? `Livraison : ${addressText(o.address)}` : 'Retrait à la salle, 55 rue de Dole, Besançon';
  const rows = [
    ['Commande', o.number],
    ['Articles', its],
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
            : 'Ton paiement est bien reçu. On te prévient dès que ta commande est prête à la salle.',
      }),
    });
  }

  await send({
    to: ADMINS,
    subject: `${o.stock_issue ? '⚠ Stock à vérifier · ' : ''}Nouvelle commande ${o.number} · ${eur(o.total_cents)}`,
    html: template(`${o.number} · ${o.customer_name || ''}`, o.stock_issue ? 'Commande · stock à vérifier' : 'Nouvelle commande boutique', [
      ...rows,
      ['Client', `${o.customer_name || ''} · ${o.email || ''} · ${o.phone || ''}`],
      ...(o.stock_issue ? [['Attention', "Une taille s'est épuisée pendant le paiement : contacter le client."]] : []),
    ], { href: 'https://app.upsidedown-training.fr/', label: 'Ouvrir Admin → Boutique' }),
  });
}

module.exports = {
  supabaseAdmin, cors, json, eur, shippingFor, sumupReady, sumup, syncOrderWithSumup,
  itemsText, addressText, send, template, ADMINS,
  SITE_URL, FUNCTIONS_URL, SHIPPING_CENTS, FREE_SHIPPING_CENTS,
};
