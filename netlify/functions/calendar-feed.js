// Agenda des rendez-vous de suivi d'un coach, au format iCalendar (abonnement Google Agenda, iPhone, Outlook).
// URL : /agenda/<token>.ics  (redirigée ici par netlify.toml) — le jeton est privé, propre à chaque coach,
// et se régénère depuis l'app (Rendez-vous › Mes options › Agenda).
const { createClient } = require('@supabase/supabase-js');

const DUREE = { weekly: 20, monthly: 45, end: 45, custom: 30 };

function esc(t) {
  return String(t == null ? '' : t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function fold(line) {
  // lignes de 75 octets max (RFC 5545)
  const out = []; let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 74) { out.push(cur); cur = ' ' + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}
const ymd = (d) => d.replace(/-/g, '');
function addMin(date, time, min) {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), h, m + min));
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00`;
}
function nextDay(date) {
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}
const stamp = (iso) => new Date(iso || Date.now()).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

const VTZ = [
  'BEGIN:VTIMEZONE', 'TZID:Europe/Paris',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'
];

exports.handler = async (event) => {
  const raw = ((event.queryStringParameters || {}).t || '').replace(/\.ics$/i, '').replace(/[^a-zA-Z0-9]/g, '');
  if (raw.length < 32) return { statusCode: 404, body: 'Agenda introuvable' };
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const { data: tok } = await sb.from('coach_calendar_tokens').select('coach_id').eq('token', raw).maybeSingle();
  if (!tok) return { statusCode: 404, body: 'Agenda introuvable' };

  const from = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const { data: ev } = await sb.from('followup_events')
    .select('id,athlete_id,title,format,due_date,due_time,link,note,done_at,kind,created_at')
    .eq('coach_id', tok.coach_id).gte('due_date', from).order('due_date').limit(2000);
  const rows = ev || [];
  const ids = [...new Set(rows.map((e) => e.athlete_id))];
  const names = {};
  if (ids.length) { const { data: pr } = await sb.from('profiles').select('id,full_name').in('id', ids); (pr || []).forEach((p) => { names[p.id] = p.full_name; }); }

  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Upside Down Training//Suivi coach//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:UDT · Suivi athlètes', 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', ...VTZ];
  for (const e of rows) {
    const who = names[e.athlete_id] || 'Athlète';
    const sum = `${e.done_at ? '✓ ' : ''}${e.title} · ${who}${e.format ? ` (${e.format})` : ''}`;
    const desc = [`${e.title} avec ${who}`, e.format ? `Format : ${e.format}` : '', e.link ? `Lien : ${e.link}` : '', e.note ? `Note : ${e.note}` : '', e.done_at ? 'Fait ✓' : '', 'Ouvrir le suivi : https://app.upsidedown-training.fr/?admin=rdv']
      .filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT', `UID:${e.id}@upsidedown-training.fr`, `DTSTAMP:${stamp(e.created_at)}`);
    if (e.due_time) {
      const t = String(e.due_time).slice(0, 5);
      L.push(`DTSTART;TZID=Europe/Paris:${addMin(e.due_date, t, 0)}`, `DTEND;TZID=Europe/Paris:${addMin(e.due_date, t, DUREE[e.kind] || 30)}`);
    } else {
      L.push(`DTSTART;VALUE=DATE:${ymd(e.due_date)}`, `DTEND;VALUE=DATE:${nextDay(e.due_date)}`, 'TRANSP:TRANSPARENT');
    }
    L.push(fold(`SUMMARY:${esc(sum)}`), fold(`DESCRIPTION:${esc(desc)}`));
    if (e.link) L.push(fold(`LOCATION:${esc(e.link)}`), fold(`URL:${e.link.replace(/[\r\n]/g, '')}`));
    L.push('STATUS:CONFIRMED');
    if (e.due_time && !e.done_at) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${esc(sum)}`), 'TRIGGER:-PT30M', 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'public, max-age=900', 'Content-Disposition': 'inline; filename="udt-suivi.ics"' },
    body: L.join('\r\n') + '\r\n'
  };
};
