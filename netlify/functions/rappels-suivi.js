// Rappels du suivi de cycle + ménage des retours vidéo (planifié toutes les heures, agit selon l'heure de Paris) :
//  - 8 h  : coach → rendez-vous du jour + retards ; athlète → « Aujourd'hui : … »
//  - 19 h : coach → rendez-vous de demain ; athlète → « Demain : … »
//  - 3 h  : suppression des retours vidéo de plus de 33 jours (fichier + ligne)
// Seuls les coachs avec coach_options.suivi_cycle = true sont concernés.
const { notify } = require('./lib/notify');
const { createClient } = require('@supabase/supabase-js');

const KEEP_DAYS = 33;
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

function paris(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24 };
}
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const first = (n) => String(n || '').split(/\s+/)[0];
const hm = (t) => (t ? ' à ' + String(t).slice(0, 5).replace(':', 'h') : '');
const list = (arr, n = 4) => arr.slice(0, n).join(', ') + (arr.length > n ? ` +${arr.length - n}` : '');

async function cleanup(sb, report) {
  const lim = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
  const { data } = await sb.from('session_videos').select('id,path').lt('created_at', lim).limit(500);
  if (!data || !data.length) return report.push('vidéos: rien à supprimer');
  await sb.storage.from('session-videos').remove(data.map((v) => v.path));
  await sb.from('session_videos').delete().in('id', data.map((v) => v.id));
  report.push(`vidéos supprimées: ${data.length}`);
}

exports.handler = async (event) => {
  const p = paris(new Date());
  const q = (event && event.queryStringParameters) || {};
  const forced = q.mode && event.headers && event.headers['x-recap-key'] === process.env.SUPABASE_SERVICE_KEY ? q.mode : null;
  const mode = forced || (p.h === 8 ? 'matin' : p.h === 19 ? 'veille' : p.h === 3 ? 'menage' : null);
  if (!mode) return { statusCode: 200, body: `skip (Paris ${p.h}h)` };
  const dry = forced && q.dry === '1';
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const report = [];
  if (mode === 'menage') { await cleanup(sb, report); return { statusCode: 200, body: JSON.stringify(report) }; }

  const day = mode === 'matin' ? p.iso : addDays(p.iso, 1);
  const { data: opts } = await sb.from('coach_options').select('coach_id').eq('suivi_cycle', true);
  const coachs = (opts || []).map((o) => o.coach_id);
  if (!coachs.length) return { statusCode: 200, body: 'aucun coach' };

  const { data: ev } = await sb.from('followup_events')
    .select('id,athlete_id,coach_id,title,format,due_date,due_time,link,notify_athlete')
    .in('coach_id', coachs).is('done_at', null).lte('due_date', day).gte('due_date', addDays(p.iso, -30))
    .order('due_date').order('due_time', { nullsFirst: true });
  const rows = ev || [];
  const ids = [...new Set(rows.map((e) => e.athlete_id))];
  const names = {};
  if (ids.length) { const { data: pr } = await sb.from('profiles').select('id,full_name').in('id', ids); (pr || []).forEach((x) => { names[x.id] = x.full_name; }); }

  // coach
  for (const c of coachs) {
    const mine = rows.filter((e) => e.coach_id === c);
    const due = mine.filter((e) => e.due_date === day);
    const late = mode === 'matin' ? mine.filter((e) => e.due_date < p.iso) : [];
    if (!due.length && !late.length) continue;
    const parts = [];
    if (due.length) parts.push((mode === 'matin' ? "Aujourd'hui : " : 'Demain : ') + list(due.map((e) => `${e.title} ${first(names[e.athlete_id])}${hm(e.due_time)}`), 3) + '.');
    if (late.length) parts.push(`En retard : ${list(late.map((e) => `${e.title} ${first(names[e.athlete_id])}`), 3)}.`);
    const n = { kind: 'followup_coach', title: mode === 'matin' ? `Suivi · ${due.length} rendez-vous aujourd'hui` : `Suivi · ${due.length} rendez-vous demain`, body: parts.join(' '), tag: `suivi-${mode}-${day}`, url: '/?admin=rdv' };
    if (!due.length) n.title = `Suivi · ${late.length} rendez-vous en retard`;
    report.push(`coach ${c}: ${n.body}`);
    if (!dry) await notify(sb, c, n);
  }
  // athlètes
  for (const e of rows.filter((x) => x.due_date === day && x.notify_athlete)) {
    const n = {
      kind: 'followup',
      title: (mode === 'matin' ? "Aujourd'hui : " : 'Demain : ') + e.title.toLowerCase(),
      body: `${e.title}${e.format ? ' (' + e.format.toLowerCase() + ')' : ''} avec ton coach${hm(e.due_time)}${e.link ? ' · touche pour ouvrir le lien' : ''}.`,
      tag: `suivi-${e.id}-${mode}`, url: e.link || '/?notifs=1'
    };
    report.push(`  → ${first(names[e.athlete_id])}: ${n.title}`);
    if (!dry) await notify(sb, e.athlete_id, n);
  }
  console.log('[rappels-suivi]', mode, day, report);
  return { statusCode: 200, body: JSON.stringify({ mode, day, report }, null, 1) };
};
