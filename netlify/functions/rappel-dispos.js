// Rappel « dispos de la semaine prochaine » — vendredi 19 h (heure de Paris).
// Cible : athlètes en suivi individuel (coach avec l'option suivi_cycle) qui ont un cycle
// la semaine prochaine et qui n'ont RIEN renseigné : ni semaine type, ni jour de la semaine
// prochaine, ni absence couvrant cette semaine.
// Notification de type « reminder » (toujours activée côté athlète), lien /?dispos=me.
// Test : ?force=1&dry=1 avec l'en-tête x-recap-key = clé service.
const { notify } = require('./lib/notify');
const { createClient } = require('@supabase/supabase-js');

function paris(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24, wd: p.weekday };
}
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DOW = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

exports.handler = async (event) => {
  const q = (event && event.queryStringParameters) || {};
  const auth = event && event.headers && event.headers['x-recap-key'] === process.env.SUPABASE_SERVICE_KEY;
  const p = paris(new Date());
  if (!(auth && q.force === '1') && !(p.wd === 'Fri' && p.h === 19)) return { statusCode: 200, body: `skip (${p.wd} ${p.h}h)` };
  const dry = auth && q.dry === '1';
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

  const mon = addDays(p.iso, 8 - DOW[p.wd]); // lundi qui vient
  const sun = addDays(mon, 6);

  const { data: opts } = await sb.from('coach_options').select('coach_id').eq('suivi_cycle', true);
  const coachs = (opts || []).map((o) => o.coach_id);
  if (!coachs.length) return { statusCode: 200, body: 'aucun coach' };
  const { data: prof } = await sb.from('profiles').select('id,full_name,coach_id').in('coach_id', coachs);
  const ids = (prof || []).filter((a) => a.id !== a.coach_id).map((a) => a.id);
  if (!ids.length) return { statusCode: 200, body: 'aucun athlète' };

  const [cy, tpl, days, abs] = await Promise.all([
    sb.from('personal_cycles').select('athlete_id').in('athlete_id', ids).lte('start_date', sun).gte('end_date', mon),
    sb.from('athlete_dispo_template').select('athlete_id').in('athlete_id', ids),
    sb.from('athlete_dispo_days').select('athlete_id').in('athlete_id', ids).gte('day', mon).lte('day', sun),
    sb.from('athlete_absences').select('athlete_id').in('athlete_id', ids).lte('start_date', sun).gte('end_date', mon)
  ]);
  const actifs = new Set((cy.data || []).map((x) => x.athlete_id));
  const faits = new Set([...(tpl.data || []), ...(days.data || []), ...(abs.data || [])].map((x) => x.athlete_id));
  const cibles = (prof || []).filter((a) => actifs.has(a.id) && !faits.has(a.id) && a.id !== a.coach_id);

  for (const a of cibles) {
    if (dry) continue;
    const prenom = (a.full_name || '').split(/\s+/)[0];
    await notify(sb, a.id, {
      kind: 'reminder',
      title: 'Tes dispos pour la semaine prochaine',
      body: `${prenom ? prenom + ', i' : 'I'}ndique tes disponibilités avant dimanche pour que ton coach construise ta semaine.`,
      tag: `rappel-dispos-${mon}`,
      url: '/?dispos=me',
      actor: a.coach_id
    });
  }
  return { statusCode: 200, body: JSON.stringify({ semaine: mon, envoyes: cibles.map((a) => a.full_name), dry }) };
};
