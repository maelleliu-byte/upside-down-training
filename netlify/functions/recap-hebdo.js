// Récap de la semaine envoyé à chaque athlète en suivi individuel le dimanche à 19 h (heure de Paris).
// Activé cycle par cycle par le coach : Suivi du cycle › Template › « Récap du dimanche 19 h »
// (cycle_followups.template.weekly_recap), pour les coachs qui ont l'option suivi_cycle.
// Test : ?force=1&dry=1 avec l'en-tête x-recap-key = clé service.
const { notify } = require('./lib/notify');
const { createClient } = require('@supabase/supabase-js');

const MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
function paris(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24, wd: p.weekday };
}
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fd = (iso) => { const d = new Date(iso + 'T12:00:00Z'); return `${JR[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`; };
const hm = (t) => (t ? ' ' + String(t).slice(0, 5).replace(':', 'h') : '');

function message(r) {
  // Court : la semaine faite, la semaine qui vient, la priorité n°1 du cycle.
  const c = r.cycle;
  const done = r.days ? `${r.days_done}/${r.days} jours faits` : 'Semaine sans séance';
  const title = c ? `Semaine ${Math.max(1, c.week - 1)}/${c.weeks} bouclée · ${done}` : `Ta semaine · ${done}`;
  const parts = [];
  if (r.ua) parts.push(`${r.ua} UA de charge.`);
  if (r.next_days) parts.push(`Cette semaine${c ? ` (${Math.min(c.week, c.weeks)}/${c.weeks})` : ''} : ${r.next_days} jour${r.next_days > 1 ? 's' : ''} d’entraînement.`);
  const g = c && Array.isArray(c.goals) ? c.goals.filter((x) => x && x.t).sort((a, b) => (a.p || 9) - (b.p || 9))[0] : null;
  if (g) parts.push(`Priorité : ${g.t}.`);
  const e = (r.events || [])[0];
  if (e) parts.push(`${e.title} ${fd(e.date)}${hm(e.time)}.`);
  return { title, body: parts.join(' ').replace(/\.\./g, '.') || 'Bonne semaine !' };
}

exports.handler = async (event) => {
  const q = (event && event.queryStringParameters) || {};
  const auth = event && event.headers && event.headers['x-recap-key'] === process.env.SUPABASE_SERVICE_KEY;
  const p = paris(new Date());
  if (!(auth && q.force) && !(p.wd === 'Sun' && p.h === 19)) return { statusCode: 200, body: `skip (${p.wd} ${p.h}h)` };
  const dry = auth && q.dry === '1';
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const sunday = p.wd === 'Sun' ? p.iso : (q.d || p.iso);
  const mon = addDays(sunday, -6);

  // cycles en cours (ou qui démarrent lundi) avec le récap du dimanche activé
  const { data: fu } = await sb.from('cycle_followups').select('athlete_id,template,personal_cycles!inner(start_date,end_date)')
    .eq('template->>weekly_recap', 'true');
  const ath = [...new Set((fu || []).filter((f) => {
    const c = f.personal_cycles; return c && c.start_date <= addDays(sunday, 1) && c.end_date >= mon;
  }).map((f) => f.athlete_id))];
  if (!ath.length) return { statusCode: 200, body: 'aucun athlète' };
  const { data: prof } = await sb.from('profiles').select('id,full_name,coach_id').in('id', ath);
  const coachs = [...new Set((prof || []).map((x) => x.coach_id).filter(Boolean))];
  const { data: opts } = await sb.from('coach_options').select('coach_id,suivi_cycle').in('coach_id', coachs.length ? coachs : ['00000000-0000-0000-0000-000000000000']);
  const ok = new Set((opts || []).filter((o) => o.suivi_cycle).map((o) => o.coach_id));

  const report = [];
  for (const a of prof || []) {
    if (!ok.has(a.coach_id)) continue;
    const { data: r, error } = await sb.rpc('athlete_week_recap', { p_ath: a.id, p_mon: mon });
    if (error || !r) { report.push(`${a.full_name}: erreur ${error && error.message}`); continue; }
    const m = message(r);
    report.push(`${a.full_name}: ${m.title} — ${m.body}`);
    if (!dry) await notify(sb, a.id, { kind: 'recap_week', title: m.title, body: m.body, tag: `recap-week-${sunday}`, url: '/?notifs=1', actor: a.coach_id });
  }
  console.log('[recap-hebdo]', sunday, report);
  return { statusCode: 200, body: JSON.stringify({ sunday, report }, null, 1) };
};
