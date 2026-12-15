// Notification (centre de notifs + push via push-outbox) au coach référent quand un athlète modifie ses disponibilités.
// Appelée par l'app (dispos.js) avec le jeton de session de l'athlète : on vérifie qui écrit,
// puis on prévient profiles.coach_id. Le texte est limité (5 lignes courtes) et nettoyé.
const { notify } = require('./lib/notify');
const { createClient } = require('@supabase/supabase-js');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  const auth = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!auth) return { statusCode: 401, body: 'Unauthorized' };

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const { data: u, error: uErr } = await sb.auth.getUser(auth);
  if (uErr || !u || !u.user) return { statusCode: 401, body: 'Unauthorized' };
  const athleteId = u.user.id;

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return { statusCode: 400, body: 'Invalid JSON' }; }
  const lines = (Array.isArray(body.lines) ? body.lines : [])
    .filter((l) => typeof l === 'string')
    .map((l) => l.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 90))
    .filter(Boolean)
    .slice(0, 5);
  if (!lines.length) return { statusCode: 200, body: 'nothing' };

  const { data: prof } = await sb.from('profiles').select('full_name,coach_id').eq('id', athleteId).maybeSingle();
  if (!prof || !prof.coach_id || prof.coach_id === athleteId) return { statusCode: 200, body: 'no coach' };

  const name = (prof.full_name || 'Un athlète').trim();
  await notify(sb, prof.coach_id, { kind: 'dispos', title: `Dispos · ${name}`, body: lines.join(' · '), tag: `dispos-${athleteId}`, url: `/?dispos=${athleteId}`, actor: athleteId });
  return { statusCode: 200, body: 'ok' };
};
