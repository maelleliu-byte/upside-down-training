/* =========================================================================
   OBJECTIFS DU CYCLE CÔTÉ ATHLÈTE
   - Accueil (espace perso) : pastille « Mes objectifs · n › » sous la barre du cycle.
   - Profil › Mon suivi avec le coach : carte « Objectifs du cycle » (fixés par le coach,
     personal_cycles.goals), en haut du groupe. La pastille y mène directement.
   ========================================================================= */
(function () {
  if (window.__athleteCycle) return;
  window.__athleteCycle = true;
  var cache = { uid: null, at: 0, rows: [] };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var CSS = [
    '.acy-pill{display:inline-flex;align-items:center;gap:6px;min-height:34px;margin-top:8px;padding:0 12px;border-radius:17px;border:1px solid color-mix(in srgb,var(--accent) 55%,var(--border));background:color-mix(in srgb,var(--accent) 10%,transparent);color:var(--accent);font:700 12.5px "DM Sans",sans-serif;cursor:pointer}',
    '.acy-pw{display:flex;justify-content:flex-end}',
    '#acy-goals{margin:0 20px 16px;background:var(--card);border:1px solid color-mix(in srgb,var(--accent) 45%,var(--border));border-radius:12px;padding:12px 14px}',
    '#acy-goals .h{font:700 13px "DM Sans",sans-serif}',
    '#acy-goals .h b{color:var(--accent)}',
    '#acy-goals .s{font-size:11.5px;color:var(--muted);margin-top:2px}',
    '#acy-goals ul{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px 14px}',
    '#acy-goals li{display:flex;align-items:flex-start;gap:6px;font-size:13px;white-space:pre-line;overflow-wrap:anywhere}',
    '#acy-goals li u{text-decoration:none;flex:none;min-width:22px;height:20px;padding:0 5px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;font:800 10.5px "DM Sans",sans-serif;border:1px solid var(--border2);color:var(--muted)}',
    '#acy-goals li.p1 u{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '#acy-goals li.p2 u{border-color:var(--accent);color:var(--accent)}',
    '#acy-goals.flash{animation:acyf 1.2s ease}',
    '#acy-recaps{margin:0 20px 16px;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px 14px}',
    '#acy-recaps .h{font:700 13px "DM Sans",sans-serif}#acy-recaps .s{font-size:11.5px;color:var(--muted);margin-top:2px}',
    '#acy-recaps .acy-rl{list-style:none;margin:8px 0 0;padding:0;max-height:300px;overflow-y:auto}',
    '#acy-recaps .acy-rl button{width:100%;display:flex;align-items:center;gap:10px;background:none;border:0;border-top:1px solid var(--border);padding:10px 0;color:var(--text);font:13px "DM Sans",sans-serif;text-align:left;cursor:pointer}',
    '#acy-recaps .acy-rl li:first-child button{border-top:0}',
    '#acy-recaps .w{flex:none;min-width:118px;font-weight:700}#acy-recaps .t{flex:1;color:var(--muted);font-size:12.5px}#acy-recaps .c{color:var(--accent);font-size:18px}',
    '@keyframes acyf{0%{box-shadow:0 0 0 3px var(--accent)}100%{box-shadow:0 0 0 0 transparent}}',
    '@media (prefers-reduced-motion: reduce){#acy-goals.flash{animation:none}}'
  ].join('\n');
  function css() { if (!document.getElementById('acy-css')) { var s = document.createElement('style'); s.id = 'acy-css'; s.textContent = CSS; document.head.appendChild(s); } }
  function uid() { try { return currentUser && currentUser.id; } catch (e) { return null; } }
  async function rows(force) {
    if (!uid()) return [];
    if (force || cache.uid !== uid() || Date.now() - cache.at > 120000) {
      var r = await sb.from('personal_cycles').select('id,name,start_date,end_date,goals').eq('athlete_id', uid()).order('start_date');
      cache = { uid: uid(), at: Date.now(), rows: r.data || [] };
    }
    return cache.rows;
  }
  function goalsOf(c) { return (c && Array.isArray(c.goals) ? c.goals : []).filter(function (g) { return g && g.t; }).sort(function (a, b) { return (a.p || 9) - (b.p || 9); }); }
  function cycleAt(list, day) { return list.find(function (x) { return x.start_date <= day && day <= x.end_date; }); }
  function weekInfo(c, day) {
    var s = new Date(c.start_date + 'T12:00:00'), e = new Date(c.end_date + 'T12:00:00'), d = new Date(day + 'T12:00:00');
    return { n: Math.max(1, Math.floor((d - s) / 864e5 / 7) + 1), of: Math.max(1, Math.round(((e - s) / 864e5 + 1) / 7)) };
  }

  // Pastille sous la barre du cycle (accueil, espace perso)
  async function pill() {
    try { if (!currentProg || currentProg.id !== '__perso__') return; } catch (e) { return; }
    var ph = document.getElementById('cyc-phase'); if (!ph) return;
    var day = (typeof selectedDate === 'string' && selectedDate) ? selectedDate : iso(new Date());
    var c = cycleAt(await rows(), day), g = goalsOf(c);
    var old = ph.querySelector('.acy-pw'); if (old) old.remove();
    if (!g.length) return;
    css();
    var w = document.createElement('div'); w.className = 'acy-pw';
    w.innerHTML = '<button type="button" class="acy-pill">Mes objectifs · ' + g.length + ' ›</button>';
    w.querySelector('button').onclick = openGoals;
    ph.appendChild(w);
  }
  async function openGoals() {
    if (typeof goPage === 'function') await goPage('profil');
    var n = 0;
    (function wait() {
      var el = document.getElementById('acy-goals');
      if (!el) { if (++n < 30) setTimeout(wait, 150); return; }
      var grp = el.closest('.pf-grp');
      if (grp && !grp.classList.contains('open')) { var h = grp.querySelector('.pf-grp-h'); if (h) h.click(); }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    })();
  }

  // Carte dans Profil › Mon suivi avec le coach
  async function profilCard() {
    var page = document.getElementById('page-profil'); if (!page || !uid()) return;
    var c = cycleAt(await rows(), iso(new Date())), g = goalsOf(c);
    var el = document.getElementById('acy-goals');
    if (!g.length) { if (el) el.remove(); return; }
    css();
    var html = '<div class="h">Objectifs du cycle · <b>' + esc(c.name) + '</b></div><div class="s">Fixés par ton coach · semaine ' + weekInfo(c, iso(new Date())).n + ' / ' + weekInfo(c, iso(new Date())).of + '</div>' +
      '<ul>' + g.map(function (x) { return '<li class="p' + (x.p || 3) + '"><u>P' + (x.p || 3) + '</u><span>' + esc(x.t) + '</span></li>'; }).join('') + '</ul>';
    if (!el) { el = document.createElement('div'); el.id = 'acy-goals'; page.appendChild(el); }
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }

  // Historique « Mes points hebdo » dans Profil › Mon suivi avec le coach (sous le suivi de la charge)
  var RH = { at: 0, list: null };
  async function recapsCard() {
    var page = document.getElementById('page-profil'), me = uid(); if (!page || !me) return;
    if (!RH.list || Date.now() - RH.at > 60000) {
      var r = await sb.from('weekly_recaps').select('id,week_start,sent_at,sent_title').eq('athlete_id', me).not('sent_at', 'is', null).order('week_start', { ascending: false }).limit(52);
      RH.list = r.data || []; RH.at = Date.now();
    }
    var el = document.getElementById('acy-recaps');
    if (!RH.list.length) { if (el) el.remove(); return; }
    css();
    var html = '<div class="h">Mes points hebdo</div><div class="s">Le bilan de ton coach chaque dimanche · ' + RH.list.length + ' envoi' + (RH.list.length > 1 ? 's' : '') + '</div><ul class="acy-rl">' +
      RH.list.map(function (x) {
        var a = dd(x.week_start), e = new Date(x.week_start + 'T12:00:00'); e.setDate(e.getDate() + 6); var b = dd(iso(e));
        var sub = String(x.sent_title || '').replace(/^Ton point hebdo\s*·?\s*/i, '');
        return '<li><button type="button" data-rc="' + esc(x.id) + '"><span class="w">' + a.n + (a.m !== b.m ? ' ' + a.m : '') + ' → ' + b.n + ' ' + b.m + '</span><span class="t">' + esc(sub || 'Point hebdo') + '</span><span class="c">›</span></button></li>';
      }).join('') + '</ul>';
    if (!el) { el = document.createElement('div'); el.id = 'acy-recaps'; page.appendChild(el); el.addEventListener('click', function (ev) { var b = ev.target.closest('[data-rc]'); if (b) openRecap(b.getAttribute('data-rc')); }); }
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }

  // « Point hebdo » du dimanche (ouvert depuis la notification : /?recap=<id>)
  //  1. La semaine passée : cycle, jours, blocs, charge, RPE moyen, temps, une carte par jour, mot du coach (bilan)
  //  2. La semaine à venir : cycle, jours prévus, rendez-vous, priorités, mot du coach (cap)
  var JRS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'], MOS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function dd(isoS) { var d = new Date(isoS + 'T12:00:00'); return { j: JRS[d.getDay()], n: d.getDate(), m: MOS[d.getMonth()] }; }
  function hmin(m) { m = Math.round(m || 0); var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '') : r + ' min'; }
  function num(v) { return String(v).replace('.', ','); }
  var RCSS = [
    '.ph{position:fixed;inset:0;z-index:430;background:rgba(0,0,0,.7);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:12px 10px 40px}',
    '.ph-b{width:100%;max-width:520px;background:var(--dark);border:1px solid var(--border2);border-radius:18px;padding:16px;color:var(--text);font:14px/1.45 "DM Sans",sans-serif;box-sizing:border-box}',
    '.ph-top{display:flex;align-items:flex-start;gap:10px}',
    '.ph-top small{display:block;font:700 10.5px "DM Sans",sans-serif;letter-spacing:1.6px;color:var(--accent)}',
    '.ph-top h2{margin:2px 0 0;font:400 26px/1.05 "Bebas Neue",sans-serif;letter-spacing:1.5px}',
    '.ph-x{flex:none;margin-left:auto;width:40px;height:40px;border-radius:20px;border:1px solid var(--border2);background:var(--card);color:var(--text);cursor:pointer}',
    '.ph-sec{margin-top:16px}',
    '.ph-sec>h3{margin:0 0 8px;font:700 11px "DM Sans",sans-serif;letter-spacing:1.6px;color:var(--muted);text-transform:uppercase}',
    '.ph-cy{border-radius:14px;padding:12px 14px;color:#0b0b0b;position:relative;overflow:hidden}',
    '.ph-cy small{display:block;font:700 10px "DM Sans",sans-serif;letter-spacing:1.4px;opacity:.75;text-transform:uppercase}',
    '.ph-cy b{display:block;font:400 24px/1.05 "Bebas Neue",sans-serif;letter-spacing:1.3px;margin-top:2px}',
    '.ph-cy .w{display:flex;gap:4px;margin-top:10px}',
    '.ph-cy .w i{flex:1;height:7px;border-radius:4px;background:rgba(0,0,0,.18)}',
    '.ph-cy .w i.on{background:#0b0b0b}',
    '.ph-cy .w i.done{background:rgba(0,0,0,.45)}',
    '.ph-cy .d{display:flex;justify-content:space-between;font:600 11.5px "DM Sans",sans-serif;margin-top:6px;opacity:.8}',
    '.ph-rows{background:var(--card);border:1px solid var(--border);border-radius:14px;margin-top:8px;padding:2px 14px}',
    '.ph-r{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--border)}',
    '.ph-r:last-child{border-bottom:0}',
    '.ph-r span{color:var(--muted);font-size:13px}',
    '.ph-r b{font:400 22px/1 "Bebas Neue",sans-serif;letter-spacing:1px}',
    '.ph-r b em{font-style:normal;font-size:14px;color:var(--muted);margin-left:2px}',
    '.ph-days{display:flex;gap:5px;margin-top:8px}',
    '.ph-day{flex:1 1 0;min-width:0;background:var(--card2);border:1px solid var(--border);border-radius:11px;padding:7px 2px;text-align:center}',
    '.ph-day small{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px}',
    '.ph-day b{display:block;font:400 22px/1.05 "Bebas Neue",sans-serif;margin-top:2px}',
    '.ph-day i{display:block;font-style:normal;font-size:10px;color:var(--muted)}',
    '.ph-note{margin-top:10px;border:1px solid color-mix(in srgb,var(--accent) 45%,var(--border));background:color-mix(in srgb,var(--accent) 5%,transparent);border-radius:14px;padding:12px 14px}',
    '.ph-note h4{margin:0 0 4px;font:400 16px "Bebas Neue",sans-serif;letter-spacing:1.4px;color:var(--accent)}',
    '.ph-note p{margin:0;white-space:pre-wrap;font-size:14px;line-height:1.55}',
    '.ph-next{list-style:none;margin:0;padding:0}',
    '.ph-next li{display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px}',
    '.ph-next li:last-child{border-bottom:0}',
    '.ph-next li.rest div{color:var(--muted);font-style:italic}',
    '.ph-next li span{flex:none;width:58px;color:var(--muted);font-weight:700;text-transform:uppercase;font-size:11px;padding-top:1px}',
    '.ph-goals{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px;font-size:13px}',
    '.ph-goals span{white-space:pre-line;overflow-wrap:anywhere;display:inline-flex;align-items:center;gap:6px}',
    '.ph-goals u{text-decoration:none;font:800 10.5px "DM Sans",sans-serif;padding:2px 6px;border-radius:6px;border:1px solid var(--accent);color:var(--accent)}',
    '.ph-goals u.p1{background:var(--accent);color:var(--on-accent,#000)}'
  ].join('\n');
  function cycleCard(c, label, focusWeek) {
    if (!c) return '';
    var n = Math.max(1, c.weeks || 1), cur = Math.min(n, Math.max(1, focusWeek || c.week || 1)), seg = '';
    for (var k = 1; k <= n; k++) seg += '<i class="' + (k === cur ? 'on' : k < cur ? 'done' : '') + '"></i>';
    var a = c.start ? dd(c.start) : null, b = c.end ? dd(c.end) : null;
    return '<div class="ph-cy" style="background:' + esc(c.color || 'var(--accent)') + '"><small>' + label + ' · semaine ' + cur + ' / ' + n + '</small><b>' + esc(c.name) + '</b><div class="w">' + seg + '</div>' +
      (a && b ? '<div class="d"><span>' + a.n + ' ' + a.m + '</span><span>' + b.n + ' ' + b.m + '</span></div>' : '') + '</div>';
  }
  async function openRecap(id) {
    if (!document.getElementById('ph-css')) { var st = document.createElement('style'); st.id = 'ph-css'; st.textContent = RCSS; document.head.appendChild(st); }
    var r = await sb.from('weekly_recaps').select('*').eq('id', id).maybeSingle(), x = r.data;
    var ov = document.createElement('div'); ov.className = 'ph';
    var v = (x && x.sent_data) || {}, h = '';
    if (!x) h = '<p style="color:var(--muted)">Point hebdo introuvable.</p>';
    else {
      var mon = x.week_start, sun = new Date(mon + 'T12:00:00'); sun.setDate(sun.getDate() + 6);
      var a = dd(mon), z = dd(sun.toISOString().slice(0, 10));
      // 1. semaine passée
      h += '<section class="ph-sec"><h3>La semaine passée · ' + a.n + ' → ' + z.n + ' ' + z.m + '</h3>' + cycleCard(v.cycle_past, 'Cycle', v.cycle_past && v.cycle_past.week);
      h += '<div class="ph-rows">' +
        '<div class="ph-r"><span>Jours d’entraînement</span><b>' + (v.days_done || 0) + '<em>/ ' + (v.days || 0) + '</em></b></div>' +
        '<div class="ph-r"><span>Blocs réalisés</span><b>' + (v.blocks_done || 0) + '<em>/ ' + (v.blocks || 0) + '</em></b></div>' +
        '<div class="ph-r"><span>Charge d’entraînement</span><b>' + (v.ua || 0) + '<em>UA</em></b></div>' +
        (v.rpe_avg != null ? '<div class="ph-r"><span>RPE moyen par séance</span><b>' + num(v.rpe_avg) + '<em>/ 10</em></b></div>' : '') +
        (v.minutes ? '<div class="ph-r"><span>Temps d’entraînement</span><b>' + hmin(v.minutes) + '</b></div>' : '') + '</div>';
      if ((v.rpe_by_day || []).length) h += '<div class="ph-days">' + v.rpe_by_day.map(function (d) { var q = dd(d.date); return '<div class="ph-day"><small>' + q.j.replace('.', '') + ' ' + q.n + '</small><b>' + num(d.rpe) + '</b><i>RPE</i><i>' + d.ua + ' UA · ' + hmin(d.min) + '</i></div>'; }).join('') + '</div>';
      if (x.coach_note_review) h += '<div class="ph-note"><h4>Le mot du coach · bilan</h4><p>' + esc(x.coach_note_review) + '</p></div>';
      h += '</section>';
      // 2. semaine à venir
      var g = goalsOf(v.cycle ? { goals: v.cycle.goals } : null);
      h += '<section class="ph-sec"><h3>La semaine à venir</h3>' + cycleCard(v.cycle, 'Cycle', v.cycle && v.cycle.week);
      h += '<div class="ph-rows"><div class="ph-r"><span>Jours d’entraînement prévus</span><b>' + (v.next_days || 0) + '</b></div>' +
        (function () {
          // les 7 jours de la semaine à venir, « Repos » quand rien n'est programmé
          var byDate = {}; (v.next_list || []).forEach(function (d) { byDate[d.date] = d.titles; });
          var li = '';
          for (var k = 7; k <= 13; k++) {
            var t = new Date(mon + 'T12:00:00'); t.setDate(t.getDate() + k);
            var ds = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'), q = dd(ds);
            li += '<li' + (byDate[ds] ? '' : ' class="rest"') + '><span>' + q.j.replace('.', '') + ' ' + q.n + '</span><div>' + (byDate[ds] ? esc(byDate[ds]) : 'Repos') + '</div></li>';
          }
          return '<ul class="ph-next">' + li + '</ul>';
        })() +
        ((v.events || []).length ? v.events.map(function (e) { var q = dd(e.date); return '<div class="ph-r"><span>' + esc(e.title) + '</span><b style="font-size:17px">' + q.j + ' ' + q.n + (e.time ? ' · ' + String(e.time).slice(0, 5).replace(':', 'h') : '') + '</b></div>'; }).join('') : '') + '</div>';
      if (g.length) h += '<div class="ph-goals">' + g.map(function (k) { return '<span><u class="' + ((k.p || 3) === 1 ? 'p1' : '') + '">P' + (k.p || 3) + '</u>' + esc(k.t) + '</span>'; }).join('') + '</div>';
      if (x.coach_note) h += '<div class="ph-note"><h4>Le mot du coach · semaine à venir</h4><p>' + esc(x.coach_note) + '</p></div>';
      h += '</section>';
    }
    ov.innerHTML = '<div class="ph-b" role="dialog" aria-modal="true" aria-labelledby="ph-t"><div class="ph-top"><div><small>Point hebdo</small><h2 id="ph-t">' + esc((x && x.sent_title) || 'Ta semaine') + '</h2></div><button type="button" class="ph-x" aria-label="Fermer">✕</button></div>' + h + '</div>';
    document.body.appendChild(ov);
    var close = function () { ov.remove(); };
    ov.querySelector('.ph-x').onclick = close;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
  }
  window.openWeeklyRecap = openRecap;
  try {
    var qs = new URLSearchParams(location.search), rid = qs.get('recap');
    if (rid) { qs.delete('recap'); var rest = qs.toString(); history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
      var tries = 0; (function w() { if (uid()) openRecap(rid); else if (++tries < 40) setTimeout(w, 500); })(); }
  } catch (e) {}

  function hook() {
    if (typeof window.renderPersoSessions !== 'function' || window.renderPersoSessions.__acy) return false;
    var orig = window.renderPersoSessions;
    var w = async function () { var r = await orig.apply(this, arguments); try { await pill(); } catch (e) { console.error('[athlete-cycle]', e); } return r; };
    w.__acy = true; window.renderPersoSessions = w; return true;
  }
  if (!hook()) { var t = setInterval(function () { if (hook()) clearInterval(t); }, 300); }
  setInterval(function () {
    if (document.getElementById('page-profil')) { profilCard().catch(function () {}); recapsCard().catch(function () {}); }
    var ph = document.getElementById('cyc-phase'); if (ph && !ph.querySelector('.acy-pw')) pill().catch(function () {});
  }, 1500);
})();
