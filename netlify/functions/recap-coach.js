// Récaps coach (notifications push), planifiés dans netlify.toml :
//  - 9 h (Paris)  : état de forme du matin de tes athlètes suivis (qui a répondu, qui est à surveiller, qui manque)
//  - 21 h (Paris) : 1) alerte « charge / score non renseignés » au coach + relance de chaque athlète concerné
//                   2) récap du jour → ouvre Admin › Récap du jour (une ligne par athlète)
// Les données viennent de la fonction SQL coach_day_recap(coach, jour).
const { notify } = require('./lib/notify');
const { createClient } = require('@supabase/supabase-js');

// Coachs concernés : réglages coach_options (Admin › Suivi individuel › Rendez-vous › Mes options).
//  recap_matin → récap forme 9 h ; recap_soir → oublis + récap du jour 21 h ;
//  rappels_athletes → relance des athlètes qui n'ont pas rempli charge / score.
// Chaque coach ne reçoit que ses athlètes (profiles.coach_id).
async function recapCoachs(sb, mode) {
  const { data } = await sb.from('coach_options').select('coach_id,recap_matin,recap_soir,rappels_athletes');
  return (data || []).filter((o) => (mode === 'matin' ? o.recap_matin : o.recap_soir || o.rappels_athletes));
}

function parisParts(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24 };
}
const first = (n) => String(n || '').split(/\s+/)[0];
const NO_LOAD = { warmup: 1, separator: 1 };
const isInfo = (s) => /^\s*infos?(rmations?)?\b/i.test(s.title || '');
const needsLoad = (s) => !NO_LOAD[s.type] && !isInfo(s);
const needsScore = (s) => !!s.score_type && !NO_LOAD[s.type] && s.type !== 'mobility' && !isInfo(s);
function forme(a) {
  const w = a.wellness, m = (w && w.metrics) || {}, sc = (w && w.scale) || 5, low = [];
  const lab = { energie: 'énergie', sommeil: 'sommeil', moral: 'moral', courbatures: 'courbatures', fatigue: 'fatigue', stress: 'stress' };
  for (const k of Object.keys(m)) {
    const v = +m[k]; if (!v || !lab[k]) continue;
    const bad = ['courbatures', 'fatigue', 'stress'].includes(k) ? v >= sc - 1 : v <= Math.ceil(sc * 0.4);
    if (bad) low.push(`${lab[k]} ${v}/${sc}`);
  }
  if (a.wake === 'Fatigue' || a.wake === 'PLS') low.unshift(a.wake === 'PLS' ? 'réveil PLS' : 'réveil fatigué');
  return { filled: !!(w || a.wake), low };
}
const list = (arr, n = 4) => arr.slice(0, n).join(', ') + (arr.length > n ? ` +${arr.length - n}` : '');

async function push(sb, userId, payload) {
  await notify(sb, userId, { kind: payload.kind, title: payload.title, body: payload.body, tag: payload.tag, url: payload.url });
  return 'ok';
}

