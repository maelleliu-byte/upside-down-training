// netlify/functions/shop-order-notify.js
// Admin → Boutique → Commandes : passe une commande en « Prête à récupérer » (CrossFit Sandglass)
// ou « Envoyée » (avec numéro de suivi facultatif) et prévient le client par email.
//
// Sécurité : JWT vérifié, réservé aux admins Upside Down (role admin, sans studio) et aux gestionnaires boutique (shop_managers).

const { supabaseAdmin, send, template, itemsText, addressText, SITE_URL } = require('./lib/shop');

const TEXTS = {
  ready: {
    subject: (o) => `Ta commande ${o.number} est prête · Upside Down`,
    title: 'Ta commande est prête',
    badge: 'Prête à récupérer',
    text: () => "Ta commande t'attend chez CrossFit Sandglass, 11 Grande Rue, 25410 Corcelles-Ferrières. Passe la récupérer quand tu veux aux horaires d'ouverture.",
  },
  shipped: {
    subject: (o) => `Ta commande ${o.number} est en route · Upside Down`,
    title: 'Ta commande est en route',
    badge: 'Commande envoyée',
    text: (o) => `Ta commande vient de partir${o.tracking ? '. Numéro de suivi : ' + o.tracking : ''}. Elle arrive à l'adresse indiquée sous quelques jours.`,
  },
};

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  const reply = (code, body) => ({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'Non authentifié' });
  const { data: auth, error: aErr } = await supabaseAdmin.auth.getUser(token);
  if (aErr || !auth?.user) return reply(401, { error: 'Session invalide' });
  const { data: me } = await supabaseAdmin.from('profiles').select('role, studio_id').eq('id', auth.user.id).maybeSingle();
  let ok = !!(me && me.role === 'admin' && !me.studio_id);
  if (!ok) {
    const { data: m } = await supabaseAdmin.from('shop_managers').select('user_id').eq('user_id', auth.user.id).maybeSingle();
    ok = !!m;
  }
  if (!ok) return reply(403, { error: 'Réservé aux admins et gestionnaires de la boutique' });

  let b;
  try { b = JSON.parse(event.body || '{}'); } catch (_) { return reply(400, { error: 'Requête invalide' }); }
  const status = b.status;
  if (!TEXTS[status]) return reply(400, { error: 'Statut invalide' });
  const tracking = String(b.tracking || '').trim().slice(0, 80) || null;

  const { data: o } = await supabaseAdmin.from('shop_orders').select('*').eq('id', String(b.order_id || '')).maybeSingle();
  if (!o) return reply(404, { error: 'Commande introuvable' });
  if (o.channel !== 'web' || !['paid', 'preparing', 'ready', 'shipped'].includes(o.status)) {
    return reply(409, { error: 'Cette commande ne peut pas passer à ce statut.' });
  }

  const patch = { status, ...(status === 'shipped' ? { tracking } : {}) };
  let mailed = false;
  if (b.notify !== false && o.email) {
    const { data: items } = await supabaseAdmin.from('shop_order_items').select('*').eq('order_id', o.id);
    const t = TEXTS[status];
    const oo = { ...o, ...patch };
    await send({
      to: [o.email],
      subject: t.subject(oo),
      html: template(t.title, t.badge, [
        ['Commande', o.number],
        ['Articles', itemsText(items || [])],
        status === 'ready' ? ['Où', "CrossFit Sandglass, 11 Grande Rue, 25410 Corcelles-Ferrières"] : ['Adresse', addressText(o.address)],
        ...(status === 'shipped' && tracking ? [['Suivi', tracking]] : []),
      ], { href: `${SITE_URL}/shop?commande=${o.public_token}`, label: 'Voir ma commande', text: t.text(oo) }),
    });
    mailed = true;
    patch.notified_at = new Date().toISOString();
  }

  const { error } = await supabaseAdmin.from('shop_orders').update(patch).eq('id', o.id);
  if (error) return reply(500, { error: error.message });
  return reply(200, { ok: true, mailed });
};
