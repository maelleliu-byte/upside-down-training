/* Objectifs — court / moyen / long terme par athlète (table athlete_goals).
   · Coach : bouton « 🎯 Objectifs » dans l'espace perso de l'athlète (édition).
   · Athlète : carte « Mes objectifs » dans son Profil (modifiable), comme les disponibilités. */
(function () {
  var HZ = [
    { k: 'court', label: 'Court terme', hint: 'Les prochaines semaines' },
    { k: 'moyen', label: 'Moyen terme', hint: 'Les prochains mois' },
    { k: 'long', label: 'Long terme', hint: "L'année et au-delà" }
  ];
  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function client() { return typeof sb !== 'undefined' ? sb : null; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function fmtD(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

  var CSS = [
    '.ob-ov{position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.6);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:20px 12px}',
    '.ob-sheet{width:100%;max-width:980px;background:var(--dark);border:1px solid var(--border);border-radius:16px;padding:18px}',
    '.ob-sheet-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}',
    '.ob-sheet-h b{font-family:"Bebas Neue",sans-serif;font-size:22px;letter-spacing:2px;font-weight:400;display:block}',
    '.ob-sheet-h span{font-size:12px;color:var(--muted)}',
    '.ob-x{width:40px;height:40px;border-radius:20px;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer;flex:none}',
    '.ob-grid{display:grid;gap:12px}',
    '@media (min-width:760px),(orientation:landscape) and (min-width:640px) and (max-height:600px){.ob-sheet .ob-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}',
    '.ob-card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px}',
    '.ob-card h4{margin:0;font-family:"Bebas Neue",sans-serif;font-size:20px;letter-spacing:1.5px;font-weight:400;color:var(--accent)}',
    '.ob-card .hint{font-size:12px;color:var(--muted);margin-top:-6px}',
    '.ob-card textarea{min-height:130px;resize:vertical;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:14px/1.5 "DM Sans",sans-serif}',
    '.ob-row{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}',
    '.ob-row input{min-height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:13px "DM Sans",sans-serif}',
    '.ob-meta{font-size:11px;color:var(--muted);min-height:14px}',
    '.ob-foot{font-size:12px;color:var(--muted);margin-top:12px}',
    /* carte athlète (Profil) */
    '#ob-card-a{margin:0 20px 16px;background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden}',
    '#ob-card-a .ob-ah{display:flex;align-items:center;gap:10px;justify-content:space-between;width:100%;min-height:46px;padding:12px 14px;background:none;border:none;color:var(--text);font:700 13px "DM Sans",sans-serif;letter-spacing:0;cursor:pointer;text-align:left}',
    '#ob-card-a .ob-chev{font-size:12px;color:var(--muted);transition:transform .2s}',
    '#ob-card-a.open .ob-chev{transform:rotate(180deg)}',
    '#ob-card-a .ob-ab{display:none;padding:0 14px 14px;flex-direction:column;gap:10px}',
    '#ob-card-a.open .ob-ab{display:flex}',
    '#ob-card-a .ob-ai{background:var(--card2);border-radius:12px;padding:12px}',
    '#ob-card-a .ob-ai h5{margin:0 0 4px;font:700 11px "DM Sans",sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:var(--accent)}',
    '#ob-card-a .ob-ai h5 span{color:var(--muted);font-weight:600;letter-spacing:0;text-transform:none}',
    '#ob-card-a .ob-ai textarea{width:100%;box-sizing:border-box;min-height:70px;resize:vertical;margin:4px 0 8px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:15px/1.5 "DM Sans",sans-serif}',
    '#ob-card-a .ob-n{font:600 12px "DM Sans",sans-serif;letter-spacing:0;color:var(--muted);margin-right:10px}',
    '#ob-card-a .ob-afoot{font-size:12px;color:var(--muted)}',
    '#ob-card-a .ob-ai small{display:block;margin-top:6px;font-size:11px;color:var(--muted);min-height:13px}'
  ].join('\n');
  function css() { if (!document.getElementById('ob-css')) { var s = document.createElement('style'); s.id = 'ob-css'; s.textContent = CSS; document.head.appendChild(s); } }

  async function loadGoals(id) {
    var r = await client().from('athlete_goals').select('*').eq('athlete_id', id);
    var g = {}; (r.data || []).forEach(function (x) { g[x.horizon] = x; }); return g;
  }

  /* ============ COACH : overlay depuis l'espace perso ============ */
  var C = { ath: null, goals: null };
  window.openObjectifsAthlete = async function (athleteId, name) {
    var ath = athleteId ? { id: athleteId, full_name: name } : (window.currentPersoAthlete || (typeof currentPersoAthlete !== 'undefined' ? currentPersoAthlete : null));
    if (!ath || !ath.id) return;
    css();
    C.ath = ath; C.goals = null;
    var ov = document.getElementById('ob-ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'ob-ov'; ov.className = 'ob-ov';
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Objectifs de l’athlète');
      ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
      document.body.appendChild(ov);
    }
    render();
    try { C.goals = await loadGoals(ath.id); } catch (e) { console.error('[objectifs]', e); C.goals = {}; }
    render();
  };
  function close() { saveAll(); var ov = document.getElementById('ob-ov'); if (ov) ov.remove(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.getElementById('ob-ov')) close(); });

  function render() {
    var ov = document.getElementById('ob-ov'); if (!ov) return;
    var h = '<div class="ob-sheet"><div class="ob-sheet-h"><div><b>Objectifs</b><span>' + esc(C.ath.full_name || C.ath.email || 'Athlète') + '</span></div>' +
      '<button type="button" class="ob-x" id="ob-close" aria-label="Fermer">✕</button></div>';
    if (!C.goals) { ov.innerHTML = h + '<div class="spinner"></div></div>'; ov.querySelector('#ob-close').onclick = close; return; }
    h += '<div class="ob-grid">' + HZ.map(function (z) {
      var g = C.goals[z.k] || {};
      return '<div class="ob-card"><h4>' + z.label + '</h4><div class="hint">' + z.hint + '</div>' +
        '<textarea data-hz="' + z.k + '" aria-label="Objectif ' + z.label.toLowerCase() + '" placeholder="Objectif ' + z.label.toLowerCase() + '…">' + esc(g.text || '') + '</textarea>' +
        '<label class="ob-row">Échéance <input type="date" data-due="' + z.k + '" value="' + esc(g.due || '') + '"></label>' +
        '<div class="ob-meta" id="ob-meta-' + z.k + '">' + (g.updated_at ? 'Mis à jour le ' + fmtD(g.updated_at) : '') + '</div></div>';
    }).join('') + '</div><div class="ob-foot">Enregistré automatiquement. L’athlète voit et peut modifier ses objectifs depuis son Profil.</div></div>';
    ov.innerHTML = h;
    ov.querySelector('#ob-close').onclick = close;
    ov.querySelectorAll('[data-hz]').forEach(function (t) { t.onblur = function () { save(t.dataset.hz); }; });
    ov.querySelectorAll('[data-due]').forEach(function (d) { d.onchange = function () { save(d.dataset.due); }; });
  }
  function saveAll() { if (C.goals) HZ.forEach(function (z) { save(z.k); }); }
  async function save(k) {
    var ov = document.getElementById('ob-ov'); if (!ov || !C.ath || !C.goals) return;
    var t = ov.querySelector('[data-hz="' + k + '"]'), d = ov.querySelector('[data-due="' + k + '"]');
    if (!t || !d) return;
    var text = t.value.trim(), due = d.value || null, old = C.goals[k] || {};
    if ((old.text || '') === text && (old.due || null) === due) return;
    var row = { athlete_id: C.ath.id, horizon: k, text: text, due: due, updated_at: new Date().toISOString(), updated_by: uid() };
    C.goals[k] = row;
    var r = await client().from('athlete_goals').upsert(row);
    if (r.error) { C.goals[k] = old; toast('❌ ' + r.error.message); return; }
    var m = document.getElementById('ob-meta-' + k); if (m) m.textContent = 'Enregistré ✓';
  }

  /* Bouton dans la barre de l'espace perso, à côté de « 📅 Dispos » */
  function ensureBtn() {
    var dsp = document.querySelector('.perso-suivi-btn[onclick^="openDisposAthlete"]');
    if (!dsp || document.getElementById('ob-perso-btn')) return;
    var b = document.createElement('button');
    b.id = 'ob-perso-btn'; b.className = 'perso-suivi-btn'; b.type = 'button';
    b.title = 'Objectifs de l’athlète : court, moyen et long terme';
    b.textContent = '🎯 Objectifs';
    b.onclick = function () { window.openObjectifsAthlete(); };
    dsp.insertAdjacentElement('afterend', b);
  }

  /* ============ ATHLÈTE : carte « Mes objectifs » dans le Profil (modifiable) ============ */
  var A = { goals: null, loading: false };
  function cp() { return typeof currentProfile !== 'undefined' ? currentProfile : null; }
  function host() { return document.getElementById('pf-top') || document.getElementById('page-profil'); }
  function eligibleA() { var p = cp(); return !!(uid() && p && (p.coach_id || (A.goals && Object.keys(A.goals).length))); }
  function injectA() {
    var h = host(), cur = document.getElementById('ob-card-a');
    if (!h || !uid()) return;
    if (A.goals === null && !A.loading) {
      A.loading = true;
      loadGoals(uid()).then(function (g) { A.goals = g; A.loading = false; renderA(); }, function () { A.goals = {}; A.loading = false; });
    }
    if (!eligibleA()) { if (cur) cur.remove(); return; }
    if (cur && h.contains(cur)) return;
    if (cur) cur.remove();
    css();
    var c = document.createElement('div'); c.id = 'ob-card-a';
    try { if (localStorage.getItem('udt_ob_open') === '1') c.classList.add('open'); } catch (e) {}
    h.appendChild(c);
    renderA();
  }
  function renderA() {
    var c = document.getElementById('ob-card-a');
    if (!c) { injectA(); return; }
    var open = c.classList.contains('open'), g = A.goals || {};
    var filled = HZ.filter(function (z) { return g[z.k] && g[z.k].text; }).length;
    c.innerHTML = '<button type="button" class="ob-ah" aria-expanded="' + open + '">🎯 Mes objectifs<span style="flex:1"></span><span class="ob-n">' + (filled ? filled + '/3' : '') + '</span><span class="ob-chev">▾</span></button><div class="ob-ab">' +
      (A.goals === null ? '<div class="spinner"></div>' : HZ.map(function (z) {
        var x = g[z.k] || {};
        return '<div class="ob-ai"><h5>' + z.label + ' <span>· ' + z.hint + '</span></h5>' +
          '<textarea data-ahz="' + z.k + '" rows="3" aria-label="Mon objectif ' + z.label.toLowerCase() + '" placeholder="Ton objectif ' + z.label.toLowerCase() + '…">' + esc(x.text || '') + '</textarea>' +
          '<label class="ob-row">Échéance <input type="date" data-adue="' + z.k + '" value="' + esc(x.due || '') + '"></label>' +
          '<small id="ob-ameta-' + z.k + '">' + (x.updated_at ? 'Mis à jour le ' + fmtD(x.updated_at) : '') + '</small></div>';
      }).join('') + '<div class="ob-afoot">Ton coach voit tes objectifs et peut les ajuster avec toi.</div>') + '</div>';
    var head = c.querySelector('.ob-ah');
    head.onclick = function () { var o = c.classList.toggle('open'); head.setAttribute('aria-expanded', o); try { localStorage.setItem('udt_ob_open', o ? '1' : '0'); } catch (e) {} };
    c.querySelectorAll('[data-ahz]').forEach(function (t) { t.onblur = function () { saveA(t.dataset.ahz); }; });
    c.querySelectorAll('[data-adue]').forEach(function (d) { d.onchange = function () { saveA(d.dataset.adue); }; });
  }
  async function saveA(k) {
    var c = document.getElementById('ob-card-a'); if (!c || !A.goals) return;
    var t = c.querySelector('[data-ahz="' + k + '"]'), d = c.querySelector('[data-adue="' + k + '"]');
    var text = t.value.trim(), due = d.value || null, old = A.goals[k] || {};
    if ((old.text || '') === text && (old.due || null) === due) return;
    var row = { athlete_id: uid(), horizon: k, text: text, due: due, updated_at: new Date().toISOString(), updated_by: uid() };
    A.goals[k] = row;
    var r = await client().from('athlete_goals').upsert(row);
    if (r.error) { A.goals[k] = old; toast('❌ ' + r.error.message); return; }
    var m = document.getElementById('ob-ameta-' + k); if (m) m.textContent = 'Enregistré ✓';
    var n = c.querySelector('.ob-n'); if (n) { var f = HZ.filter(function (z) { return A.goals[z.k] && A.goals[z.k].text; }).length; n.textContent = f ? f + '/3' : ''; }
  }

  function tick() { ensureBtn(); injectA(); }
  function init() { tick(); setInterval(tick, 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
