/* =========================================================================
   ESPACE PERSO DE L'ATHLÈTE — carte « Mon cycle » au-dessus des séances :
   nom du cycle, semaine x / y et objectifs par priorité (saisis par le coach
   dans Suivi du cycle › Objectifs du cycle, personal_cycles.goals).
   ========================================================================= */
(function () {
  if (window.__athleteCycle) return;
  window.__athleteCycle = true;
  var cache = { uid: null, at: 0, rows: [] };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var CSS = [
    '#acy{margin:0 0 12px;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px 14px}',
    '#acy .t{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
    '#acy .t span{font-size:10.5px;letter-spacing:1.4px;color:var(--muted);text-transform:uppercase}',
    '#acy .t b{font:400 20px/1.1 "Bebas Neue",sans-serif;letter-spacing:1.2px}',
    '#acy .t em{font-style:normal;margin-left:auto;font:700 12px "DM Sans",sans-serif;color:var(--accent)}',
    '#acy .bar{height:5px;border-radius:3px;background:var(--border2);margin:8px 0 4px;overflow:hidden}',
    '#acy .bar i{display:block;height:100%;border-radius:3px}',
    '#acy ul{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}',
    '#acy li{display:flex;align-items:center;gap:8px;font-size:13.5px}',
    '#acy li u{text-decoration:none;flex:none;min-width:22px;height:20px;padding:0 5px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;font:800 10.5px "DM Sans",sans-serif;border:1px solid var(--border2);color:var(--muted)}',
    '#acy li.p1 u{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '#acy li.p2 u{border-color:var(--accent);color:var(--accent)}'
  ].join('\n');
  function css() { if (!document.getElementById('acy-css')) { var s = document.createElement('style'); s.id = 'acy-css'; s.textContent = CSS; document.head.appendChild(s); } }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  async function card() {
    try { if (!currentProg || currentProg.id !== '__perso__' || !currentUser) return; } catch (e) { return; }
    var area = document.getElementById('sessions-area'); if (!area) return;
    if (cache.uid !== currentUser.id || Date.now() - cache.at > 120000) {
      var r = await sb.from('personal_cycles').select('id,name,start_date,end_date,color,goals').eq('athlete_id', currentUser.id).order('start_date');
      cache = { uid: currentUser.id, at: Date.now(), rows: r.data || [] };
    }
    var day = (typeof selectedDate === 'string' && selectedDate) ? selectedDate : iso(new Date());
    var c = cache.rows.find(function (x) { return x.start_date <= day && day <= x.end_date; });
    var old = document.getElementById('acy'); if (old) old.remove();
    if (!c) return;
    css();
    var s = new Date(c.start_date + 'T12:00:00'), e = new Date(c.end_date + 'T12:00:00'), d = new Date(day + 'T12:00:00');
    var weeks = Math.max(1, Math.round((e - s) / 864e5 / 7 + 1 / 7)), wk = Math.min(weeks, Math.floor((d - s) / 864e5 / 7) + 1);
    var pc = Math.round(((d - s) / 864e5 + 1) / ((e - s) / 864e5 + 1) * 100);
    var goals = (Array.isArray(c.goals) ? c.goals : []).filter(function (g) { return g && g.t; }).sort(function (a, b) { return (a.p || 9) - (b.p || 9); });
    var el = document.createElement('div'); el.id = 'acy';
    el.innerHTML = '<div class="t"><span>Mon cycle</span><b>' + esc(c.name) + '</b><em>Semaine ' + wk + ' / ' + weeks + '</em></div>' +
      '<div class="bar"><i style="width:' + pc + '%;background:' + esc(c.color || 'var(--accent)') + '"></i></div>' +
      (goals.length ? '<ul aria-label="Objectifs du cycle">' + goals.map(function (g) { return '<li class="p' + (g.p || 3) + '"><u>P' + (g.p || 3) + '</u><span>' + esc(g.t) + '</span></li>'; }).join('') + '</ul>' : '');
    area.insertAdjacentElement('afterbegin', el);
  }

  function hook() {
    if (typeof window.renderPersoSessions !== 'function' || window.renderPersoSessions.__acy) return false;
    var orig = window.renderPersoSessions;
    var w = async function () { var r = await orig.apply(this, arguments); try { await card(); } catch (e) { console.error('[athlete-cycle]', e); } return r; };
    w.__acy = true; window.renderPersoSessions = w; return true;
  }
  if (!hook()) { var t = setInterval(function () { if (hook()) clearInterval(t); }, 300); }
})();
