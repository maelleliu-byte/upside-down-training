/* ============================================================================
 * perf-athlete.js — barre de l'espace perso (vue coach) rangée + « Performances »
 * ----------------------------------------------------------------------------
 * Ordre : Suivi · Objectifs · Profils (Force / Endurance) · Dispos · Performances
 * « Performances » : tous les PR de l'athlète (athlete_prs) par catégorie et
 * mouvement, meilleur résultat de chaque format + tout l'historique daté,
 * et ses scores de benchmarks. Recherche par nom.
 * ========================================================================== */
(function () {
  'use strict';
  if (window.__patchBound_perfAthlete) return;
  window.__patchBound_perfAthlete = true;

  function esc(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function ath() { return window.currentPersoAthlete || (typeof currentPersoAthlete !== 'undefined' ? currentPersoAthlete : null); }
  function dfr(iso) { if (!iso) return ''; var d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', ''); }
  var CAT = { force: 'Force', halterophilie: 'Haltérophilie', weightlifting: 'Haltérophilie', gymnastique: 'Gymnastique', gymnastics: 'Gymnastique', cardio: 'Cardio / endurance', endurance: 'Cardio / endurance', strongman: 'Strongman' };

  /* ---------- barre rangée ---------- */
  function organize() {
    var sui = document.getElementById('perso-suivi-btn'); if (!sui) return;
    var bar = sui.parentNode;
    var force = bar.querySelector('.perso-suivi-btn[onclick^="openProfilsForce"]');
    var endu = bar.querySelector('.perso-suivi-btn[onclick^="openProfilsEndurance"]');
    var dsp = bar.querySelector('.perso-suivi-btn[onclick^="openDisposAthlete"]');
    var obj = document.getElementById('ob-perso-btn');
    if (force) force.style.display = 'none';
    if (endu) endu.style.display = 'none';
    var prof = document.getElementById('pa-prof-btn');
    if (!prof && (force || endu)) {
      prof = document.createElement('button'); prof.type = 'button'; prof.id = 'pa-prof-btn'; prof.className = 'perso-suivi-btn';
      prof.title = 'Profils force (charge-vitesse) et endurance (lactate, RPE, PC / VC)'; prof.textContent = '⚡ Profils ▾';
    }
    var perf = document.getElementById('pa-perf-btn');
    if (!perf) {
      perf = document.createElement('button'); perf.type = 'button'; perf.id = 'pa-perf-btn'; perf.className = 'perso-suivi-btn';
      perf.title = 'Tous les PR et benchmarks de l’athlète'; perf.textContent = '📈 Performances';
    }
    var want = [sui, obj, prof, dsp, perf].filter(Boolean), cur = sui;
    want.slice(1).forEach(function (el) { if (cur.nextElementSibling !== el) cur.insertAdjacentElement('afterend', el); cur = el; });
  }
  // clics délégués : le bouton peut être recréé par d'autres modules (icônes), un onclick posé dessus serait perdu
  document.addEventListener('click', function (e) {
    var pb = e.target.closest && e.target.closest('#pa-prof-btn');
    if (pb) { e.preventDefault(); e.stopPropagation(); menu(pb); return; }
    var fb = e.target.closest && e.target.closest('#pa-perf-btn');
    if (fb) { e.preventDefault(); e.stopPropagation(); closeMenu(); openPerf(); }
  }, true);
  function closeMenu() { var m = document.getElementById('pa-menu'); if (m) m.remove(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeMenu(); var o = document.getElementById('pa-ov'); if (o) o.remove(); } });
  function menu(btn) {
    css(); // les styles du menu n'étaient chargés qu'à l'ouverture de Performances : menu invisible sans eux
    var old = document.getElementById('pa-menu'); if (old) { old.remove(); return; }
    var m = document.createElement('div'); m.id = 'pa-menu';
    m.innerHTML = '<button type="button" data-k="force">Profils force<small>Charge-vitesse, journal VBT</small></button><button type="button" data-k="endu">Profils endurance<small>Lactate, RPE, PC / VC, zones</small></button>';
    var r = btn.getBoundingClientRect();
    m.style.top = (r.bottom + 6) + 'px'; m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 250)) + 'px';
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      var b = e.target.closest('[data-k]'); if (!b) return; m.remove();
      if (b.dataset.k === 'force' && window.openProfilsForce) window.openProfilsForce();
      if (b.dataset.k === 'endu' && window.openProfilsEndurance) window.openProfilsEndurance();
    });
    setTimeout(function () { document.addEventListener('click', function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', off); } }); }, 0);
  }

  /* ---------- Performances ---------- */
  function fmtVal(mv, f, v) {
    try { if (typeof getPRModeFor === 'function' && typeof formatPRValue === 'function') { var md = getPRModeFor(mv, f); if (md !== 'number') return { t: formatPRValue(v, md), md: md }; return { t: (+v) + ' ' + (mv.unit || ''), md: md }; } } catch (e) {}
    return { t: (+v) + ' ' + (mv.unit || ''), md: 'number' };
  }
  async function openPerf() {
    var a = ath(); if (!a || !a.id) return;
    css();
    var ov = document.createElement('div'); ov.id = 'pa-ov';
    ov.innerHTML = '<div class="pa-sh"><div class="pa-top"><div><b>PERFORMANCES</b><span>' + esc(a.full_name || a.email || '') + '</span></div><button type="button" class="pa-x" aria-label="Fermer">×</button></div>' +
      '<input type="search" class="pa-q" placeholder="Rechercher un mouvement, un benchmark…"><div class="pa-body"><p class="pa-empty">Chargement…</p></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.pa-x')) ov.remove(); var h = e.target.closest('.pa-fmt'); if (h) h.parentNode.classList.toggle('open'); });
    var r = await Promise.all([
      sb.from('athlete_prs').select('id,movement_id,value,recorded_at,format,notes,note,is_coach_estimate,movements(id,name,category,unit,subcategory)').eq('athlete_id', a.id).order('recorded_at', { ascending: false }).limit(2000),
      sb.from('benchmark_scores').select('id,benchmark_id,level,score_value,score_text,recorded_at,benchmarks(name,score_type,category)').eq('athlete_id', a.id).order('recorded_at', { ascending: false }).limit(500)
    ]);
    var prs = (r[0].data || []).filter(function (x) { return x.movements; }), bms = (r[1].data || []).filter(function (x) { return x.benchmarks; });
    // regroupe : catégorie → mouvement → format
    var tree = {};
    prs.forEach(function (p) {
      var mv = p.movements, c = CAT[(mv.category || '').toLowerCase()] || (mv.category ? mv.category.charAt(0).toUpperCase() + mv.category.slice(1) : 'Autres');
      var T = tree[c] = tree[c] || {}, M = T[mv.name] = T[mv.name] || { mv: mv, f: {} };
      (M.f[p.format || '—'] = M.f[p.format || '—'] || []).push(p);
    });
    var html = '', cats = Object.keys(tree).sort();
    cats.forEach(function (c) {
      html += '<div class="pa-cat">' + esc(c) + '</div>';
      Object.keys(tree[c]).sort(function (x, y) { return x.localeCompare(y, 'fr'); }).forEach(function (name) {
        var M = tree[c][name];
        var rows = Object.keys(M.f).map(function (f) {
          var list = M.f[f], md = fmtVal(M.mv, f, list[0].value).md;
          var best = list.reduce(function (b, x) { return md === 'time' ? (+x.value < +b.value ? x : b) : (+x.value > +b.value ? x : b); });
          var hist = list.map(function (x) { return '<li><span>' + esc(dfr(x.recorded_at)) + '</span><b>' + esc(fmtVal(M.mv, f, x.value).t) + '</b>' + (x.is_coach_estimate ? '<em>estimé coach</em>' : '') + ((x.note || x.notes) ? '<i>' + esc(x.note || x.notes) + '</i>' : '') + '</li>'; }).join('');
          return '<div class="pa-row"><button type="button" class="pa-fmt"><span class="f">' + esc(f) + '</span><b' + (fmtVal(M.mv, f, best.value).t.length > 10 ? ' class="l"' : '') + '>' + esc(fmtVal(M.mv, f, best.value).t) + '</b><span class="d">' + esc(dfr(best.recorded_at)) + (list.length > 1 ? ' · ' + list.length + ' entrées' : '') + '</span><span class="c">›</span></button><ul class="pa-hist">' + hist + '</ul></div>';
        }).join('');
        html += '<div class="pa-mv" data-q="' + esc((name + ' ' + c).toLowerCase()) + '"><div class="pa-mn">' + esc(name) + '</div>' + rows + '</div>';
      });
    });
    if (bms.length) {
      var byB = {}; bms.forEach(function (b) { (byB[b.benchmarks.name] = byB[b.benchmarks.name] || []).push(b); });
      html += '<div class="pa-cat">Benchmarks</div>' + Object.keys(byB).sort(function (x, y) { return x.localeCompare(y, 'fr'); }).map(function (n) {
        var L = byB[n];
        var hist = L.map(function (x) { return '<li><span>' + esc(dfr(x.recorded_at)) + '</span><b>' + esc(x.score_text || x.score_value) + '</b>' + (x.level ? '<em>' + esc(String(x.level).toUpperCase()) + '</em>' : '') + '</li>'; }).join('');
        return '<div class="pa-mv" data-q="' + esc((n + ' benchmark').toLowerCase()) + '"><div class="pa-row"><button type="button" class="pa-fmt"><span class="f">' + esc(n) + '</span><b>' + esc(L[0].score_text || L[0].score_value) + '</b><span class="d">' + esc(dfr(L[0].recorded_at)) + (L.length > 1 ? ' · ' + L.length + ' entrées' : '') + '</span><span class="c">›</span></button><ul class="pa-hist">' + hist + '</ul></div></div>';
      }).join('');
    }
    var body = ov.querySelector('.pa-body');
    body.innerHTML = html || '<p class="pa-empty">Aucun PR ni benchmark enregistré pour l’instant.</p>';
    var q = ov.querySelector('.pa-q');
    q.oninput = function () {
      var t = q.value.trim().toLowerCase();
      body.querySelectorAll('.pa-mv').forEach(function (el) { el.style.display = !t || el.dataset.q.indexOf(t) >= 0 ? '' : 'none'; });
      body.querySelectorAll('.pa-cat').forEach(function (h) { var n = h.nextElementSibling, any = false; while (n && !n.classList.contains('pa-cat')) { if (n.style.display !== 'none') any = true; n = n.nextElementSibling; } h.style.display = any ? '' : 'none'; });
    };
  }
  window.openPerformancesAthlete = openPerf;

  function css() {
    if (document.getElementById('perfath-css')) return;
    var s = document.createElement('style'); s.id = 'perfath-css';
    s.textContent =
      '#pa-menu{position:fixed;z-index:99980;background:var(--card);border:1px solid var(--border2);border-radius:12px;padding:6px;box-shadow:0 10px 30px rgba(0,0,0,.45);display:flex;flex-direction:column;min-width:230px}' +
      '#pa-menu button{background:none;border:0;border-radius:8px;color:var(--text);text-align:left;padding:9px 10px;font:700 13px "DM Sans",sans-serif;cursor:pointer}#pa-menu button:hover{background:var(--dark)}' +
      '#pa-menu small{display:block;font-weight:500;font-size:11.5px;color:var(--muted);margin-top:2px}' +
      '#pa-ov{position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.7);display:flex;align-items:flex-start;justify-content:center;padding:4vh 10px}' +
      '#pa-ov .pa-sh{background:var(--card);border:1px solid var(--border2);border-radius:16px;width:100%;max-width:640px;max-height:92vh;display:flex;flex-direction:column;overflow:hidden}' +
      '.pa-top{display:flex;justify-content:space-between;align-items:center;padding:14px 16px 8px}.pa-top b{font:400 24px/1 "Bebas Neue",sans-serif;letter-spacing:1.5px;display:block}.pa-top span{font-size:12px;color:var(--muted)}' +
      '.pa-x{background:none;border:0;color:var(--muted);font-size:26px;cursor:pointer}' +
      '.pa-q{margin:0 16px 8px;background:var(--dark);border:1px solid var(--border2);border-radius:10px;color:var(--text);padding:10px 12px;font:14px "DM Sans",sans-serif}' +
      '.pa-body{overflow-y:auto;padding:0 16px 18px}.pa-empty{color:var(--muted);font-size:13px}' +
      '.pa-cat{margin:16px 0 6px;font:700 11px "DM Sans",sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}' +
      '.pa-mv{border-top:1px solid var(--border);padding:8px 0}.pa-mn{font:700 14px "DM Sans",sans-serif;margin-bottom:2px}' +
      '.pa-fmt{width:100%;display:grid;grid-template-columns:minmax(80px,1fr) auto minmax(90px,auto) 14px;gap:10px;align-items:baseline;background:none;border:0;color:var(--text);padding:6px 0;cursor:pointer;text-align:left;font:13px "DM Sans",sans-serif}' +
      '.pa-fmt .f{color:var(--muted)}.pa-fmt b.l{font:700 13px/1.2 "DM Sans",sans-serif;letter-spacing:0}.pa-fmt b{font:400 20px/1 "Bebas Neue",sans-serif;letter-spacing:.5px}.pa-fmt .d{font-size:11.5px;color:var(--muted);text-align:right}.pa-fmt .c{color:var(--muted);transition:transform .15s}' +
      '.pa-row.open .pa-fmt .c{transform:rotate(90deg)}.pa-hist{display:none;list-style:none;margin:0 0 6px;padding:0 0 0 10px;border-left:2px solid var(--border2)}.pa-row.open .pa-hist{display:block}' +
      '.pa-hist li{display:flex;gap:10px;align-items:baseline;font-size:12.5px;padding:3px 0}.pa-hist span{min-width:92px;color:var(--muted)}.pa-hist em{font-style:normal;font-size:10.5px;color:var(--accent)}.pa-hist i{color:var(--muted);font-size:11.5px}';
    document.head.appendChild(s);
  }
  setInterval(organize, 1200);
  if (document.readyState !== 'loading') organize(); else document.addEventListener('DOMContentLoaded', organize);
})();
