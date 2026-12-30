/* =========================================================================
   MES PROFILS — onglet Profil de l'athlète
   Liste les profilages réalisés (PC / VC, lactate, RPE, charge-vitesse) : un appui ouvre
   l'outil en lecture seule (?ro=1) sur les zones, avec la fiche des zones
   et le profil complet PDF (orientations de l'entraînement).
   ========================================================================= */
(function () {
  if (window.__mesProfilsBound) return;
  window.__mesProfilsBound = true;

  var MODS = { bike: 'Bike Erg', row: 'Row', ski: 'Ski Erg', assault: 'Assault Bike', echo: 'Echo Bike', velo: 'Vélo', run: 'Course à pied' };
  var LVM = { bsq: 'Back Squat', fsq: 'Front Squat', bench: 'Bench Press', dl: 'Deadlift', ohp: 'Shoulder Press' };
  var CSS =
    '#pf-fold-tests .mp-row{width:100%;display:flex;align-items:center;gap:10px;padding:11px 12px;margin-top:8px;background:var(--card2);' +
    'border:1px solid var(--border);border-radius:10px;color:var(--text);font:inherit;text-align:left;cursor:pointer}' +
    '#pf-fold-tests .mp-row:hover{border-color:var(--accent)}' +
    '#pf-fold-tests .mp-tag{font-size:10px;font-weight:700;letter-spacing:.06em;padding:3px 7px;border-radius:6px;background:rgba(45,212,191,.14);color:var(--accent);white-space:nowrap}' +
    '#pf-fold-tests .mp-tx{flex:1;min-width:0}#pf-fold-tests .mp-tx b{display:block;font-size:13px}' +
    '#pf-fold-tests .mp-tx small{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}' +
    '#pf-fold-tests .mp-go{color:var(--muted);font-size:16px}' +
    '#pf-fold-tests .mp-hint{font-size:11.5px;color:var(--muted);margin:10px 2px 0;line-height:1.45}' +
    '#mp-ov{position:fixed;inset:0;z-index:9000;background:var(--bg,#0b0b0c);display:flex;flex-direction:column}' +
    '#mp-ov .mp-bar{display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 10px) 14px 10px;border-bottom:1px solid var(--border)}' +
    '#mp-ov .mp-back{background:transparent;border:1px solid var(--border);border-radius:8px;color:var(--text);font:600 13px inherit;padding:7px 12px;cursor:pointer}' +
    '#mp-ov .mp-ti{font-size:13px;font-weight:700;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#mp-ov iframe{flex:1;width:100%;border:0;background:transparent}';

  function esc(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function dFR(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }
  function cli() { try { return typeof sb !== 'undefined' ? sb : null; } catch (e) { return null; } }
  function me() { try { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; } catch (e) { return null; } }
  function toolUrl(id, fallback) {
    var t = (window.__OUTILS__ || []).find(function (x) { return x.id === id; });
    return t ? t.url : fallback;
  }

  function open(item) {
    var lv = item.kind === 'lv';
    var base = lv ? toolUrl('lvtest', '/lv-test.html') : item.kind === 'pc' ? toolUrl('pc', '/pc.html') : toolUrl(item.kind === 'rpe' ? 'rpe' : 'lactate', item.kind === 'rpe' ? '/lactate.html?mode=rpe' : '/lactate.html');
    var url = base + (base.indexOf('?') > -1 ? '&' : '?') + 'ro=1&tab=' + (lv ? 'profil&mv=' : 'zones&mod=') + encodeURIComponent(item.mod);
    var ov = document.getElementById('mp-ov');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = 'mp-ov';
    ov.innerHTML = '<div class="mp-bar"><button class="mp-back" type="button">Profil</button><div class="mp-ti">' + esc(item.title) + '</div></div>' +
      '<iframe src="' + esc(url) + '" title="' + esc(item.title) + '"></iframe>';
    ov.querySelector('.mp-back').addEventListener('click', function () { ov.remove(); });
    document.body.appendChild(ov);
  }

  var _items = null, _for = null, _busy = false;
  async function load() {
    var c = cli(), id = me();
    if (!c || !id || _busy) return;
    if (_for === id && _items) return render();
    _busy = true;
    try {
      var r = await Promise.all([
        c.from('cp_tests').select('modality,date3,date12,created_at,cp,adj3,adj12').eq('athlete_id', id),
        c.from('endurance_tests').select('kind,modality,test_date,created_at,s1,s2').eq('athlete_id', id),
        c.from('athlete_prs').select('value,recorded_at,format,movements(name)').eq('athlete_id', id).eq('is_coach_estimate', true),
        c.from('lv_tests').select('movement,test_date,created_at,rm').eq('athlete_id', id)
      ]);
      // valeur de travail fixée par le coach (PC / VC), datée du test ou après : elle prime
      var MV2K = { 'Run': 'run', 'Row': 'row', 'Ski Erg': 'ski', 'Bike Erg': 'bike', 'Assault Bike': 'assault', 'Echo Bike': 'echo' }, est = {};
      ((r[2] && r[2].data) || []).forEach(function (p) {
        var f = String(p.format || '').toLowerCase().replace(/\s+/g, '');
        if (f !== 'vitessecritique' && f !== 'puissancecritique') return;
        var k = MV2K[(p.movements && p.movements.name) || ''];
        if (k && (!est[k] || String(p.recorded_at) > String(est[k].recorded_at))) est[k] = p;
      });
      var items = [], seen = {};
      ((r[0] && r[0].data) || []).map(function (t) { t._d = [t.date3, t.date12].sort().pop() || String(t.created_at).slice(0, 10); return t; })
        .sort(function (a, b) { return b._d.localeCompare(a._d) || String(b.created_at).localeCompare(String(a.created_at)); })
        .forEach(function (t) {
          if (seen['pc' + t.modality]) return; seen['pc' + t.modality] = 1;
          var run = t.modality === 'run', e = est[t.modality];
          if (e && String(e.recorded_at) >= t._d) t = Object.assign({}, t, { cp: +e.value });
          items.push({ kind: 'pc', mod: t.modality, d: t._d, tag: run ? 'VC' : 'PC',
            title: (run ? 'Vitesse critique' : 'Puissance critique') + ' · ' + (MODS[t.modality] || t.modality),
            val: run ? (function (s) { s = Math.round(3600 / +t.cp); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' /km'; })() : Math.round(+t.cp) + ' W' });
        });
      ((r[1] && r[1].data) || []).slice()
        .sort(function (a, b) { return String(b.test_date).localeCompare(String(a.test_date)) || String(b.created_at).localeCompare(String(a.created_at)); })
        .forEach(function (t) {
          var k = t.kind === 'rpe' ? 'rpe' : 'lactate';
          if (seen[k + t.modality]) return; seen[k + t.modality] = 1;
          items.push({ kind: k, mod: t.modality, d: String(t.test_date || '').slice(0, 10), tag: k === 'rpe' ? 'RPE' : 'LACTATE',
            title: 'Profilage ' + (k === 'rpe' ? 'RPE' : 'lactate') + ' · ' + (MODS[t.modality] || t.modality),
            val: 'S1 ' + t.s1 + ' W' + (t.s2 != null ? ' · S2 ' + t.s2 + ' W' : '') });
        });
      ((r[3] && r[3].data) || []).slice()
        .sort(function (a, b) { return String(b.test_date).localeCompare(String(a.test_date)) || String(b.created_at).localeCompare(String(a.created_at)); })
        .forEach(function (t) {
          if (!LVM[t.movement] || seen['lv' + t.movement]) return; seen['lv' + t.movement] = 1;
          items.push({ kind: 'lv', mod: t.movement, d: String(t.test_date || '').slice(0, 10), tag: 'C/V',
            title: 'Charge-vitesse · ' + LVM[t.movement], val: 'RM ' + String(+t.rm).replace('.', ',') + ' kg' });
        });
      items.sort(function (a, b) { return String(b.d).localeCompare(String(a.d)); });
      _items = items; _for = id;
    } catch (e) { _items = []; _for = id; }
    _busy = false;
    render();
  }

  function render() {
    var page = document.getElementById('page-profil');
    if (!page) return;
    var f = document.getElementById('pf-fold-tests');
    if (!_items || !_items.length) { if (f) f.remove(); return; }
    if (!f) {
      f = document.createElement('div');
      f.className = 'pf-fold';
      f.id = 'pf-fold-tests';
      var openSt = false; try { openSt = localStorage.getItem('pf-fold-tests') === '1'; } catch (e) {}
      if (openSt) f.classList.add('open');
      f.innerHTML = '<button type="button" class="pf-fold-head" aria-expanded="' + openSt + '"><span class="pf-ic">📈</span>' +
        '<span class="pf-t">Mes profils d\'entraînement</span><span class="pf-sum"></span><span class="pf-chev">›</span></button><div class="pf-fold-body"></div>';
      f.querySelector('.pf-fold-head').addEventListener('click', function () {
        var o = !f.classList.contains('open');
        f.classList.toggle('open', o);
        f.querySelector('.pf-fold-head').setAttribute('aria-expanded', o);
        try { localStorage.setItem('pf-fold-tests', o ? '1' : '0'); } catch (e) {}
      });
    }
    var anchor = document.getElementById('pf-fold-badges') || document.getElementById('pf-fold-perf');
    if (anchor && f.previousElementSibling !== anchor) anchor.insertAdjacentElement('afterend', f);
    else if (!anchor && !f.parentNode) { var top = document.getElementById('pf-top') || page; top.appendChild(f); }
    f.querySelector('.pf-sum').innerHTML = '<span class="pf-chip"><b>' + _items.length + '</b> profil' + (_items.length > 1 ? 's' : '') + '</span>';
    f.querySelector('.pf-fold-body').innerHTML = _items.map(function (x, i) {
      return '<button type="button" class="mp-row" data-i="' + i + '"><span class="mp-tag">' + esc(x.tag) + '</span>' +
        '<span class="mp-tx"><b>' + esc(x.title) + '</b><small>' + esc(x.val) + ' · ' + esc(dFR(x.d)) + '</small></span><span class="mp-go">›</span></button>';
    }).join('') + '<p class="mp-hint">Touche un profil pour voir tes zones d\'intensité, télécharger la fiche des zones et ton profil complet en PDF avec les orientations de ton entraînement.</p>';
    f.querySelectorAll('.mp-row').forEach(function (b) {
      b.addEventListener('click', function () { open(_items[+b.dataset.i]); });
    });
  }

  function init() {
    if (!document.getElementById('mp-css')) {
      var st = document.createElement('style'); st.id = 'mp-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var page = document.getElementById('page-profil');
    if (!page) return false;
    // recharge à chaque ouverture de l'onglet Profil
    var shown = function () { return page.classList.contains('active') && getComputedStyle(page).display !== 'none'; };
    var was = false;
    new MutationObserver(function () {
      var now = shown();
      if (now && !was) { _items = null; load(); }
      was = now;
    }).observe(page, { attributes: true, attributeFilter: ['style', 'class'] });
    if (shown()) { was = true; load(); }
    return true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.udtMesProfils = { reload: function () { _items = null; load(); } };
})();
