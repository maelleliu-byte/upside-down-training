/* Objectifs — Admin › Suivi individuel › Objectifs
   Court / moyen / long terme par athlète (table athlete_goals). */
(function () {
  var BTN_ID = 'anv-objectifs-btn', PANEL_ID = 'admin-anv-objectifs';
  var HZ = [
    { k: 'court', label: 'Court terme', hint: 'Les prochaines semaines' },
    { k: 'moyen', label: 'Moyen terme', hint: 'Les prochains mois' },
    { k: 'long', label: 'Long terme', hint: "L'année et au-delà" }
  ];
  var S = { mine: null, q: '', found: [], sel: null, goals: {}, loading: false };

  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function client() { return typeof sb !== 'undefined' ? sb : null; }
  function isAdm() { return typeof currentProfile !== 'undefined' && currentProfile && currentProfile.role === 'admin'; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function initials(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join(''); }
  function fmtD(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function panel() { return document.getElementById(PANEL_ID); }

  var CSS = [
    '#' + PANEL_ID + ' .ob-wrap{padding:0 20px 40px;max-width:1100px}',
    '#' + PANEL_ID + ' .ob-h{font-family:"Bebas Neue",sans-serif;font-size:28px;letter-spacing:2px;margin:4px 0 2px}',
    '#' + PANEL_ID + ' .ob-sub{font-size:13px;color:var(--muted);margin-bottom:16px}',
    '#' + PANEL_ID + ' .ob-search{width:100%;min-height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--border);background:var(--card);color:var(--text);font:15px "DM Sans",sans-serif;margin-bottom:10px}',
    '#' + PANEL_ID + ' .ob-lbl{font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:var(--muted);margin:10px 0 8px}',
    '#' + PANEL_ID + ' .ob-ath{display:flex;flex-wrap:wrap;gap:8px}',
    '#' + PANEL_ID + ' .ob-chip{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px 0 6px;border-radius:20px;border:1px solid var(--border);background:var(--card);color:var(--text);font:600 13px "DM Sans",sans-serif;cursor:pointer}',
    '#' + PANEL_ID + ' .ob-chip .av{width:28px;height:28px;border-radius:14px;background:var(--card2);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700}',
    '#' + PANEL_ID + ' .ob-chip.on{background:var(--accent);border-color:var(--accent);color:#000}',
    '#' + PANEL_ID + ' .ob-chip.on .av{background:rgba(0,0,0,.15);color:#000}',
    '#' + PANEL_ID + ' .ob-who{display:flex;align-items:center;gap:12px;margin:22px 0 12px}',
    '#' + PANEL_ID + ' .ob-who .athlete-avatar{flex:none}',
    '#' + PANEL_ID + ' .ob-who b{font-family:"Bebas Neue",sans-serif;font-size:24px;letter-spacing:1.5px;font-weight:400}',
    '#' + PANEL_ID + ' .ob-grid{display:grid;gap:12px}',
    '@media (min-width:900px),(orientation:landscape) and (min-width:640px) and (max-height:600px){#' + PANEL_ID + ' .ob-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}',
    '#' + PANEL_ID + ' .ob-card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px}',
    '#' + PANEL_ID + ' .ob-card h4{margin:0;font-family:"Bebas Neue",sans-serif;font-size:20px;letter-spacing:1.5px;font-weight:400;color:var(--accent)}',
    '#' + PANEL_ID + ' .ob-card .hint{font-size:12px;color:var(--muted);margin-top:-6px}',
    '#' + PANEL_ID + ' .ob-card textarea{min-height:130px;resize:vertical;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:14px/1.5 "DM Sans",sans-serif}',
    '#' + PANEL_ID + ' .ob-row{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}',
    '#' + PANEL_ID + ' .ob-row input{min-height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:13px "DM Sans",sans-serif}',
    '#' + PANEL_ID + ' .ob-meta{font-size:11px;color:var(--muted);min-height:14px}',
    '#' + PANEL_ID + ' .ob-empty{font-size:13px;color:var(--muted);padding:14px 0}'
  ].join('\n');
  function css() { if (!document.getElementById('ob-css')) { var s = document.createElement('style'); s.id = 'ob-css'; s.textContent = CSS; document.head.appendChild(s); } }

  async function loadMine() {
    var c = client(); if (!c || !uid()) return [];
    var r = await c.from('profiles').select('id,full_name,email').eq('coach_id', uid()).order('full_name');
    return (r.data || []).filter(function (p) { return p.id !== uid(); });
  }
  async function search(q) {
    var c = client(); if (!c) return [];
    var r = await c.from('profiles').select('id,full_name,email').ilike('full_name', '%' + q + '%').order('full_name').limit(20);
    return r.data || [];
  }
  async function loadGoals(id) {
    var r = await client().from('athlete_goals').select('*').eq('athlete_id', id);
    var g = {}; (r.data || []).forEach(function (x) { g[x.horizon] = x; }); return g;
  }

  function chip(p) {
    var on = S.sel && S.sel.id === p.id;
    return '<button type="button" class="ob-chip' + (on ? ' on' : '') + '" data-ath="' + p.id + '"><span class="av">' + esc(initials(p.full_name || p.email)) + '</span>' + esc(p.full_name || p.email) + '</button>';
  }
  function render() {
    var p = panel(); if (!p) return;
    var list = S.q.length >= 2 ? S.found : (S.mine || []);
    var h = '<div class="ob-wrap"><div class="ob-h">Objectifs</div><div class="ob-sub">Court, moyen et long terme pour chaque athlète suivi</div>' +
      '<input class="ob-search" id="ob-q" type="search" placeholder="Rechercher un athlète…" value="' + esc(S.q) + '" autocomplete="off">' +
      '<div class="ob-lbl">' + (S.q.length >= 2 ? 'Résultats' : 'Mes suivis individuels') + '</div>' +
      (S.mine === null ? '<div class="ob-empty">Chargement…</div>' : list.length ? '<div class="ob-ath">' + list.map(chip).join('') + '</div>' : '<div class="ob-empty">Aucun athlète</div>');
    if (S.sel) {
      h += '<div class="ob-who"><div class="athlete-avatar">' + esc(initials(S.sel.full_name)) + '</div><b>' + esc(S.sel.full_name || S.sel.email) + '</b></div>';
      if (S.loading) h += '<div class="ob-empty">Chargement…</div>';
      else h += '<div class="ob-grid">' + HZ.map(function (z) {
        var g = S.goals[z.k] || {};
        return '<div class="ob-card"><h4>' + z.label + '</h4><div class="hint">' + z.hint + '</div>' +
          '<textarea data-hz="' + z.k + '" placeholder="Objectif ' + z.label.toLowerCase() + '…">' + esc(g.text || '') + '</textarea>' +
          '<label class="ob-row">Échéance <input type="date" data-due="' + z.k + '" value="' + esc(g.due || '') + '"></label>' +
          '<div class="ob-meta" id="ob-meta-' + z.k + '">' + (g.updated_at ? 'Mis à jour le ' + fmtD(g.updated_at) : '') + '</div></div>';
      }).join('') + '</div>';
    }
    p.innerHTML = h + '</div>';
    bind();
  }
  var qTimer = null;
  function bind() {
    var p = panel();
    var q = p.querySelector('#ob-q');
    q.oninput = function () {
      S.q = q.value.trim(); clearTimeout(qTimer);
      qTimer = setTimeout(async function () {
        if (S.q.length >= 2) S.found = await search(S.q);
        render(); var n = panel().querySelector('#ob-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length);
      }, 250);
    };
    p.querySelectorAll('[data-ath]').forEach(function (b) {
      b.onclick = async function () {
        var all = (S.mine || []).concat(S.found);
        S.sel = all.find(function (x) { return x.id === b.dataset.ath; });
        S.loading = true; render();
        S.goals = await loadGoals(S.sel.id); S.loading = false; render();
      };
    });
    p.querySelectorAll('[data-hz]').forEach(function (t) { t.onblur = function () { save(t.dataset.hz); }; });
    p.querySelectorAll('[data-due]').forEach(function (d) { d.onchange = function () { save(d.dataset.due); }; });
  }
  async function save(k) {
    if (!S.sel) return;
    var p = panel(), t = p.querySelector('[data-hz="' + k + '"]'), d = p.querySelector('[data-due="' + k + '"]');
    var text = t.value.trim(), due = d.value || null, old = S.goals[k] || {};
    if ((old.text || '') === text && (old.due || null) === due) return;
    var row = { athlete_id: S.sel.id, horizon: k, text: text, due: due, updated_at: new Date().toISOString(), updated_by: uid() };
    var r = await client().from('athlete_goals').upsert(row);
    if (r.error) { toast('❌ ' + r.error.message); return; }
    S.goals[k] = row;
    var m = document.getElementById('ob-meta-' + k); if (m) m.textContent = 'Enregistré ✓';
  }

  async function open() {
    css();
    if (S.mine === null) { render(); S.mine = await loadMine(); }
    render();
  }

  function ensureTab() {
    var page = document.getElementById('page-admin'), bar = page && page.querySelector('.admin-tabs');
    if (!bar) return;
    var b = document.getElementById(BTN_ID);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.className = 'admin-tab-btn'; b.id = BTN_ID; b.textContent = 'Objectifs';
      b.addEventListener('click', function () {
        document.querySelectorAll('.admin-tab-btn').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('#page-admin .admin-panel').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active'); panel().classList.add('active');
        open();
      });
      bar.appendChild(b);
    }
    var show = isAdm();
    if ((b.style.display === 'none') === show) b.style.display = show ? '' : 'none';
    if (!panel()) { var p = document.createElement('div'); p.className = 'admin-panel'; p.id = PANEL_ID; page.appendChild(p); }
  }
  function init() { ensureTab(); setInterval(ensureTab, 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
