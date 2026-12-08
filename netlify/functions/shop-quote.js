// netlify/functions/shop-quote.js
// Formulaire « Demande de devis » de la page /pro du site.
// Enregistre la demande (table shop_quotes), dépose le logo dans le bucket privé shop-quotes,
// prévient l'équipe et envoie une copie au demandeur.

const { supabaseAdmin, json, cors, send, template, ADMINS } = require('./lib/shop');

const SUPPORTS = ['T-shirts', 'Sweats', 'Leggings', 'Shorts', 'Chaussettes', 'Poignets'];
const TECHS = ['Flocage / transfert', 'Sérigraphie', 'Broderie', 'À conseiller'];
const PLACEMENTS = ['Cœur', 'Dos', 'Cœur et dos', 'Autre'];
const LOGO_TYPES = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'application/pdf': 'pdf',
  'application/postscript': 'ai', 'application/illustrator': 'ai',
};
const LOGO_MAX = 4 * 1024 * 1024; // 4 Mo (limite des fonctions Netlify)

function clean(v, max = 200) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors(event), body: '' };
  if (event.httpMethod !== 'POST') return json(event, 405, { error: 'Méthode non autorisée' });

  let b;
  try { b = JSON.parse(event.body || '{}'); } catch (_) { return json(event, 400, { error: 'Requête invalide' }); }
  if (b.website) return json(event, 200, { ok: true }); // champ piège anti-robots : on ignore sans le dire

  const q = {
    structure: clean(b.structure, 150),
    contact: clean(b.contact, 120),
    email: clean(b.email, 200).toLowerCase(),
    phone: clean(b.phone, 40) || null,
    items: (Array.isArray(b.items) ? b.items : [])
      .filter((i) => SUPPORTS.includes(i?.support))
      .map((i) => ({ support: i.support, qty: Math.max(0, Math.min(100000, parseInt(i.qty, 10) || 0)) })),
    techniques: (Array.isArray(b.techniques) ? b.techniques : []).filter((t) => TECHS.includes(t)),
    wanted_date: /^\d{4}-\d{2}-\d{2}$/.test(b.wanted_date || '') ? b.wanted_date : null,
    placement: PLACEMENTS.includes(b.placement) ? b.placement : null,
    message: clean(b.message, 3000) || null,
  };
  if (!q.structure || !q.contact || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q.email)) {
    return json(event, 400, { error: 'Merci de renseigner la structure, le nom du contact et un email valide.' });
  }
  if (!q.items.length) return json(event, 400, { error: 'Choisis au moins un support.' });

  // ── Logo (facultatif) ───────────────────────────────────────
  let logoPath = null;
  if (b.logo && b.logo.data) {
    const ext = LOGO_TYPES[b.logo.type];
    if (!ext) return json(event, 400, { error: 'Format de logo non accepté (PNG, JPG, SVG, PDF ou AI).' });
    const buf = Buffer.from(String(b.logo.data), 'base64');
    if (!buf.length || buf.length > LOGO_MAX) return json(event, 400, { error: 'Logo trop lourd (4 Mo maximum).' });
    const safe = clean(b.logo.name, 80).replace(/\.[^.]*$/, '').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'logo';
    logoPath = `${new Date().toISOString().slice(0, 10)}/${Date.now()}-${safe}.${ext}`;
    const { error: upErr } = await supabaseAdmin.storage.from('shop-quotes').upload(logoPath, buf, { contentType: b.logo.type });
    if (upErr) { console.error('[shop-quote] logo', upErr); logoPath = null; }
  }

  const { data: saved, error } = await supabaseAdmin
    .from('shop_quotes')
    .insert({ ...q, logo_path: logoPath })
    .select('id')
    .single();
  if (error) { console.error('[shop-quote]', error); return json(event, 500, { error: 'Erreur serveur, réessaie dans un instant.' }); }

  const what = q.items.map((i) => `${i.support} ×${i.qty || '?'}`).join(', ');
  const rows = [
    ['Structure', q.structure],
    ['Contact', `${q.contact} · ${q.email}${q.phone ? ' · ' + q.phone : ''}`],
    ['Demande', what],
    ['Technique', q.techniques.join(', ') || 'À conseiller'],
    ['Emplacement', q.placement],
    ['Date souhaitée', q.wanted_date ? q.wanted_date.split('-').reverse().join('/') : null],
    ['Logo', logoPath ? 'Joint (Admin → Boutique → Devis pro)' : 'Non joint'],
    ['Message', q.message],
  ];

  await send({
    to: ADMINS,
    subject: `Demande de devis pro · ${q.structure}`,
    html: template(q.structure, 'Nouveau devis pro', rows, { href: 'https://app.upsidedown-training.fr/', label: 'Ouvrir Admin → Boutique' }),
  });
  await send({
    to: [q.email],
    subject: 'Votre demande de devis · Upside Down',
    html: template('Demande bien reçue', 'Devis personnalisation', rows.filter((r) => r[0] !== 'Logo'), {
      href: 'https://upsidedown-training.fr/pro',
      label: 'Revoir le catalogue pro',
      text: 'Merci pour votre demande. Nous revenons vers vous rapidement avec un devis et nos conseils.',
    }),
  });

  return json(event, 200, { ok: true, id: saved.id });
};
