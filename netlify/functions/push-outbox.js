// Envoi des notifications push en attente (table notifications, pushed_at nul).
// Planifiée toutes les 2 minutes (netlify.toml). Respecte les préférences de chacun
// (notification_prefs.prefs[kind] === false → pas de push, la notif reste dans l'app).
// Les notifs de planning attendent 3 min sans nouvelle modif avant de partir (regroupement).
const webpush = require('web-push');
const { createClient } = require('@supabase/supabase-js');

exports.handler = async () => {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  webpush.setVapidDetails('mailto:contact@upside-training.fr', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const now = Date.now();
  const { data: rows, error } = await sb.from('notifications').select('*').is('pushed_at', null).eq('push_skip', false)
    .gte('created_at', new Date(now - 24 * 3600e3).toISOString()).order('created_at').limit(300);
  if (error) return { statusCode: 500, body: error.message };
  const ready = (rows || []).filter((r) => r.kind !== 'planning' || now - new Date(r.updated_at).getTime() > 3 * 60e3);
  if (!ready.length) return { statusCode: 200, body: 'rien à envoyer' };

  const users = [...new Set(ready.map((r) => r.user_id))];
  const [{ data: prefs }, { data: subs }] = await Promise.all([
    sb.from('notification_prefs').select('user_id,prefs').in('user_id', users),
    sb.from('push_subscriptions').select('*').in('user_id', users)
  ]);
  const P = Object.fromEntries((prefs || []).map((p) => [p.user_id, p.prefs || {}]));
  const MANDATORY = new Set(['reminder', 'coach_message', 'planning', 'followup', 'recap_week']);
  const S = {};
  (subs || []).forEach((s) => { (S[s.user_id] = S[s.user_id] || []).push(s); });

  const sent = [], skipped = [], expired = new Set();
  for (const r of ready) {
    // Charge d'entraînement, messages du coach et planning : toujours envoyés (non désactivables).
    const on = MANDATORY.has(r.kind) || ((P[r.user_id] || {})[r.kind] !== false && (P[r.user_id] || {}).push !== false);
    const list = S[r.user_id] || [];
    if (!on || !list.length) { skipped.push(r.id); continue; }
    const payload = JSON.stringify({ title: r.title, body: r.body, icon: '/icon-192.png', badge: '/icon-192.png', tag: r.tag || r.kind + '-' + r.id, url: r.url || '/?notifs=1' });
    const res = await Promise.allSettled(list.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)));
    res.forEach((x, k) => { if (x.status === 'rejected' && x.reason && (x.reason.statusCode === 410 || x.reason.statusCode === 404)) expired.add(list[k].endpoint); });
    sent.push(r.id);
  }
  const t = new Date().toISOString();
  if (sent.length) await sb.from('notifications').update({ pushed_at: t }).in('id', sent);
  if (skipped.length) await sb.from('notifications').update({ pushed_at: t, push_skip: true }).in('id', skipped);
  if (expired.size) await sb.from('push_subscriptions').delete().in('endpoint', [...expired]);
  console.log('[push-outbox]', { sent: sent.length, skipped: skipped.length, expired: expired.size });
  return { statusCode: 200, body: JSON.stringify({ sent: sent.length, skipped: skipped.length }) };
};
