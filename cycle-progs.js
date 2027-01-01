/* ============================================================
 * CYCLES PAR PROGRAMMATION — onglet admin « 📅 Cycle »
 * ------------------------------------------------------------
 * Un onglet par programmation (Training, HYROX…). Dans chaque
 * onglet, les cycles sont rangés à la suite (frise chronologique)
 * et on passe de l'un à l'autre avec ‹ ›. « + Cycle suivant »
 * crée le cycle qui démarre juste après le dernier.
 *
 * Lien en base : cycle_plans.programme_id (nullable).
 * Fichier autonome : se greffe sur loadAllCycles / loadCycle /
 * newCycle / renderCycleSelector / renderSeasonOverview et sur les
 * sauvegardes, sans les réécrire.
 * ============================================================ */
(function () {
  if (window.__patchBound_cycleProgs) return;
  window.__patchBound_cycleProgs = true;

  var LS_KEY = 'udt_cycle_prog_tab';
  var _progs = [];            // programmes du studio
  var _progOf = {};           // cycleId -> programme_id
  var _tab = 'all';           // 'all' | 'none' | programme_id
  var _savingProg = false;
  var _colorOf = {};          // cycleId -> couleur choisie (null = auto)
  var _seaYear = new Date().getFullYear();
  var PALETTE = ['#e8ff47', '#2dd4bf', '#ff7a45', '#c084fc', '#47c8ff', '#f87171', '#4ade80', '#fbbf24', '#f472b6', '#a3a3a3'];
  var MONTHS = ['JAN', 'FÉV', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'];
  var _opened = false;
  try { _tab = localStorage.getItem(LS_KEY) || 'all'; } catch (e) {}

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function sid() { try { return typeof getStudioId === 'function' ? getStudioId() : null; } catch (e) { return null; } }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function cycles() { try { return allCycles || []; } catch (e) { return []; } }
  function cur() { try { return cycleData; } catch (e) { return null; } }

  function startOf(c) { return c.start_date ? new Date(c.start_date + 'T12:00:00') : null; }
  function endOf(c) {
    var s = startOf(c); if (!s) return null;
    var e = new Date(s); e.setDate(s.getDate() + (parseInt(c.weeks) || 8) * 7 - 1); return e;
  }
  function fmt(d) { return d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') : '?'; }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function inTab(c) {
    var p = _progOf[c.id] || null;
    if (_tab === 'all') return true;
    if (_tab === 'none') return !p;
    return p === _tab;
  }
  // cycles de l'onglet, du plus ancien au plus récent (sans date en dernier)
  function tabCycles() {
    return cycles().filter(inTab).slice().sort(function (a, b) {
      if (!a.start_date && !b.start_date) return (a.name || '').localeCompare(b.name || '');
      if (!a.start_date) return 1; if (!b.start_date) return -1;
      return a.start_date.localeCompare(b.start_date);
    });
  }
  function isTraining(p) { return /^training$/i.test((p.name || '').trim()); }
  function sortedProgs(cnt) {
    if (!cnt) { cnt = {}; cycles().forEach(function (c) { var p = _progOf[c.id]; if (p) cnt[p] = (cnt[p] || 0) + 1; }); }
    return _progs.slice().sort(function (a, b) {
      return (isTraining(b) - isTraining(a)) || (cnt[b.id] || 0) - (cnt[a.id] || 0) || a.name.localeCompare(b.name);
    });
  }
  function defaultTab() { var l = sortedProgs(); return l.length ? l[0].id : 'none'; }
  // couleur d'un cycle : choisie, sinon automatique selon son rang dans sa programmation
  function colorOf(c) {
    if (!c) return PALETTE[0];
    if (_colorOf[c.id]) return _colorOf[c.id];
    var p = _progOf[c.id] || null;
    var same = cycles().filter(function (x) { return (_progOf[x.id] || null) === p; })
      .sort(function (a, b) { return (a.start_date || '9').localeCompare(b.start_date || '9') || (a.name || '').localeCompare(b.name || ''); });
    var i = same.findIndex(function (x) { return x.id === c.id; });
    return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
  }
  function progName(id) { var p = _progs.find(function (x) { return x.id === id; }); return p ? p.name : ''; }

  // ---------- données ----------
  async function loadProgs() {
    var q = sb.from('programmes').select('id,name,color,is_active').eq('is_active', true).order('name');
    q = sid() ? q.eq('studio_id', sid()) : q.is('studio_id', null);
    var r = await q;
    _progs = r.data || [];
  }
  async function loadLinks() {
    var ids = cycles().map(function (c) { return c.id; }).filter(Boolean);
    _progOf = {};
    if (!ids.length) return;
    var r = await sb.from('cycle_plans').select('id,programme_id,color').in('id', ids);
    _colorOf = {};
    (r.data || []).forEach(function (x) { _progOf[x.id] = x.programme_id || null; _colorOf[x.id] = x.color || null; });
    cycles().forEach(function (c) { c.programme_id = _progOf[c.id] || null; });
  }

  // enregistre le programme du cycle ouvert s'il a changé
  async function persistProg() {
    var cd = cur();
    if (!cd || !cd.id || _savingProg) return;
    var want = cd.programmeId || null;
    var wantCol = cd.color || _colorOf[cd.id] || null;
    if ((_progOf[cd.id] || null) === want && (_colorOf[cd.id] || null) === wantCol) return;
    _savingProg = true;
    try {
      var r = await sb.from('cycle_plans').update({ programme_id: want, color: wantCol }).eq('id', cd.id);
      if (r.error) { console.warn('cycle programme_id', r.error.message); return; }
      _progOf[cd.id] = want; _colorOf[cd.id] = wantCol;
      var c = cycles().find(function (x) { return x.id === cd.id; });
      if (c) c.programme_id = want;
      render();
    } finally { _savingProg = false; }
  }

  // ---------- rendu ----------
  function injectCss() {
    if ($('cp-styles')) return;
    var st = document.createElement('style'); st.id = 'cp-styles';
    st.textContent = [
      '.cp-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:10px;scrollbar-width:none}',
      '.cp-tabs::-webkit-scrollbar{display:none}',
      '.cp-tab{flex-shrink:0;background:transparent;border:1.5px solid var(--border2);color:var(--muted);font-family:"Bebas Neue",sans-serif;font-size:15px;letter-spacing:1.5px;padding:7px 14px;border-radius:9px;cursor:pointer;display:flex;align-items:center;gap:7px}',
      '.cp-tab .n{font-family:"DM Sans",sans-serif;font-size:10px;font-weight:700;letter-spacing:0;background:var(--card2);border-radius:6px;padding:1px 6px;color:var(--muted)}',
      '.cp-tab.active{background:var(--accent);color:#000;border-color:var(--accent)}',
      '.cp-tab.active .n{background:rgba(0,0,0,.18);color:#000}',
      '.cp-box{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px}',
      '.cp-nav{display:flex;align-items:center;gap:8px}',
      '.cp-arrow{flex:0 0 auto;width:38px;height:38px;border-radius:10px;background:var(--card2);border:1px solid var(--border2);color:var(--text);font-size:18px;cursor:pointer}',
      '.cp-arrow:disabled{opacity:.3;cursor:default}',
      '.cp-cur{flex:1;min-width:0;text-align:center}',
      '.cp-cur .t{font-family:"Bebas Neue",sans-serif;font-size:20px;letter-spacing:1.5px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cp-cur .m{font-size:11px;color:var(--muted);margin-top:2px}',
      '.cp-cur .k{color:var(--accent);font-weight:700}',
      '.cp-strip{display:flex;gap:6px;overflow-x:auto;margin-top:6px;padding:8px 0 4px;scroll-snap-type:x proximity;scrollbar-width:none}',
      '.cp-strip::-webkit-scrollbar{display:none}',
      '.cp-chip{flex:0 0 auto;scroll-snap-align:center;min-width:112px;max-width:150px;text-align:left;background:var(--card2);border:1.5px solid var(--border2);border-radius:10px;padding:8px 10px;color:var(--text);font-family:inherit;cursor:pointer;position:relative}',
      '.cp-chip .t{font-family:"Bebas Neue",sans-serif;font-size:14px;letter-spacing:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cp-chip .m{font-size:10px;color:var(--muted);margin-top:2px;white-space:nowrap}',
      '.cp-chip .bar{display:flex;gap:2px;margin-top:6px}',
      '.cp-chip .bar i{flex:1;height:4px;border-radius:2px;background:var(--border2)}',
      '.cp-chip .bar i.on{background:var(--accent)}',
      '.cp-chip.sel{border-color:var(--accent);background:var(--card)}',
      '.cp-chip.now:after{content:"EN COURS";position:absolute;top:-7px;right:8px;font-size:8px;font-weight:800;letter-spacing:.8px;background:var(--accent);color:#000;border-radius:4px;padding:1px 5px}',
      '.cp-chip.add{min-width:96px;border-style:dashed;color:var(--muted);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}',
      '.cp-empty{font-size:12px;color:var(--muted);text-align:center;padding:6px 0}',
      '.cp-assign{display:flex;align-items:center;gap:8px;margin-bottom:12px}',
      '.cp-assign label{font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:1px;flex:0 0 auto}',
      '.cp-assign select{flex:1;min-width:0}',
      '.cp-colors{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:-4px 0 12px}',
      '.cp-colors label{font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-right:4px}',
      '.cp-sw{width:24px;height:24px;border-radius:7px;border:2px solid transparent;cursor:pointer;padding:0}',
      '.cp-sw.on{border-color:var(--text);box-shadow:0 0 0 2px var(--dark) inset}',
      '.cp-chip{border-left-width:4px}',
      '.cp-sea-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}',
      '.cp-sea-ti{flex:1;min-width:0}',
      '.cp-sea-ti .t{font-family:"Bebas Neue",sans-serif;font-size:19px;letter-spacing:1.5px;line-height:1}',
      '.cp-sea-ti .m{font-size:11px;color:var(--muted);margin-top:3px}',
      '.cp-sea-scroll{overflow-x:auto;margin:0 -12px;padding:0 12px 6px;scrollbar-width:thin}',
      '.cp-sea{display:grid;gap:0;position:relative;min-width:max-content}',
      '.cp-sea .mo{font-family:"Bebas Neue",sans-serif;font-size:13px;letter-spacing:1.2px;color:var(--text2,var(--text));padding:4px 6px;border-left:1px solid var(--border2);background:var(--card2);white-space:nowrap;overflow:hidden}',
      '.cp-sea .mo.now{color:#000;background:var(--accent)}',
      '.cp-sea .wk{font-size:9px;color:var(--muted);text-align:center;padding:4px 0 6px;border-left:1px solid var(--border)}',
      '.cp-sea .wk.m1{border-left-color:var(--border2)}',
      '.cp-sea .wk.now{color:var(--accent);font-weight:800}',
      '.cp-sea .col{border-left:1px solid var(--border);pointer-events:none;position:relative;z-index:0}',
      '.cp-sea .col.m1{border-left-color:var(--border2)}',
      '.cp-sea .col.now{background:rgba(255,255,255,.06);border-left:2px solid var(--accent)}',
      '.cp-sea .bar{margin:3px 1px;border-radius:7px;padding:0 7px;cursor:pointer;overflow:hidden;height:28px;display:flex;align-items:center;position:relative;z-index:2}',
      '.cp-sea .bar .n{font-family:"Bebas Neue",sans-serif;font-size:13px;letter-spacing:1px;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#000}',
      '.cp-sea .slot{margin:3px 1px;border-radius:7px;height:28px;border:1.5px dashed var(--border2);color:var(--muted);display:flex;align-items:center;justify-content:center;font-size:16px;cursor:pointer;position:relative;z-index:2}',
      '.cp-sea .slot:hover{border-color:var(--accent);color:var(--accent)}',
      '.cp-sea .mo{background:transparent!important;padding:2px 6px 4px}',
      '.cp-sea .mo.now{color:var(--accent)!important}',
      '.cp-sea .col.now{background:transparent!important;border-left:2px solid var(--text)!important;z-index:1}',
      '#cp-sea-host{margin-top:12px}',
      '.cp-plus{color:var(--accent)!important;font-weight:700}',
      '.cp-cur .t{font-size:19px!important}',
      '.cp-set{background:var(--card);border:1px solid var(--border);border-radius:12px;margin-bottom:12px}',
      '.cp-set summary{list-style:none;cursor:pointer;padding:10px 12px;font-size:12px;font-weight:700;color:var(--text2,var(--text));display:flex;align-items:center;gap:8px}',
      '.cp-set summary::-webkit-details-marker{display:none}',
      '.cp-set summary:after{content:"›";margin-left:auto;color:var(--muted);font-size:16px;transition:transform .15s}',
      '.cp-set[open] summary:after{transform:rotate(90deg)}',
      '.cp-set-sum{font-weight:500;color:var(--muted);display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
      '.cp-set-sum i{width:10px;height:10px;border-radius:3px;display:inline-block;flex:0 0 auto}',
      '.cp-set-body{padding:2px 12px 12px}',
      '.cp-del{width:100%;padding:9px 12px;background:rgba(255,68,68,.08);border:1px solid rgba(255,68,68,.3);color:var(--red,#ff4747);border-radius:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}',
      '.cp-sea .bar .w{display:grid;font-size:8.5px;font-weight:800;color:rgba(0,0,0,.55);text-align:center;margin:3px -7px 0}',
      '.cp-sea .bar.sel{outline:2px solid var(--text);outline-offset:1px}',
      '.cp-sea .gap{grid-column:1/-1;height:4px}',
      '.cp-sea-leg{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px}',
      '.cp-sea-leg button{display:flex;align-items:center;gap:6px;background:none;border:0;padding:0;color:var(--text);font-family:inherit;font-size:11px;cursor:pointer}',
      '.cp-sea-leg i{width:10px;height:10px;border-radius:3px;display:inline-block}',
      '.cp-sea-leg span{color:var(--muted)}',
      '.cp-panel{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}',
      '.cp-modes{display:flex!important;gap:6px;margin:0!important}',
      '.cp-band{background:var(--card);border:1px solid var(--border);border-left:4px solid var(--accent);border-radius:0 14px 14px 0;padding:10px 12px}',
      '.cp-band-t{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}',
      '.cp-band-t .n{font-family:"Bebas Neue",sans-serif;font-size:24px;letter-spacing:1.5px}',
      '.cp-band-t .m{font-size:12px;color:var(--muted)}',
      '.cp-band-t .k{margin-left:auto;font-size:11px;font-weight:700;border:1px solid;border-radius:7px;padding:2px 7px}',
      '.cp-wks{display:flex;align-items:center;gap:6px;margin-top:8px}',
      '.cp-wl{flex:1;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}',
      '.cp-wk{flex:1 0 46px;height:34px;border-radius:9px;border:1px solid var(--border2);background:var(--card2);color:var(--muted);font:700 12px "DM Sans",sans-serif;cursor:pointer}',
      '.cp-wk.now{border-color:var(--text);color:var(--text)}',
      '.cp-wk.on{color:#111}',
      '.cp-wa{width:34px;height:34px;border-radius:9px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font-size:16px;cursor:pointer;flex:none}',
      '.cp-band-s{font-size:14px;color:var(--text);margin-top:8px}',
      '.cp-band-s b{font-family:"Bebas Neue",sans-serif;font-weight:400;font-size:19px;letter-spacing:1.2px;color:#2dd4bf;margin-right:6px}',
      '.cp-band-s .d{color:#2dd4bf;font-weight:700}',
      '.cp-wk.all{flex:1 0 70px}',
      '.cp-card{background:var(--card);border:1px solid var(--border);border-radius:12px}',
      '.cp-card>summary{list-style:none;cursor:pointer;padding:11px 12px;display:flex;align-items:center;gap:8px}',
      '.cp-card>summary::-webkit-details-marker{display:none}',
      '.cp-card>summary:after{content:"›";margin-left:auto;color:var(--muted);font-size:16px;transition:transform .15s}',
      '.cp-card[open]>summary:after{transform:rotate(90deg)}',
      '.cp-card .h{font-family:"Bebas Neue",sans-serif;font-size:17px;letter-spacing:1.2px;color:var(--text)}',
      '.cp-card .x{font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cp-card>.b{padding:0 12px 12px;display:flex;flex-direction:column;gap:8px}',
      '.cp-goal{display:flex;gap:6px;align-items:center}',
      '.cp-goal select{background:var(--card2);border:1px solid var(--border2);color:var(--accent);border-radius:8px;height:36px;padding:0 6px;font:700 13px "DM Sans",sans-serif}',
      '.cp-goal input{flex:1;min-width:0;background:var(--card2);border:1px solid var(--border2);color:var(--text);border-radius:8px;height:36px;padding:0 10px;font:14px "DM Sans",sans-serif}',
      '.cp-goal button{width:36px;height:36px;border-radius:8px;border:1px solid var(--border2);background:transparent;color:var(--muted);cursor:pointer}',
      '.cp-lbl{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:var(--muted)}',
      '.cp-card textarea{width:100%;box-sizing:border-box;min-height:60px;resize:vertical;background:var(--card2);border:1px solid var(--border2);color:var(--text);border-radius:10px;padding:10px;font:14px/1.5 "DM Sans",sans-serif}',
      '.cp-st{font-size:11px;color:var(--muted)}',
      '.cp-hint{font-size:12px;color:var(--muted);margin:0}',
      '.cp-evr{display:flex;align-items:center;gap:8px;flex-wrap:wrap;text-align:left;background:var(--card2);border:1px solid var(--border2);border-radius:10px;padding:8px 10px;color:var(--text);cursor:pointer;font:13px "DM Sans",sans-serif}',
      '.cp-evr i{width:8px;height:8px;background:var(--accent);transform:rotate(45deg);flex:none}',
      '.cp-evr .d{color:var(--muted);font-size:12px}',
      '.cp-evr .t{font-family:"Bebas Neue",sans-serif;font-size:16px;letter-spacing:1px}',
      '.cp-evr .y,.cp-evr .o{font-size:11.5px;color:var(--muted)}',
      '.cp-card .cp-fb{align-self:flex-start}',
      '.cp-fr-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px}',
      '.cp-fr-bar .rg{font-family:"Bebas Neue",sans-serif;font-size:17px;letter-spacing:1.2px;flex:1;min-width:150px}',
      '.cp-fb{min-width:36px;height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--border2);background:var(--card2);color:var(--muted);font:700 12px "DM Sans",sans-serif;cursor:pointer}',
      '.cp-fb.strong{color:var(--text)}',
      '.cp-zg{display:inline-flex;gap:2px;padding:2px;border-radius:12px;border:1px solid var(--border2);background:var(--card2)}',
      '.cp-z{height:32px;padding:0 10px;border-radius:10px;border:0;background:transparent;color:var(--muted);font:700 12px "DM Sans",sans-serif;cursor:pointer}',
      '.cp-z.on{background:var(--accent);color:var(--on-accent,#000)}',
      '.cp-sea .mo .yr{color:var(--text)}',
      '.cp-sea .mo.jan,.cp-sea .col.jan{border-left-color:var(--muted)}',
      '.cp-sea .ev{position:relative;z-index:3;justify-self:start;display:flex;align-items:center;gap:5px;height:20px;margin-top:3px;padding:0 5px;border:1px solid var(--text);border-radius:5px;background:var(--card);color:var(--text);font:13px "Bebas Neue",sans-serif;letter-spacing:1px;white-space:nowrap;cursor:pointer}',
      '.cp-sea .ev i{width:7px;height:7px;background:var(--accent);transform:rotate(45deg);flex:none}',
      '.cp-sea .ev .d{color:var(--muted);font-size:11px}'
    ].join('');
    document.head.appendChild(st);
  }

  function ensureDom() {
    var panel = $('admin-cycle'); if (!panel) return false;
    var years = $('cycle-year-tabs');
    if (!$('cp-tabs')) {
      var tabs = document.createElement('div'); tabs.className = 'cp-tabs'; tabs.id = 'cp-tabs';
      var box = document.createElement('div'); box.className = 'cp-box'; box.id = 'cp-box';
      if (years) { years.insertAdjacentElement('beforebegin', tabs); tabs.insertAdjacentElement('afterend', box); }
      else { panel.insertBefore(box, panel.firstChild); panel.insertBefore(tabs, box); }
    }
    var oldBox = $('cp-season'); if (oldBox) oldBox.remove();
    // l'ancienne vue « année / saison » est remplacée par la vue saison par programmation
    if (years) years.style.display = 'none';
    var oldSea = $('cycle-season-overview'); if (oldSea) oldSea.style.setProperty('display', 'none', 'important');
    try { if (typeof cycleYearFilter !== 'undefined' && cycleYearFilter !== 'all') cycleYearFilter = 'all'; } catch (e) {}
    if (!$('cp-assign')) {
      var sel = $('cycle-selector');
      var row = sel && sel.parentElement;
      if (row) {
        var set = document.createElement('details'); set.className = 'cp-set'; set.id = 'cp-set';
        set.innerHTML = '<summary>⚙ Réglages du cycle<span class="cp-set-sum" id="cp-set-sum"></span></summary><div class="cp-set-body"></div>';
        row.insertAdjacentElement('afterend', set);
        try { if (localStorage.getItem('udt_cycle_set_open') === '1') set.open = true; } catch (e) {}
        set.addEventListener('toggle', function () { try { localStorage.setItem('udt_cycle_set_open', set.open ? '1' : '0'); } catch (e) {} });
        var body = set.querySelector('.cp-set-body');
        // la sélection se fait sur la frise : le menu déroulant est masqué (gardé pour la suppression)
        row.style.display = 'none';
        var del = document.createElement('button');
        del.type = 'button'; del.className = 'cp-del'; del.textContent = 'Supprimer ce cycle';
        del.addEventListener('click', function () {
          var cd = cur();
          if (!cd || !cd.id) { toast('⚠️ Aucun cycle enregistré à supprimer'); return; }
          if (!window.confirm('Supprimer le cycle « ' + (cd.name || 'sans nom') + ' » ?')) return;
          var sel2 = $('cycle-selector'); if (sel2) { if (![].some.call(sel2.options, function (o) { return o.value === cd.id; })) { var o = document.createElement('option'); o.value = cd.id; sel2.appendChild(o); } sel2.value = cd.id; }
          if (typeof window.deleteCycle === 'function') window.deleteCycle();
        });
        setTimeout(function () { body.appendChild(del); }, 0);
        var a = document.createElement('div'); a.className = 'cp-assign'; a.id = 'cp-assign';
        a.innerHTML = '<label>Programmation</label><select class="form-select" id="cp-assign-sel"></select>';
        body.appendChild(a);
        var cl = document.createElement('div'); cl.className = 'cp-colors'; cl.id = 'cp-colors';
        body.appendChild(cl);
        $('cp-assign-sel').addEventListener('change', function () {
          var cd = cur(); if (!cd) return;
          cd.programmeId = this.value || null;
          if (cd.id) persistProg().then(function () { toast('✅ Cycle rangé dans ' + (progName(cd.programmeId) || 'Sans programmation')); });
        });
      }
    }
    return true;
  }

  function renderTabs() {
    var el = $('cp-tabs'); if (!el) return;
    var cnt = {}; var none = 0;
    cycles().forEach(function (c) { var p = _progOf[c.id]; if (p) cnt[p] = (cnt[p] || 0) + 1; else none++; });
    var list = sortedProgs(cnt);
    if (_tab === 'all' || (_tab !== 'none' && !list.some(function (p) { return p.id === _tab; })) || (_tab === 'none' && !none))
      _tab = defaultTab();
    var h = list.map(function (p) {
      return '<button class="cp-tab' + (_tab === p.id ? ' active' : '') + '" data-t="' + p.id + '">' + esc(p.name) +
        (cnt[p.id] ? '<span class="n">' + cnt[p.id] + '</span>' : '') + '</button>';
    }).join('');
    if (none) h += '<button class="cp-tab' + (_tab === 'none' ? ' active' : '') + '" data-t="none">Sans prog.<span class="n">' + none + '</span></button>';
    el.innerHTML = h;
    el.querySelectorAll('[data-t]').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.t, true); });
    });
    var act = el.querySelector('.active');
    if (act) try { act.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {}
  }

  function renderBox() {
    var box = $('cp-box'); if (!box) return;
    if (_tab === 'all') { box.style.display = 'none'; return; }
    box.style.display = '';
    var list = tabCycles();
    var cd = cur();
    var idx = cd && cd.id ? list.findIndex(function (c) { return c.id === cd.id; }) : -1;
    var today = iso(new Date());
    var canAdd = _tab !== 'none';

    if (!list.length) {
      box.innerHTML = '<div class="cp-empty">Aucun cycle dans ' + esc(progName(_tab) || 'cet onglet') + ' pour l\'instant.</div>' +
        (canAdd ? '<div style="text-align:center;margin-top:8px"><button class="cp-chip add" id="cp-add" style="margin:0 auto">+ Premier cycle</button></div>' : '');
      var a0 = $('cp-add'); if (a0) a0.addEventListener('click', addNext);
      return;
    }

    var sel = idx >= 0 ? list[idx] : null;
    var curHtml;
    if (sel) {
      var s = startOf(sel), e = endOf(sel);
      var wkNow = '';
      if (s && e && today >= iso(s) && today <= iso(e)) {
        var n = Math.floor((new Date(today + 'T12:00:00') - s) / 604800000) + 1;
        wkNow = ' · <span class="k">semaine ' + n + '/' + (sel.weeks || '?') + '</span>';
      }
      curHtml = '<div class="t" style="color:' + colorOf(sel) + '">' + esc(sel.name || 'Cycle sans nom') + '</div>' +
        '<div class="m">' + (s ? fmt(s) + ' → ' + fmt(e) : 'sans date') + (wkNow || ' · ' + (sel.weeks || '?') + ' sem.') + '</div>';
    } else if (cd && !cd.id && cd.programmeId === _tab) {
      var ns = ($('cycle-start-date') || {}).value, nw = parseInt(($('cycle-weeks') || {}).value) || cd.weeks || 4;
      var nsd = ns ? new Date(ns + 'T12:00:00') : null, ned = nsd ? new Date(nsd) : null;
      if (ned) ned.setDate(ned.getDate() + nw * 7 - 1);
      curHtml = '<div class="t">' + esc(($('cycle-name') || {}).value || 'Nouveau cycle') + '</div>' +
        '<div class="m"><span class="k">Nouveau</span> · ' + (nsd ? fmt(nsd) + ' → ' + fmt(ned) : 'sans date') + ' · ' + nw + ' sem.</div>';
    } else {
      curHtml = '<div class="t" style="color:var(--muted)">' + esc(progName(_tab) || 'Sans programmation') + '</div>' +
        '<div class="m">' + list.length + ' cycle' + (list.length > 1 ? 's' : '') + ' · choisis-en un</div>';
    }

    var _unusedChips = false && list.map(function (c, i) {
      var s = startOf(c), e = endOf(c);
      var isNow = s && e && today >= iso(s) && today <= iso(e);
      var w = parseInt(c.weeks) || 0, done = 0;
      if (s && w) done = Math.max(0, Math.min(w, Math.floor((new Date(today + 'T12:00:00') - s) / 604800000) + (isNow ? 1 : 0)));
      var bars = ''; for (var k = 0; k < Math.min(w, 16); k++) bars += '<i' + (k < done ? ' class="on"' : '') + '></i>';
      var col = colorOf(c);
      bars = bars.replace(/class="on"/g, 'class="on" style="background:' + col + '"');
      return '<button class="cp-chip' + (i === idx ? ' sel' : '') + (isNow ? ' now' : '') + '" data-id="' + c.id + '" style="border-left-color:' + col + '">' +
        '<div class="t">' + esc(c.name || 'Cycle sans nom') + '</div>' +
        '<div class="m">' + (s ? fmt(s) + ' → ' + fmt(e) : 'sans date') + ' · ' + (c.weeks || '?') + ' sem.</div>' +
        (w ? '<div class="bar">' + bars + '</div>' : '') + '</button>';
    }).join('') + (canAdd ? '<button class="cp-chip add" id="cp-add">+ Cycle suivant</button>' : '');

    var prevI = idx < 0 ? -1 : idx - 1, nextI = idx < 0 ? -1 : idx + 1;
    if (idx < 0) {
      // aucun cycle ouvert : ‹ › partent du cycle en cours (ou du dernier)
      var nowI = list.findIndex(function (c) { var s = startOf(c), e = endOf(c); return s && e && today >= iso(s) && today <= iso(e); });
      prevI = nextI = nowI >= 0 ? nowI : list.length - 1;
    }
    box.innerHTML = '<div id="cp-sea-host"></div>';
  }

  function renderAssign() {
    var s = $('cp-assign-sel'); if (!s) return;
    var cd = cur();
    var v = cd && cd.programmeId || '';
    s.innerHTML = '<option value="">— Sans programmation —</option>' +
      _progs.map(function (p) { return '<option value="' + p.id + '"' + (p.id === v ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('');
  }

  function renderColors() {
    var el = $('cp-colors'); if (!el) return;
    var cd = cur();
    var c = cd && cd.id ? cycles().find(function (x) { return x.id === cd.id; }) : null;
    var now = (cd && cd.color) || (c ? colorOf(c) : null);
    var sum = $('cp-set-sum');
    if (sum) sum.innerHTML = '· ' + esc(progName(cd && cd.programmeId) || 'Sans programmation') + (now ? ' <i style="background:' + now + '"></i>' : '');
    el.innerHTML = '<label>Couleur</label>' + PALETTE.map(function (p) {
      return '<button class="cp-sw' + (p === now ? ' on' : '') + '" data-c="' + p + '" style="background:' + p + '" aria-label="Couleur ' + p + '"></button>';
    }).join('');
    el.querySelectorAll('[data-c]').forEach(function (b) {
      b.addEventListener('click', function () {
        var cd2 = cur(); if (!cd2) return;
        cd2.color = b.dataset.c;
        if (cd2.id) { _colorOf[cd2.id] = null; persistProg(); }
        else render();
      });
    });
  }

  // lundi de la semaine d'une date
  function monday(d) { var m = new Date(d); m.setHours(12, 0, 0, 0); var w = m.getDay(); m.setDate(m.getDate() - (w === 0 ? 6 : w - 1)); return m; }

  // ---------- frise glissante (mois ‹ ›, zoom 3 mois / 6 mois / 1 an) + événements ----------
  var _seaOff = 0, _seaRef = null;
  var _seaZoom = (function () { try { return +localStorage.getItem('udt_cp_zoom') || 6; } catch (e) { return 6; } })();
  var _events = [], _evProg = null;
  async function loadEvents(force) {
    if (_tab === 'all' || _tab === 'none') { _events = []; _evProg = _tab; return; }
    if (!force && _evProg === _tab) return;
    var r = await sb.from('programme_events').select('id,programme_id,date,name,type,note').eq('programme_id', _tab).order('date');
    _events = r.error ? [] : (r.data || []); _evProg = _tab;
  }
  var MOL = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function renderSeason() {
    var box = $('cp-sea-host'); if (!box) return;
    if (_evProg !== _tab) { loadEvents().then(renderSeason); }
    var Z = _seaZoom, before = Z === 12 ? 3 : 1;
    var ref = _seaRef || new Date();
    var ws = new Date(ref.getFullYear(), ref.getMonth() - before + _seaOff, 1, 12);
    var we = new Date(ws.getFullYear(), ws.getMonth() + Z, 1, 12);
    var CW = Z === 3 ? 64 : Z === 6 ? 38 : 24;
    var weeks = [];
    var d = monday(ws);
    while (d < we) { weeks.push(new Date(d)); d.setDate(d.getDate() + 7); }
    // la 1re semaine appartient au mois précédent (jeudi avant le 1er) : on l'enlève
    if (weeks.length > 1) { var t0 = new Date(weeks[0]); t0.setDate(t0.getDate() + 3); if (t0.getMonth() !== ws.getMonth()) weeks.shift(); }
    var W = weeks.length;
    var wIso = weeks.map(iso);
    var thisMon = iso(monday(new Date()));
    var nowIdx = wIso.indexOf(thisMon);
    var mOf = weeks.map(function (w) { var t = new Date(w); t.setDate(t.getDate() + 3); return t.getFullYear() * 12 + t.getMonth(); });

    var list = tabCycles().filter(function (c) {
      var s = startOf(c), e = endOf(c); if (!s || !e) return false;
      return e >= weeks[0] && s < we;
    });
    var lanes = [];
    var placed = list.map(function (c) {
      var sI = Math.round((monday(startOf(c)) - weeks[0]) / 604800000);
      var n = parseInt(c.weeks) || 1;
      var a = Math.max(0, sI), b = Math.min(W - 1, sI + n - 1);
      var lane = lanes.findIndex(function (end) { return end < a; });
      if (lane < 0) { lane = lanes.length; lanes.push(b); } else lanes[lane] = b;
      return { c: c, a: a, b: b, n: n, lane: lane };
    }).filter(function (x) { return x.b >= x.a; });
    var L = Math.max(1, lanes.length);

    // événements de la fenêtre, sur 2 rangs s'ils sont trop proches
    var evs = (_events || []).filter(function (k) { var x = new Date(k.date + 'T12:00:00'); return x >= weeks[0] && x < we; })
      .map(function (k) { return { k: k, w: Math.floor((new Date(k.date + 'T12:00:00') - weeks[0]) / 604800000) }; });
    var lastW = -99, lastR = 1, gapW = Z === 3 ? 2 : Z === 6 ? 3 : 5;
    evs.forEach(function (e) { e.r = (lastR === 0 && e.w - lastW < gapW) ? 1 : 0; lastW = e.w; lastR = e.r; });
    var ER = evs.length ? (evs.some(function (e) { return e.r; }) ? 2 : 1) : 0;

    var cd = cur();
    var addSlot = null;
    if (_tab !== 'none') {
      var dated = tabCycles().filter(function (c) { return c.start_date; });
      var lastC = dated[dated.length - 1];
      var nxt = lastC ? endOf(lastC) : new Date();
      if (lastC) nxt.setDate(nxt.getDate() + 1);
      var aI = Math.round((monday(nxt) - weeks[0]) / 604800000);
      if (aI >= 0 && aI < W) {
        var lane0 = lanes.findIndex(function (end) { return end < aI; });
        if (lane0 < 0) lane0 = 0;
        addSlot = { a: aI, b: Math.min(W - 1, aI + 3), lane: lane0 };
      }
    }
    var h = '<div class="cp-sea" style="grid-template-columns:repeat(' + W + ',' + CW + 'px);grid-template-rows:auto repeat(' + L + ',auto)' + (ER ? ' repeat(' + ER + ',24px)' : '') + '">';
    var i = 0, nowM = new Date().getFullYear() * 12 + new Date().getMonth();
    while (i < W) {
      var m = mOf[i], j = i; while (j + 1 < W && mOf[j + 1] === m) j++;
      var mm = m % 12, yy = Math.floor(m / 12);
      var yl = (mm === 0 || i === 0) ? ' <span class="yr">' + String(yy).slice(2) + '</span>' : '';
      h += '<div class="mo' + (m === nowM ? ' now' : '') + (mm === 0 ? ' jan' : '') + '" style="grid-column:' + (i + 1) + '/span ' + (j - i + 1) + ';grid-row:1">' + MONTHS[mm] + yl + '</div>';
      i = j + 1;
    }
    weeks.forEach(function (w, k) {
      var m1 = k === 0 || mOf[k] !== mOf[k - 1];
      h += '<div class="col' + (m1 ? ' m1' : '') + (m1 && mOf[k] % 12 === 0 ? ' jan' : '') + (k === nowIdx ? ' now' : '') + '" title="Semaine du ' + fmt(w) + '" style="grid-column:' + (k + 1) + ';grid-row:2/span ' + (L + ER) + '"></div>';
    });
    placed.forEach(function (p) {
      var col = colorOf(p.c);
      h += '<div class="bar' + (cd && cd.id === p.c.id ? ' sel' : '') + '" data-id="' + p.c.id + '" title="' + esc(p.c.name) + ' · ' + fmt(startOf(p.c)) + ' → ' + fmt(endOf(p.c)) + ' · ' + p.n + ' sem." ' +
        'style="grid-column:' + (p.a + 1) + '/span ' + (p.b - p.a + 1) + ';grid-row:' + (p.lane + 2) + ';background:' + col + '">' +
        '<div class="n">' + esc(p.c.name || 'Cycle') + '</div></div>';
    });
    if (addSlot) h += '<div class="slot" id="cp-slot" title="Créer le cycle suivant" style="grid-column:' + (addSlot.a + 1) + '/span ' + (addSlot.b - addSlot.a + 1) + ';grid-row:' + (addSlot.lane + 2) + '">+</div>';
    evs.forEach(function (e) {
      var k = e.k, dt = new Date(k.date + 'T12:00:00');
      h += '<button type="button" class="ev" data-ev="' + k.id + '" title="' + esc((k.type ? k.type + ' · ' : '') + k.name + ' · ' + fmt(dt) + (k.note ? ' · ' + k.note : '')) + '" style="grid-column:' + (e.w + 1) + ';grid-row:' + (L + 2 + e.r) + '">' +
        '<i></i><span class="d">' + fmt(dt) + '</span>' + esc(k.name) + '</button>';
    });
    if (!placed.length && !addSlot && !evs.length) h += '<div style="grid-column:1/-1;grid-row:2;font-size:12px;color:var(--muted);padding:10px 4px">Aucun cycle sur cette période.</div>';
    h += '</div>';

    var lastD = new Date(we.getTime() - 864e5);
    var rng = MOL[ws.getMonth()] + (ws.getFullYear() !== lastD.getFullYear() ? ' ' + ws.getFullYear() : '') + ' → ' + MOL[lastD.getMonth()] + ' ' + lastD.getFullYear();
    var zb = [[3, '3 mois'], [6, '6 mois'], [12, '1 an']].map(function (z) {
      return '<button type="button" data-fz="' + z[0] + '" aria-pressed="' + (z[0] === Z) + '" class="cp-z' + (z[0] === Z ? ' on' : '') + '">' + z[1] + '</button>';
    }).join('');
    var canEv = _tab !== 'all' && _tab !== 'none';
    box.innerHTML =
      '<div class="cp-fr-bar"><span class="rg">' + rng + '</span>' +
        '<button type="button" class="cp-fb" data-fm="-1" aria-label="Frise : mois précédent">‹ mois</button>' +
        '<button type="button" class="cp-fb" data-fm="0">Recentrer</button>' +
        '<button type="button" class="cp-fb" data-fm="1" aria-label="Frise : mois suivant">mois ›</button>' +
        (canEv ? '<button type="button" class="cp-fb strong" id="cp-add-c">+ Cycle</button><button type="button" class="cp-fb strong" data-ev="">+ Événement</button>' : '') +
        '<span class="cp-zg" role="group" aria-label="Période affichée">' + zb + '</span></div>' +
      '<div class="cp-sea-scroll" id="cp-sea-scroll">' + h + '</div>';
    box.querySelectorAll('.bar[data-id]').forEach(function (b) { b.addEventListener('click', function () { openCycle(b.dataset.id); }); });
    var slot = $('cp-slot'); if (slot) slot.addEventListener('click', addNext);
    var addc = $('cp-add-c'); if (addc) addc.addEventListener('click', addNext);
    box.querySelectorAll('[data-ev]').forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); editEvent(b.dataset.ev || null); }); });
    box.querySelectorAll('[data-fm]').forEach(function (b) { b.addEventListener('click', function () { var v = +b.dataset.fm; if (v === 0) { _seaOff = 0; _seaRef = null; } else _seaOff += v; renderSeason(); }); });
    box.querySelectorAll('[data-fz]').forEach(function (b) { b.addEventListener('click', function () { _seaZoom = +b.dataset.fz; _seaOff = 0; try { localStorage.setItem('udt_cp_zoom', _seaZoom); } catch (e) {} renderSeason(); }); });
    centerFrise(0);
  }

  function editEvent(id, defDate) {
    var k = id ? (_events || []).find(function (x) { return x.id === id; }) : null;
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:440;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px';
    var inp = 'width:100%;box-sizing:border-box;background:var(--card);border:1px solid var(--border2);color:var(--text);border-radius:10px;padding:10px;font:14px "DM Sans",sans-serif';
    var btn = 'min-height:42px;padding:0 14px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:700 13px DM Sans,sans-serif;cursor:pointer';
    ov.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="cp-ev-t" style="width:100%;max-width:420px;background:var(--dark);border:1px solid var(--border2);border-radius:16px;padding:16px;color:var(--text);font:14px \'DM Sans\',sans-serif;display:flex;flex-direction:column;gap:10px">' +
      '<div style="display:flex;align-items:center;gap:8px"><span aria-hidden="true" style="width:11px;height:11px;background:var(--accent);transform:rotate(45deg)"></span><h3 id="cp-ev-t" style="margin:0;flex:1;font:400 22px \'Bebas Neue\',sans-serif;letter-spacing:1.5px">' + (k ? 'Événement' : 'Nouvel événement') + ' · ' + esc(progName(_tab)) + '</h3></div>' +
      '<label style="font-size:12px;color:var(--muted)">Type<input id="cp-ev-y" type="text" list="cp-ev-types" style="' + inp + '" placeholder="Compétition, test, Opens…" value="' + esc(k && k.type || '') + '"></label>' +
      '<datalist id="cp-ev-types">' + ['Compétition CrossFit', 'Opens', 'HYROX', 'ATHX', 'Course à pied', 'Test', 'Semaine de test', 'Événement box', 'Fermeture box'].map(function (t) { return '<option value="' + t + '">'; }).join('') + '</datalist>' +
      '<label style="font-size:12px;color:var(--muted)">Nom<input id="cp-ev-n" type="text" style="' + inp + '" placeholder="Opens 26.1, Compétition Ergos…" value="' + esc(k ? k.name : '') + '"></label>' +
      '<label style="font-size:12px;color:var(--muted)">Date<input id="cp-ev-d" type="date" style="' + inp + '" value="' + (k ? k.date : (defDate || iso(new Date()))) + '"></label>' +
      '<label style="font-size:12px;color:var(--muted)">Note<input id="cp-ev-o" type="text" style="' + inp + '" placeholder="Lieu, format…" value="' + esc(k && k.note || '') + '"></label>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px">' +
        (k ? '<button type="button" id="cp-ev-del" style="' + btn + ';color:var(--red);margin-right:auto">Supprimer</button>' : '') +
        '<button type="button" id="cp-ev-x" style="' + btn + '">Annuler</button>' +
        '<button type="button" id="cp-ev-ok" style="' + btn + ';border:0;background:var(--accent);color:var(--on-accent,#000)">Enregistrer</button>' +
      '</div></div>';
    document.body.appendChild(ov);
    function close() { ov.remove(); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#cp-ev-x').onclick = close;
    setTimeout(function () { ov.querySelector('#cp-ev-n').focus(); }, 50);
    ov.querySelector('#cp-ev-ok').onclick = async function () {
      var name = ov.querySelector('#cp-ev-n').value.trim(), date = ov.querySelector('#cp-ev-d').value;
      var note = ov.querySelector('#cp-ev-o').value.trim() || null, type = ov.querySelector('#cp-ev-y').value.trim() || null;
      if (!name || !date) { toast('Nom et date obligatoires'); return; }
      var r = k ? await sb.from('programme_events').update({ name: name, date: date, note: note, type: type }).eq('id', k.id)
                : await sb.from('programme_events').insert({ programme_id: _tab, name: name, date: date, note: note, type: type });
      if (r.error) { toast('Erreur : ' + r.error.message); return; }
      close(); await loadEvents(true); renderSeason();
    };
    var del = ov.querySelector('#cp-ev-del');
    if (del) del.onclick = async function () { await sb.from('programme_events').delete().eq('id', k.id); close(); await loadEvents(true); renderSeason(); };
  }

  // centrage de la frise (réessaie tant que l'onglet est encore masqué)
  function centerFrise(tries) {
    var sc = $('cp-sea-scroll'); if (!sc) return;
    var target = sc.querySelector('.bar.sel') || sc.querySelector('.col.now');
    if (!target) return;
    if (!sc.clientWidth) { if ((tries || 0) < 40) setTimeout(function () { centerFrise((tries || 0) + 1); }, 250); return; }
    var r = target.getBoundingClientRect(), rs = sc.getBoundingClientRect();
    sc.scrollLeft = Math.max(0, sc.scrollLeft + (r.left - rs.left) - sc.clientWidth / 2 + r.width / 2);
  }

  // ---------- panneau du cycle (structure du suivi individuel) ----------
  var _meta = { id: null, goals: [], notes: '', week_notes: {} }, _metaT = null;
  window.__cpWeekSel = null;
  async function loadMeta(id) {
    _meta = { id: id || null, goals: [], notes: '', week_notes: {} };
    if (!id) return;
    var r = await sb.from('cycle_plans').select('goals,notes,week_notes').eq('id', id).single();
    if (r.data && _meta.id === id) {
      _meta.goals = Array.isArray(r.data.goals) ? r.data.goals : [];
      _meta.notes = r.data.notes || '';
      _meta.week_notes = r.data.week_notes || {};
    }
  }
  // enregistre seulement objectifs + annotations (jamais la grille)
  function saveMeta(stEl) {
    clearTimeout(_metaT);
    var cd = cur(); if (!cd || !cd.id || _meta.id !== cd.id) return;
    var id = cd.id;
    _metaT = setTimeout(async function () {
      var r = await sb.from('cycle_plans').update({ goals: _meta.goals, notes: _meta.notes || null, week_notes: _meta.week_notes }).eq('id', id);
      if (stEl) { stEl.textContent = r.error ? 'Erreur : ' + r.error.message : 'Enregistré'; }
    }, 600);
  }
  function weekInfo() {
    var cd = cur(); if (!cd) return null;
    var W = parseInt(($('cycle-weeks') || {}).value) || cd.weeks || 4;
    var sv = ($('cycle-start-date') || {}).value;
    var s = sv ? new Date(sv + 'T12:00:00') : null;
    var now = -1;
    if (s) { var d = Math.floor((new Date() - s) / 604800000); if (d >= 0 && d < W) now = d; }
    return { W: W, s: s, now: now };
  }
  function setWeek(k, scroll) {
    var wi = weekInfo(); if (!wi) return;
    window.__cpWeekSel = k === -1 ? -1 : Math.max(0, Math.min(wi.W - 1, k));
    if (typeof renderCycleGrid === 'function') renderCycleGrid();
    renderPanel();
  }
  function mkCard(id, title, extra, open) {
    var d = document.createElement('details'); d.className = 'cp-card'; d.id = id;
    d.open = false; // toujours fermées à l'ouverture
    d.innerHTML = '<summary><span class="h">' + title + '</span><span class="x" id="' + id + '-x">' + (extra || '') + '</span></summary><div class="b" id="' + id + '-b"></div>';
    return d;
  }
  function ensurePanel() {
    var box = $('cp-box'); if (!box) return null;
    var pn = $('cp-panel');
    if (!pn) {
      pn = document.createElement('div'); pn.id = 'cp-panel'; pn.className = 'cp-panel';
      pn.innerHTML = '<div class="cp-band" id="cp-band"></div>';
      box.insertAdjacentElement('afterend', pn);
      pn.appendChild(mkCard('cp-goals', 'Objectifs du cycle', '', true));
      pn.appendChild(mkCard('cp-notes', 'Annotations', '', true));
      pn.appendChild(mkCard('cp-evs', 'Événements du cycle', '', false));
      // Réglages : l'ancien bloc + l'en-tête, le mode et la config des semaines
      var set = $('cp-set');
      if (set) {
        set.classList.add('cp-card'); set.classList.remove('cp-set');
        var sm = set.querySelector('summary'); if (sm) sm.innerHTML = '<span class="h">Réglages</span><span class="x">nom, dates, durée, couleur, PDF, supprimer</span>';
        var body = set.querySelector('.cp-set-body'); if (body) body.className = 'b';
        var nameRow = $('cycle-name') && $('cycle-name').parentElement;
        var modeRow = $('mode-btn-cycle') && $('mode-btn-cycle').parentElement;
        if (body) {
          if (nameRow) body.insertBefore(nameRow, body.firstChild);
          var after = nameRow ? nameRow.nextSibling : body.firstChild;
          [$('cycle-config-cycle'), $('cycle-config-session')].forEach(function (n) { if (n) body.insertBefore(n, after); });
        }
        var asg = $('cp-assign'); if (asg) asg.style.display = 'none';
        ['cycle-name', 'cycle-weeks', 'cycle-start-date'].forEach(function (i) { var el = $(i); if (el) el.addEventListener(i === 'cycle-name' ? 'input' : 'change', function () { renderPanel(); }); });
        set.open = false;
        pn.appendChild(set);
        // Vue Cycle / Vue Session : toujours visibles, juste sous le bandeau du cycle
        if (modeRow) { modeRow.classList.add('cp-modes'); $('cp-band').insertAdjacentElement('afterend', modeRow); }
      }
    }
    return pn;
  }
  function typingIn(el) { var a = document.activeElement; return !!(el && a && el.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)); }
  function renderPanel(force) {
    var pn = ensurePanel(); if (!pn) return;
    var cd = cur();
    if (_tab === 'all' || !cd) { pn.style.display = 'none'; return; }
    pn.style.display = '';
    var wi = weekInfo();
    if (window.__cpWeekSel === null || window.__cpWeekSel >= wi.W) window.__cpWeekSel = -1; // « Toutes » par défaut
    var all = window.__cpWeekSel === -1;
    var k = window.__cpWeekSel;
    var col = cd.color || (cd.id ? colorOf(cycles().find(function (x) { return x.id === cd.id; })) : PALETTE[0]);
    var name = ($('cycle-name') || {}).value || cd.name || 'Nouveau cycle';
    var e = wi.s ? new Date(wi.s) : null; if (e) e.setDate(e.getDate() + wi.W * 7 - 1);
    var ws = wi.s && !all ? new Date(wi.s) : null; if (ws) ws.setDate(ws.getDate() + k * 7);
    var we = ws ? new Date(ws) : null; if (we) we.setDate(we.getDate() + 6);
    var pills = '';
    for (var i = 0; i < wi.W; i++) pills += '<button type="button" class="cp-wk' + (i === k ? ' on' : '') + (i === wi.now ? ' now' : '') + '" data-wk="' + i + '" aria-pressed="' + (i === k) + '" style="' + (i === k ? 'background:' + col + ';border-color:' + col : '') + '">S' + (i + 1) + '</button>';
    $('cp-band').style.borderLeftColor = col;
    $('cp-band').innerHTML =
      '<div class="cp-band-t"><span class="n" style="color:' + col + '">' + esc(name) + '</span>' +
        '<span class="m">' + (wi.s ? fmt(wi.s) + ' → ' + fmt(e) : 'sans date') + ' · ' + wi.W + ' sem.</span>' +
        (wi.now >= 0 ? '<span class="k" style="color:' + col + ';border-color:' + col + '66">semaine ' + (wi.now + 1) + '/' + wi.W + '</span>' : '') + '</div>' +
      '<div class="cp-wks"><button type="button" class="cp-wa" data-wd="-1" aria-label="Semaine précédente">‹</button><div class="cp-wl">' + pills + '<button type="button" class="cp-wk all' + (all ? ' on' : '') + '" data-wk="-1" aria-pressed="' + all + '" style="' + (all ? 'background:' + col + ';border-color:' + col : '') + '">Toutes</button></div><button type="button" class="cp-wa" data-wd="1" aria-label="Semaine suivante">›</button></div>' +
      '<div class="cp-band-s">' + (all ? '<b>Toutes les semaines</b> <span class="d">' + (wi.s ? fmt(wi.s) + ' → ' + fmt(e) : '') + '</span>' : '<b>Semaine ' + (k + 1) + '</b>' + (ws ? ' <span class="d">' + fmt(ws) + ' → ' + fmt(we) + '</span>' : '')) + '</div>';
    $('cp-band').querySelectorAll('[data-wk]').forEach(function (b) { b.addEventListener('click', function () { setWeek(+b.dataset.wk); }); });
    $('cp-band').querySelectorAll('[data-wd]').forEach(function (b) { b.addEventListener('click', function () { setWeek(all ? (+b.dataset.wd > 0 ? 0 : wi.W - 1) : k + (+b.dataset.wd)); }); });
    try { var on = $('cp-band').querySelector('.cp-wk.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e2) {}

    var saved = !!cd.id && _meta.id === cd.id;
    var noSave = saved ? '' : '<p class="cp-hint">Enregistre d’abord le cycle (nom + date) pour ajouter objectifs et annotations.</p>';
    // objectifs P1 / P2 / P3
    var gb = $('cp-goals-b');
    if (gb && (force || !typingIn(gb))) {
      var gs = _meta.goals;
      $('cp-goals-x').textContent = gs.length ? '· ' + gs.length : '';
      gb.innerHTML = noSave + gs.map(function (g, i) {
        return '<div class="cp-goal"><select data-gp="' + i + '" aria-label="Priorité">' + [1, 2, 3].map(function (n) { return '<option value="' + n + '"' + ((g.p || 1) === n ? ' selected' : '') + '>P' + n + '</option>'; }).join('') + '</select>' +
          '<input type="text" data-gt="' + i + '" value="' + esc(g.t || '') + '" placeholder="Objectif" aria-label="Objectif ' + (i + 1) + '">' +
          '<button type="button" data-gd="' + i + '" aria-label="Supprimer l’objectif">✕</button></div>';
      }).join('') + (saved ? '<button type="button" class="cp-fb strong" id="cp-goal-add">+ Objectif</button><span class="cp-st" id="cp-goal-st"></span>' : '');
      var gst = $('cp-goal-st');
      gb.querySelectorAll('[data-gp]').forEach(function (x) { x.addEventListener('change', function () { _meta.goals[+x.dataset.gp].p = +x.value; _meta.goals.sort(function (a, b) { return (a.p || 1) - (b.p || 1); }); saveMeta(gst); renderPanel(true); }); });
      gb.querySelectorAll('[data-gt]').forEach(function (x) { x.addEventListener('input', function () { _meta.goals[+x.dataset.gt].t = x.value; saveMeta(gst); }); });
      gb.querySelectorAll('[data-gd]').forEach(function (x) { x.addEventListener('click', function () { _meta.goals.splice(+x.dataset.gd, 1); saveMeta(gst); renderPanel(true); }); });
      var ga = $('cp-goal-add'); if (ga) ga.addEventListener('click', function () { var p = Math.min(3, _meta.goals.length + 1); _meta.goals.push({ p: p, t: '' }); saveMeta(gst); renderPanel(true); var ins = gb.querySelectorAll('[data-gt]'); if (ins.length) ins[ins.length - 1].focus(); });
    }
    // annotations : une note pour le cycle + une note par semaine
    var nb = $('cp-notes-b');
    if (nb && (force || !typingIn(nb))) {
      $('cp-notes-x').textContent = all ? '' : '· semaine ' + (k + 1);
      nb.innerHTML = noSave + (saved ?
        '<label class="cp-lbl" for="cp-n-c">Cycle</label><textarea id="cp-n-c" placeholder="Intention du cycle, contexte, points de vigilance…">' + esc(_meta.notes || '') + '</textarea>' +
        (all ? '<p class="cp-hint">Choisis une semaine (S1, S2…) pour écrire sa note.</p>' : '<label class="cp-lbl" for="cp-n-w">Semaine ' + (k + 1) + (ws ? ' · ' + fmt(ws) + ' → ' + fmt(we) : '') + '</label><textarea id="cp-n-w" placeholder="Ce qui se passe cette semaine, ajustements…">' + esc(_meta.week_notes[String(k)] || '') + '</textarea>') +
        '<span class="cp-st" id="cp-n-st"></span>' : '');
      var nst = $('cp-n-st');
      var nc = $('cp-n-c'), nw = $('cp-n-w');
      [nc, nw].forEach(function (t) { if (!t) return; var g = function () { t.style.height = 'auto'; t.style.height = Math.max(60, t.scrollHeight + 2) + 'px'; }; g(); t.addEventListener('input', g); });
      if (nc) nc.addEventListener('input', function () { _meta.notes = nc.value; saveMeta(nst); });
      if (nw) nw.addEventListener('input', function () { var v = nw.value; if (v.trim()) _meta.week_notes[String(k)] = v; else delete _meta.week_notes[String(k)]; saveMeta(nst); });
    }
    // événements tombant dans le cycle
    var eb = $('cp-evs-b');
    if (eb) {
      var canEv = _tab !== 'none';
      var evs = (_events || []).filter(function (x) { if (!wi.s) return false; var d = new Date(x.date + 'T12:00:00'); return d >= wi.s && d <= e; });
      $('cp-evs-x').textContent = evs.length ? '· ' + evs.length : '';
      eb.innerHTML = (evs.length ? evs.map(function (x) {
        return '<button type="button" class="cp-evr" data-evi="' + x.id + '"><i></i><span class="d">' + fmt(new Date(x.date + 'T12:00:00')) + '</span><span class="t">' + esc(x.name) + '</span>' + (x.type ? '<span class="y">' + esc(x.type) + '</span>' : '') + (x.note ? '<span class="o">' + esc(x.note) + '</span>' : '') + '</button>';
      }).join('') : '<p class="cp-hint">Aucun événement pendant ce cycle.</p>') +
        (canEv ? '<button type="button" class="cp-fb strong" id="cp-ev-add2">+ Événement</button>' : '');
      eb.querySelectorAll('[data-evi]').forEach(function (b) { b.addEventListener('click', function () { editEvent(b.dataset.evi); }); });
      var ea = $('cp-ev-add2'); if (ea) ea.addEventListener('click', function () { editEvent(null, ws ? iso(ws) : null); });
    }
  }

  function render() {
    if (!ensureDom()) return;
    injectCss();
    renderTabs(); renderBox(); renderAssign(); renderColors(); renderSeason(); renderPanel();
  }

  // ---------- actions ----------
  function setTab(t, user) {
    _tab = t;
    try { localStorage.setItem(LS_KEY, t); } catch (e) {}
    if (typeof window.renderCycleSelector === 'function') window.renderCycleSelector();
    if (typeof window.renderSeasonOverview === 'function') window.renderSeasonOverview();
    render();
    // en changeant d'onglet, on ouvre le cycle en cours (ou le dernier) de la programmation
    if (user && t !== 'all') {
      var cd = cur(), list = tabCycles();
      if (cd && cd.id && list.some(function (c) { return c.id === cd.id; })) return;
      if (!list.length) { if (typeof newCycle === 'function') newCycle(); return; }
      var today = iso(new Date());
      var now = list.find(function (c) { var s = startOf(c), e = endOf(c); return s && e && today >= iso(s) && today <= iso(e); });
      var next = list.find(function (c) { return c.start_date && c.start_date > today; });
      openCycle((now || next || list[list.length - 1]).id);
    }
  }

  async function openCycle(id) {
    var sel = $('cycle-selector'); if (sel) sel.value = id;
    await window.loadCycle(id);
  }

  function addNext() {
    if (_tab === 'all' || _tab === 'none') return;
    var list = tabCycles().filter(function (c) { return c.start_date; });
    var last = list[list.length - 1];
    var start;
    if (last) { start = endOf(last); start.setDate(start.getDate() + 1); }
    else { start = new Date(); }
    // on cale sur un lundi
    var dow = start.getDay(); if (dow !== 1) start.setDate(start.getDate() + ((8 - dow) % 7));
    if (typeof newCycle === 'function') newCycle();
    var cd = cur(); if (!cd) return;
    cd.programmeId = _tab;
    cd.weeks = 4;
    var name = (progName(_tab) || 'Cycle') + ' · Cycle ' + (tabCycles().length + 1);
    var n = $('cycle-name'); if (n) n.value = name;
    var w = $('cycle-weeks'); if (w) w.value = '4';
    var d = $('cycle-start-date'); if (d) d.value = iso(start);
    if (typeof renderCycleGrid === 'function') renderCycleGrid();
    render();
    if (typeof scheduleAutoSaveCycle === 'function') scheduleAutoSaveCycle();
    toast('➕ Nouveau cycle : début le ' + fmt(start) + ' — renomme-le si besoin');
  }

  // ---------- greffes ----------
  function hook() {
    if (window.__cpHooked) return true;
    if (typeof window.loadAllCycles !== 'function' || typeof window.loadCycle !== 'function') return false;
    window.__cpHooked = true;

    var oLoadAll = window.loadAllCycles;
    window.loadAllCycles = async function () {
      var r = await oLoadAll.apply(this, arguments);
      try {
        if (!_progs.length) await loadProgs();
        await loadLinks();
        var hasNone = cycles().some(function (c) { return !_progOf[c.id]; });
        if (_tab === 'all' || (_tab === 'none' && !hasNone) || (_tab !== 'none' && !_progs.some(function (p) { return p.id === _tab; }))) _tab = defaultTab();
        if (typeof window.renderCycleSelector === 'function') window.renderCycleSelector();
        if (typeof window.renderSeasonOverview === 'function') window.renderSeasonOverview();
        render();
        var cd0 = cur();
        if (!_opened && (!cd0 || !cd0.id) && !(cd0 && cd0.programmeId)) { _opened = true; setTab(_tab, true); }
      } catch (e) { console.warn('[cycle-progs] loadAll', e); }
      return r;
    };

    var oLoad = window.loadCycle;
    window.loadCycle = async function (id) {
      var r = await oLoad.apply(this, arguments);
      var cd = cur();
      if (cd && id) {
        cd.programmeId = _progOf[id] || null;
        cd.color = null;
        var c = cycles().find(function (x) { return x.id === id; });
        if (c && c.start_date) { _seaRef = startOf(c); _seaOff = 0; }
      }
      window.__cpWeekSel = null;
      await loadMeta(id);
      if (typeof renderCycleGrid === 'function') { window.__cpWeekSel = null; renderPanel(); renderCycleGrid(); }
      render();
      return r;
    };

    var oNew = window.newCycle;
    window.newCycle = function () {
      var r = oNew.apply(this, arguments);
      var cd = cur();
      if (cd) cd.programmeId = (_tab !== 'all' && _tab !== 'none') ? _tab : null;
      window.__cpWeekSel = null; _meta = { id: null, goals: [], notes: '', week_notes: {} };
      render();
      return r;
    };

    // sélecteur filtré par onglet (et par année)
    window.renderCycleSelector = function () {
      var sel = $('cycle-selector'); if (!sel) return;
      var yf = (typeof cycleYearFilter !== 'undefined') ? cycleYearFilter : 'all';
      var list = cycles().filter(inTab).filter(function (c) {
        return yf === 'all' || String(typeof _cycleYear === 'function' ? _cycleYear(c) : '') === yf;
      });
      var v = sel.value;
      sel.innerHTML = '<option value="">— Sélectionner un cycle —</option>' + list.map(function (c) {
        var y = typeof _cycleYear === 'function' ? _cycleYear(c) : null;
        var p = _tab === 'all' && _progOf[c.id] ? ' · ' + progName(_progOf[c.id]) : '';
        return '<option value="' + c.id + '">' + esc(c.name) + (y ? ' · ' + y : '') + esc(p) + '</option>';
      }).join('');
      var cd = cur();
      var want = v || (cd && cd.id) || '';
      if (want && list.some(function (c) { return c.id === want; })) sel.value = want;
    };

    // vue saison : uniquement les cycles de l'onglet
    var oSeason = window.renderSeasonOverview;
    if (typeof oSeason === 'function') {
      window.renderSeasonOverview = function () {
        var all = cycles();
        try { allCycles = all.filter(inTab); return oSeason.apply(this, arguments); }
        finally { allCycles = all; }
      };
    }

    // sauvegardes : le programme est écrit juste après (création comprise)
    ['autoSaveCycleNow', 'saveCycle'].forEach(function (fn) {
      var o = window[fn];
      if (typeof o !== 'function') return;
      window[fn] = async function () {
        var r = await o.apply(this, arguments);
        try { await persistProg(); } catch (e) { console.warn('[cycle-progs] save', e); }
        return r;
      };
    });

    var oDel = window.deleteCycle;
    if (typeof oDel === 'function') {
      window.deleteCycle = async function () {
        var r = await oDel.apply(this, arguments);
        render(); return r;
      };
    }
    return true;
  }

  function boot() {
    if (hook()) { if ($('admin-cycle') && cycles().length) window.loadAllCycles(); return; }
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      if (hook() || tries > 40) {
        clearInterval(iv);
        if (window.__cpHooked && cycles().length) window.loadAllCycles();
      }
    }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__cycleProgs = { render: render, setTab: setTab };
})();
