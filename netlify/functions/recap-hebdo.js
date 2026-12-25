// Point hebdo envoyé à chaque athlète en suivi individuel le dimanche à partir de 18 h (heure de Paris).
// Semi-automatique : bilan calculé par l'app + les DEUX mots du coach (bilan de la semaine passée
// = weekly_recaps.coach_note_review, cap sur la semaine à venir = weekly_recaps.coach_note).
// Règle : le point hebdo ne part QUE si les deux mots sont écrits.
//   dim. 12 h : rappel au coach des points hebdo incomplets
//   dim. 18 h : envoi des points complets + rappel « en attente » pour les incomplets
//   ensuite, toutes les 15 min jusqu'au lundi 20 h : envoi dès que les deux mots sont écrits
// Activé cycle par cycle par le coach : Suivi du cycle › Suivi & rappels › « Récap du dimanche (18 h) »
// (cycle_followups.template.weekly_recap), pour les coachs qui ont l'option suivi_cycle.
// Test : ?force=1&dry=1 avec l'en-tête x-recap-key = clé service.
const { notify } = require('./lib/notify');
const { createClient } = require('@supabase/supabase-js');

const MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
function paris(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const mi = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', minute: '2-digit' }).format(d);
  return { iso: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24, wd: p.weekday, mi };
}
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fd = (iso) => { const d = new Date(iso + 'T12:00:00Z'); return `${JR[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`; };
const hm = (t) => (t ? ' ' + String(t).slice(0, 5).replace(':', 'h') : '');

function message(r) {
  // Court : la semaine faite (jours, blocs, charge, RPE moyen), la semaine qui vient, la priorité n°1.
  const c = r.cycle;
  const title = r.days ? `Ton point hebdo · ${r.days_done}/${r.days} jours faits` : 'Ton point hebdo';
  const parts = [];
  const faits = [];
  if (r.blocks) faits.push(`${r.blocks_done}/${r.blocks} blocs réalisés`);
  if (r.ua) faits.push(`${r.ua} UA de charge`);
  if (r.rpe_avg != null) faits.push(`RPE moyen ${String(r.rpe_avg).replace('.', ',')}/10`);
  if (faits.length) parts.push(faits.join(' · ') + '.');
  if (r.next_days) parts.push(`Cette semaine : ${r.next_days} jour${r.next_days > 1 ? 's' : ''} d’entraînement${c ? `, semaine ${Math.min(c.week, c.weeks)}/${c.weeks} de ${c.name}` : ''}.`);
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
  const isSun = p.wd === 'Sun', isMon = p.wd === 'Mon', first = p.mi < 15;
  const mode = auth && q.mode ? q.mode
    : isSun && p.h === 12 && first ? 'rappel'
    : (isSun && p.h >= 18) || (isMon && p.h < 20) ? 'envoi' : null;
  if (!mode) return { statusCode: 200, body: `skip (${p.wd} ${p.h}h${p.mi})` };
  const dry = auth && q.dry === '1';
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const sunday = q.d || (isMon && !(auth && q.mode) ? addDays(p.iso, -1) : p.iso);
  const attente = (auth && q.attente === '1') || (isSun && p.h === 18 && first); // rappel « en attente » une seule fois, à 18 h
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
  const list = (prof || []).filter((a) => ok.has(a.coach_id));
  const { data: wr } = await sb.from('weekly_recaps').select('*').in('athlete_id', list.map((a) => a.id)).eq('week_start', mon);
  const W = {}; (wr || []).forEach((x) => { W[x.athlete_id] = x; });
  const report = [];

  const complete = (x) => !!(x && (x.coach_note || '').trim() && (x.coach_note_review || '').trim());
  const incomplets = () => {
    const by = {};
    list.forEach((a) => { const x = W[a.id]; if (x && (x.sent_at || x.skip)) return; if (!complete(x)) (by[a.coach_id] = by[a.coach_id] || []).push(a.full_name.split(/\s+/)[0]); });
    return by;
  };
  const noms = (n) => `${n.slice(0, 5).join(', ')}${n.length > 5 ? ` +${n.length - 5}` : ''}`;

  // dim. 12 h : rappel au coach des points hebdo incomplets
  if (mode === 'rappel') {
    const by = incomplets();
    for (const c of Object.keys(by)) {
      const n = by[c];
      const body = `Bilan de la semaine et cap sur la semaine à venir à écrire pour : ${noms(n)}. Sans les deux, le point hebdo ne part pas à 18 h.`;
      report.push(`coach ${c}: ${body}`);
      if (!dry) await notify(sb, c, { kind: 'followup_coach', title: `Points hebdo · ${n.length} à compléter`, body, tag: `recap-week-rappel-${sunday}`, url: '/?admin=rdv' });
    }
    return { statusCode: 200, body: JSON.stringify({ mode, report }, null, 1) };
  }

  // 18 h : rappel « en attente » pour les incomplets (une fois)
  if (attente) {
    const by = incomplets();
    for (const c of Object.keys(by)) {
      const n = by[c];
      const body = `En attente de ton bilan et de ton cap : ${noms(n)}. Il part automatiquement dès que les deux sont écrits (jusqu’à lundi 20 h).`;
      report.push(`coach ${c}: ${body}`);
      if (!dry) await notify(sb, c, { kind: 'followup_coach', title: `Points hebdo en attente · ${n.length}`, body, tag: `recap-week-attente-${sunday}`, url: '/?admin=rdv' });
    }
  }

  // envoi des points hebdo complets
  for (const a of list) {
    const x = W[a.id];
    if (x && x.sent_at) { report.push(`${a.full_name}: déjà envoyé`); continue; }
    if (x && x.skip) { report.push(`${a.full_name}: pas d’envoi cette semaine`); continue; }
    if (!complete(x)) { report.push(`${a.full_name}: en attente des deux mots du coach`); continue; }
    const { data: r, error } = await sb.rpc('athlete_week_recap', { p_ath: a.id, p_mon: mon });
    if (error || !r) { report.push(`${a.full_name}: erreur ${error && error.message}`); continue; }
    const m = message(r);
    const note = ((x && x.coach_note) || '').trim(), review = ((x && x.coach_note_review) || '').trim();
    const lead = review;
    const pushBody = `${lead.length > 150 ? lead.slice(0, 147) + '…' : lead}`;
    report.push(`${a.full_name}: ${m.title} — ${pushBody}`);
    if (dry) continue;
    const row = { athlete_id: a.id, week_start: mon, sent_at: new Date().toISOString(), sent_title: m.title, sent_body: m.body, sent_data: r, coach_note: note || null, coach_note_review: review || null };
    const up = await sb.from('weekly_recaps').upsert(row, { onConflict: 'athlete_id,week_start' }).select('id').single();
    const id = up.data && up.data.id;
    await notify(sb, a.id, { kind: 'recap_week', title: m.title, body: pushBody, tag: `recap-week-${sunday}`, url: id ? `/?recap=${id}` : '/?notifs=1', actor: a.coach_id === a.id ? null : a.coach_id }); // coach qui se suit lui-même : la notif doit partir
  }
  console.log('[recap-hebdo]', mode, sunday, report);
  return { statusCode: 200, body: JSON.stringify({ mode, sunday, report }, null, 1) };
};
