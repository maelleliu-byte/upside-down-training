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
    '#acy-goals li{display:flex;align-items:center;gap:6px;font-size:13px}',
    '#acy-goals li u{text-decoration:none;flex:none;min-width:22px;height:20px;padding:0 5px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;font:800 10.5px "DM Sans",sans-serif;border:1px solid var(--border2);color:var(--muted)}',
    '#acy-goals li.p1 u{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '#acy-goals li.p2 u{border-color:var(--accent);color:var(--accent)}',
    '#acy-goals.flash{animation:acyf 1.2s ease}',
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

  // Récap du dimanche (ouvert depuis la notification : /?recap=<id>)
  async function openRecap(id) {
    css();
    var r = await sb.from('weekly_recaps').select('*').eq('id', id).maybeSingle(), x = r.data;
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:430;background:rgba(0,0,0,.65);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:14px 10px 40px';
    var v = (x && x.sent_data) || {}, cy = v.cycle || null;
    var goals = goalsOf(cy ? { goals: cy.goals } : null);
    var body = !x ? '<p style="color:var(--muted)">Récap introuvable.</p>' :
      (x.coach_note ? '<div style="border:1px solid color-mix(in srgb,var(--accent) 45%,var(--border));border-radius:12px;padding:12px 14px;margin-top:12px"><div style="font:400 16px \'Bebas Neue\',sans-serif;letter-spacing:1.4px;color:var(--accent)">Le mot de ton coach</div><div style="font-size:14px;line-height:1.55;margin-top:4px;white-space:pre-wrap">' + esc(x.coach_note) + '</div></div>' : '') +
      '<div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px 14px;margin-top:10px;font-size:13.5px;line-height:1.55">' + esc(x.sent_body || '') +
      ((v.rpe_by_day || []).length ? '<div style="display:flex;gap:5px;margin-top:10px">' + v.rpe_by_day.map(function (d) { var dt = new Date(d.date + 'T12:00:00'); return '<span style="flex:1 1 0;min-width:0;background:var(--card2);border:1px solid var(--border);border-radius:10px;padding:6px 2px;text-align:center"><span style="display:block;font-size:10.5px;color:var(--muted);text-transform:uppercase">' + ['dim','lun','mar','mer','jeu','ven','sam'][dt.getDay()] + ' ' + dt.getDate() + '</span><span style="display:block;font-size:9.5px;color:var(--muted)">RPE</span><b style="font:400 22px/1 \'Bebas Neue\',sans-serif">' + String(d.rpe).replace('.', ',') + '</b><span style="display:block;font-size:10.5px;color:var(--muted)">' + d.ua + ' UA</span></span>'; }).join('') + '</div>' : '') +
      '</div>' +
      (goals.length ? '<div id="acy-goals" style="margin:10px 0 0"><div class="h">Objectifs du cycle' + (cy ? ' · <b>' + esc(cy.name) + '</b>' : '') + '</div><ul>' + goals.map(function (g) { return '<li class="p' + (g.p || 3) + '"><u>P' + (g.p || 3) + '</u><span>' + esc(g.t) + '</span></li>'; }).join('') + '</ul></div>' : '');
    ov.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="acy-rt" style="width:100%;max-width:520px;background:var(--dark);border:1px solid var(--border2);border-radius:18px;padding:16px;color:var(--text);font:14px \'DM Sans\',sans-serif">' +
      '<div style="display:flex;align-items:center;gap:10px"><h2 id="acy-rt" style="flex:1;margin:0;font:400 24px/1.1 \'Bebas Neue\',sans-serif;letter-spacing:1.5px">' + esc((x && x.sent_title) || 'Ta semaine') + '</h2><button type="button" aria-label="Fermer" style="width:40px;height:40px;border-radius:20px;border:1px solid var(--border2);background:var(--card);color:var(--text);cursor:pointer">✕</button></div>' + body + '</div>';
    document.body.appendChild(ov);
    var close = function () { ov.remove(); };
    ov.querySelector('button').onclick = close;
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
    if (document.getElementById('page-profil')) profilCard().catch(function () {});
    var ph = document.getElementById('cyc-phase'); if (ph && !ph.querySelector('.acy-pw')) pill().catch(function () {});
  }, 1500);
})();