exports.handler = async (event) => {
  const p = parisParts(new Date());
  const q = (event && event.queryStringParameters) || {};
  // Test manuel : ?mode=matin|soir&dry=1 (avec la clé de service en en-tête x-recap-key)
  const forced = q.mode && event.headers && event.headers['x-recap-key'] === process.env.SUPABASE_SERVICE_KEY ? q.mode : null;
  const mode = forced || (p.h === 9 ? 'matin' : p.h === 21 ? 'soir' : null);
  if (!mode) return { statusCode: 200, body: `skip (Paris ${p.h}h)` };
  const dry = forced && q.dry === '1';

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const day = q.d && forced ? q.d : p.iso;
  const report = [];

  const coachs = await recapCoachs(sb, mode);
  for (const o of coachs) {
    const coach = o.coach_id;
    const { data, error } = await sb.rpc('coach_day_recap', { p_coach: coach, p_day: day });
    if (error) { report.push(`${coach}: ${error.message}`); continue; }
    const ath = data || [];
    const planned = ath.filter((a) => !a.absent && !a.off && (a.sessions || []).some(needsLoad));
    if (!planned.length) { report.push(`${coach}: aucun athlète avec séance`); continue; }

    if (mode === 'matin') {
      const filled = planned.filter((a) => forme(a).filled);
      const watch = ath.filter((a) => forme(a).low.length);
      const waiting = planned.filter((a) => !forme(a).filled).map((a) => first(a.name));
      let body = `${filled.length}/${planned.length} athlètes ont renseigné leur forme.`;
      if (watch.length) body += ` À surveiller : ${list(watch.map((a) => `${first(a.name)} (${forme(a).low[0]})`), 3)}.`;
      else if (filled.length) body += ' Rien à signaler.';
      if (waiting.length) body += ` En attente : ${list(waiting)}.`;
      const payload = { kind: 'recap_morning', title: watch.length ? `État de forme · ${watch.length} à surveiller` : 'État de forme du matin', body, icon: '/icon-192.png', badge: '/icon-192.png', tag: `forme-${day}`, url: `/?admin=recap&d=${day}` };
      report.push(`${coach} matin: ${dry ? 'dry' : await push(sb, coach, payload)} — ${body}`);
      continue;
    }

    // ----- soir : oublis + récap -----
    const miss = planned.map((a) => {
      const ses = a.sessions || [];
      const ml = ses.filter((s) => needsLoad(s) && !s.has_load), ms = ses.filter((s) => needsScore(s) && !s.has_score);
      return { a, ml, ms };
    }).filter((x) => x.ml.length || x.ms.length);

    if (miss.length) {
      const body = `${miss.length} athlète${miss.length > 1 ? 's' : ''} à compléter : ` + list(miss.map((x) => `${first(x.a.name)} (${[x.ml.length ? `${x.ml.length} charge${x.ml.length > 1 ? 's' : ''}` : '', x.ms.length ? `${x.ms.length} score${x.ms.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' + ')})`), 3) + '. Je les ai relancés.';
      const payload = { kind: 'missing', title: 'Charge / scores non renseignés', body, icon: '/icon-192.png', badge: '/icon-192.png', tag: `oublis-${day}`, url: `/?admin=recap&d=${day}` };
      if (!o.rappels_athletes) payload.body = payload.body.replace(' Je les ai relancés.', '');
      if (o.recap_soir) report.push(`${coach} oublis: ${dry ? 'dry' : await push(sb, coach, payload)} — ${payload.body}`);
      // relance de chaque athlète concerné (si le coach l'a activée)
      for (const x of o.rappels_athletes ? miss : []) {
        const titles = [...new Set([...x.ml, ...x.ms].map((s) => s.title || 'Séance'))];
        const what = [x.ml.length ? 'ta charge (RPE + durée)' : '', x.ms.length ? 'ton score' : ''].filter(Boolean).join(' et ');
        const ap = { kind: 'reminder', title: 'Pense à compléter ta séance', body: `Il te reste ${what} à renseigner : ${list(titles, 3)}.`, icon: '/icon-192.png', badge: '/icon-192.png', tag: `rappel-saisie-${day}`, url: '/' };
        report.push(`  → ${first(x.a.name)}: ${dry ? 'dry' : await push(sb, x.a.id, ap)}`);
      }
    }

    const done = planned.filter((a) => !miss.find((x) => x.a.id === a.id));
    const watch = ath.filter((a) => forme(a).low.length);
    const ua = ath.reduce((s, a) => s + (a.ua || 0), 0);
    let body = `${done.length}/${planned.length} athlètes ont tout renseigné · ${ua} UA au total.`;
    if (watch.length) body += ` Forme à surveiller : ${list(watch.map((a) => first(a.name)), 3)}.`;
    body += ' Touchez pour le détail par athlète.';
    if (!o.recap_soir) continue;
    const payload = { kind: 'recap_day', title: 'Récap du jour', body, icon: '/icon-192.png', badge: '/icon-192.png', tag: `recap-${day}`, url: `/?admin=recap&d=${day}` };
    report.push(`${coach} récap: ${dry ? 'dry' : await push(sb, coach, payload)} — ${body}`);
  }
  console.log('[recap-coach]', mode, day, report);
  return { statusCode: 200, body: JSON.stringify({ mode, day, report }, null, 1) };
};
