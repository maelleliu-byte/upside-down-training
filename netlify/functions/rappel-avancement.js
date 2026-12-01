// Rappel « Avancement » : le dimanche à 12 h (heure de Paris), notification push au coach
// si toutes les progs de la semaine qui commence le lendemain ne sont pas validées (vert) ou « pas cette semaine » (gris).
// Planifié dans netlify.toml (10 h et 11 h UTC le dimanche : on ne garde que l'exécution qui tombe à 12 h à Paris).
const webpush = require('web-push');
const { createClient } = require('@supabase/supabase-js');

function parisParts(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, wd: p.weekday };
}
function isoWeek(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yy = t.getUTCFullYear();
  return { year: yy, week: Math.ceil(((t - Date.UTC(yy, 0, 1)) / 86400000 + 1) / 7) };
}

exports.handler = async (event) => {
  const now = new Date();
  const p = parisParts(now);
  if (p.wd !== 'Sun' || p.h !== 12) {
    return { statusCode: 200, body: `skip (Paris ${p.wd} ${p.h}h)` };
  }

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  webpush.setVapidDetails('mailto:contact@upside-training.fr', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

  // Semaine qui commence demain (lundi)
  const tomorrow = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
  const wk = isoWeek(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate());

  const { data: allItems, error } = await sb.from('prog_suivi_items').select('id,coach_id,label,kind,sort_order,start_year,start_week,end_year,end_week').eq('active', true);
  // seulement les progs / athlètes suivis cette semaine-là (période début → fin)
  const k = wk.year * 100 + wk.week;
  const items = (allItems || []).filter((i) =>
    !(i.start_year && i.start_week && k < i.start_year * 100 + i.start_week) &&
    !(i.end_year && i.end_week && k > i.end_year * 100 + i.end_week));
  if (error) return { statusCode: 500, body: error.message };
  // Rappel pour Alexis uniquement (pour l'instant) : le dossier de Maëlle n'envoie rien
  const RAPPEL_COACHS = ['8aa7e69d-bfda-4db5-81b5-9f9e7d960644'];
  const byCoach = {};
  (items || []).filter((i) => RAPPEL_COACHS.includes(i.coach_id)).forEach((i) => { (byCoach[i.coach_id] = byCoach[i.coach_id] || []).push(i); });

  const report = [];
  for (const coachId of Object.keys(byCoach)) {
    const list = byCoach[coachId].sort((a, b) => (a.kind === b.kind ? a.sort_order - b.sort_order : a.kind === 'general' ? -1 : 1));
    const { data: st } = await sb.from('prog_suivi_status').select('item_id,status').eq('coach_id', coachId).eq('year', wk.year).eq('week', wk.week);
    const map = Object.fromEntries((st || []).map((s) => [s.item_id, s.status]));
    const left = list.filter((i) => !['done', 'skip'].includes(map[i.id] || 'todo'));
    if (!left.length) { report.push(`${coachId}: tout est validé`); continue; }

    const names = left.map((i) => i.label);
    const body = `Semaine ${wk.week} : ${left.length} prog${left.length > 1 ? 's' : ''} à valider — ${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}`;
    const payload = JSON.stringify({
      title: '📋 Avancement de la programmation',
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: `avancement-${wk.year}-${wk.week}`,
      url: '/?admin=avancement',
    });

    const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', coachId);
    const results = await Promise.allSettled((subs || []).map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)));
    const expired = [];
    results.forEach((r, k) => { if (r.status === 'rejected' && r.reason && r.reason.statusCode === 410) expired.push(subs[k].endpoint); });
    if (expired.length) await sb.from('push_subscriptions').delete().in('endpoint', expired);
    report.push(`${coachId}: ${left.length} restantes, ${results.filter((r) => r.status === 'fulfilled').length}/${(subs || []).length} notifs envoyées`);
  }
  console.log('[rappel-avancement]', wk, report);
  return { statusCode: 200, body: JSON.stringify({ week: wk, report }) };
};
