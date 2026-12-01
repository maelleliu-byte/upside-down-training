/* ============================================================
   ADMIN › PROGRAMMATION › AVANCEMENT
   Suivi personnel de la programmation : une case par prog et par semaine.
   Rouge = à faire · Jaune = en cours · Vert = faite · Gris = pas cette semaine.
   Données : prog_suivi_items / prog_suivi_status (visibles par le seul coach propriétaire).
   Rappel push le dimanche à 12 h : netlify/functions/rappel-avancement.js
   ============================================================ */
(function () {
  if (window.__avancement) return;
  window.__avancement = true;

  // Coachs qui ont l'onglet (pour l'instant : Alexis Garnier uniquement)
  var COACHES = ['8aa7e69d-bfda-4db5-81b5-9f9e7d960644'];
  var BTN_ID = 'anv-avancement-btn', PANEL_ID = 'admin-anv-avancement';
  var YEARS = { 2026: { from: 49 }, 2027: { from: 1 } };   // 2026 : à partir de la semaine 49 (pas d'historique)
  var ST = {
    todo:  { label: 'À faire',  color: 'var(--red)',    ink: '#000' },
    doing: { label: 'En cours', color: 'var(--orange)', ink: '#000' },
    done:  { label: 'Faite',    color: 'var(--green)',  ink: '#000' },
    skip:  { label: 'Pas cette sem.', color: 'var(--card2)', ink: 'var(--muted)' }
  };
  var NEXT = { todo: 'doing', doing: 'done', done: 'skip', skip: 'todo' };
  var MOIS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

  var items = [], status = {}, year = null, loading = false, mode = null, loadedYear = null, progsCache = null, athCache = null, athQ = '';

  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function allowed() { return COACHES.indexOf(uid()) !== -1; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- semaines ISO ---------- */
  function isoWeek(d) {
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    var y = t.getUTCFullYear(), y1 = new Date(Date.UTC(y, 0, 1));
    return { year: y, week: Math.ceil(((t - y1) / 86400000 + 1) / 7) };
  }
  function mondayOf(y, w) {
    var jan4 = new Date(Date.UTC(y, 0, 4)), dow = jan4.getUTCDay() || 7;
    var m = new Date(jan4); m.setUTCDate(jan4.getUTCDate() - dow + 1 + (w - 1) * 7); return m;
  }
  function weeksIn(y) { return isoWeek(new Date(y, 11, 28)).week; }
  function fmt(d) { return String(d.getUTCDate()).padStart(2, '0') + '/' + MOIS[d.getUTCMonth()]; }
  // Semaine « à programmer » : celle qui commence au prochain lundi
  function targetWeek() { var d = new Date(); d.setDate(d.getDate() + ((8 - (d.getDay() || 7)) % 7 || 7)); return isoWeek(d); }
  function currentWeek() { return isoWeek(new Date()); }

  /* ---------- données ---------- */
  async function loadItems() {
    var r = await sb.from('prog_suivi_items').select('*').eq('active', true).order('sort_order', { ascending: true });
    if (r.error) throw r.error;
    items = (r.data || []).sort(function (a, b) { return (a.kind === b.kind ? 0 : a.kind === 'general' ? -1 : 1) || a.sort_order - b.sort_order; });
  }
  async function loadStatus(y) {
    var r = await sb.from('prog_suivi_status').select('item_id,week,status').eq('year', y);
    if (r.error) throw r.error;
    status = {};
    (r.data || []).forEach(function (s) { status[s.item_id + '|' + s.week] = s.status; });
    loadedYear = y;
  }
  function get(itemId, w) { return status[itemId + '|' + w] || 'todo'; }
  async function setStatus(itemId, w, st) {
    status[itemId + '|' + w] = st;
    var r = await sb.from('prog_suivi_status').upsert({ coach_id: uid(), item_id: itemId, year: year, week: w, status: st, updated_at: new Date().toISOString() }, { onConflict: 'item_id,year,week' });
    if (r.error) { console.error('[avancement]', r.error); toastMsg('Erreur d’enregistrement'); }
  }

  /* ---------- rendu ---------- */
  // Style de l'app : mêmes composants que l'Espace perso (titre Bebas, perso-chips, perso-sec-bar, perso-athlete-card)
  var X = '#' + PANEL_ID;
  var CSS = [
    X + ' .av-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:2px 0 14px}',
    X + ' .av-sum-c{min-width:0;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px}',
    '@media(max-width:600px){' + X + ' .av-sum-c b{font-size:22px}' + X + ' .av-sum-c span{font-size:9.5px;letter-spacing:0}}',
    X + ' .av-sum-c b{display:block;font-family:"Bebas Neue",sans-serif;font-size:26px;letter-spacing:1px;line-height:1}',
    X + ' .av-sum-c span{display:block;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    X + ' .av-bar{height:6px;border-radius:3px;background:var(--card2);overflow:hidden;display:flex;margin:-4px 0 16px}',
    X + ' .av-bar span{height:100%}',
    X + ' .av-sub{font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:var(--muted);font-weight:700;margin:6px 2px 8px}',
    X + ' .av-list{display:grid;grid-template-columns:1fr;gap:0 10px}',
    '@media(min-width:900px){' + X + ' .av-list{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    '@media(min-width:1300px){' + X + ' .av-list{grid-template-columns:repeat(3,minmax(0,1fr))}}',
    X + ' .perso-athlete-card{cursor:default;padding-right:14px}',
    X + ' .perso-athlete-card:hover{transform:none}',
    X + ' .av-st{flex-shrink:0;min-width:92px;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid transparent;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}',
    X + ' .av-st.skip{border-color:var(--border2)}',
    X + ' .perso-sec-bar .av-wk-ct{font-size:11px;color:var(--muted);font-weight:600}',
    X + ' .perso-sec-bar.av-now .perso-sec-lb{color:var(--accent)}',
    X + ' .av-dates{font-size:11px;color:var(--muted);margin-left:6px;font-family:inherit;letter-spacing:0}',
    X + ' .av-it{display:flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid var(--border);border-radius:12px;margin-bottom:6px;background:var(--card)}',
    X + ' .av-it span{flex:1;font-weight:700;font-size:14px}',
    X + ' .av-it em{font-style:normal;font-size:11px;color:var(--muted);font-weight:500}',
    X + ' .av-ib{width:36px;height:36px;border-radius:10px;border:1px solid var(--border2);background:var(--card2);color:var(--text);cursor:pointer}',
    X + ' .av-actions{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}',
    X + ' .av-act{min-height:40px;padding:0 14px;border-radius:20px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font-size:13px;font-weight:600;cursor:pointer;font-family:inherit}',
    X + ' .av-act.on{background:var(--accent);border-color:var(--accent);color:#000}',
    X + ' .av-box{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:16px}',
    X + ' .av-box-t{font-family:"Bebas Neue",sans-serif;font-size:16px;letter-spacing:1.5px;margin-bottom:8px}',
    X + ' .av-pick{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:var(--card2);color:var(--text);font:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;margin-bottom:6px}',
    X + ' .av-pick:hover{border-color:var(--accent)}',
    X + ' .av-pick .athlete-avatar{width:30px;height:30px;font-size:11px}',
    X + ' .av-pick i{font-style:normal;margin-left:auto;color:var(--accent);font-size:18px}',
    X + ' .av-search{width:100%;min-height:44px;border-radius:10px;border:1px solid var(--border2);background:var(--card2);color:var(--text);padding:0 12px;font:inherit;font-size:14px;margin-bottom:8px;box-sizing:border-box}',
    X + ' .av-empty{font-size:13px;color:var(--muted);padding:4px 2px}',
    X + ' .av-add{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
    X + ' .av-add select,' + X + ' .av-add input{min-height:42px;border-radius:10px;border:1px solid var(--border2);background:var(--card2);color:var(--text);padding:0 12px;font:inherit;font-size:14px}',
    X + ' .av-lnk{min-height:42px;padding:0 16px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--text);font-weight:600;font-size:13px;cursor:pointer;font-family:inherit}'
  ].join('\n');

  function panel() { return document.getElementById(PANEL_ID); }
  function toastMsg(m) { if (typeof toast === 'function') toast(m); }

  function weeksList() {
    var cfg = YEARS[year] || { from: 1 }, n = weeksIn(year), out = [];
    for (var w = cfg.from; w <= n; w++) out.push(w);
    return out;
  }

  var openWeeks = {};
  function initials(t) { return String(t || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase(); }

  function render() {
    var p = panel(); if (!p) return;
    if (!document.getElementById('av-css')) { var st = document.createElement('style'); st.id = 'av-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (loading) { p.innerHTML = '<div class="spinner"></div>'; return; }
    var tw = targetWeek(), cw = currentWeek();
    var gen = items.filter(function (i) { return i.kind === 'general'; }), ind = items.filter(function (i) { return i.kind === 'indiv'; });
    var weeks = weeksList();

    var h = '<div style="margin-bottom:14px"><div style="font-family:\'Bebas Neue\',sans-serif;font-size:20px;letter-spacing:2px;margin-bottom:4px">Avancement</div>' +
      '<div style="font-size:12px;color:var(--muted)">Suivi de la programmation, semaine par semaine</div></div>';

    // Années : mêmes pastilles que les filtres de l'Espace perso
    h += '<div class="perso-chips">' + Object.keys(YEARS).map(function (y) {
      return '<span class="perso-chip' + (+y === year ? ' on' : '') + '" data-y="' + y + '" role="button" tabindex="0">' + y + '</span>';
    }).join('') + '</div>';

    // Ajouter / retirer : progs et athlètes suivis
    h += '<div class="av-actions">' +
      '<button type="button" class="av-act' + (mode === 'prog' ? ' on' : '') + '" data-mode="prog">+ Ajouter une prog</button>' +
      '<button type="button" class="av-act' + (mode === 'ath' ? ' on' : '') + '" data-mode="ath">+ Ajouter un athlète</button>' +
      '<button type="button" class="av-act' + (mode === 'edit' ? ' on' : '') + '" data-mode="edit">Modifier la liste</button></div>';
    if (mode) h += manageBox();

    // Résumé de la semaine à programmer
    if (tw.year === year && items.length) {
      var c = { todo: 0, doing: 0, done: 0, skip: 0 };
      items.forEach(function (i) { c[get(i.id, tw.week)]++; });
      var tot = items.length - c.skip;
      h += '<div class="av-sum">' +
        '<div class="av-sum-c"><b style="color:var(--accent)">S' + tw.week + '</b><span>à prog.</span></div>' +
        '<div class="av-sum-c"><b style="color:var(--green)">' + c.done + '/' + tot + '</b><span>faites</span></div>' +
        '<div class="av-sum-c"><b style="color:var(--orange)">' + c.doing + '</b><span>en cours</span></div>' +
        '<div class="av-sum-c"><b style="color:var(--red)">' + c.todo + '</b><span>à faire</span></div></div>' +
        '<div class="av-bar">' + ['done', 'doing', 'todo'].map(function (k) { return tot ? '<span style="width:' + (c[k] / tot * 100) + '%;background:' + ST[k].color + '"></span>' : ''; }).join('') + '</div>';
    }

    if (!items.length) {
      h += '<div class="empty"><p>Aucune prog suivie. Ajoute-en avec « Gérer la liste ».</p></div>';
    }

    // Une section repliable par semaine (comme Favoris / Actifs récents)
    weeks.forEach(function (w) {
      var m = mondayOf(year, w), e = new Date(m); e.setUTCDate(m.getUTCDate() + 6);
      var isT = tw.year === year && tw.week === w, isC = cw.year === year && cw.week === w;
      var key = year + '-' + w;
      var open = openWeeks[key] !== undefined ? openWeeks[key] : isT;
      var done = 0, tot = 0;
      items.forEach(function (i) { var v = get(i.id, w); if (v !== 'skip') { tot++; if (v === 'done') done++; } });
      var card = function (i) {
        var v = get(i.id, w);
        return '<div class="perso-athlete-card"><div class="athlete-avatar">' + esc(initials(i.label)) + '</div>' +
          '<div class="perso-meta"><div class="perso-name">' + esc(i.label) + '</div><div class="perso-sub">' + (i.kind === 'general' ? 'Prog générale' : 'Suivi individuel') + '</div></div>' +
          '<button type="button" class="av-st' + (v === 'skip' ? ' skip' : '') + '" data-i="' + i.id + '" data-w="' + w + '" style="background:' + ST[v].color + ';color:' + ST[v].ink + '" aria-label="' + esc(i.label) + ' : ' + ST[v].label + ', toucher pour changer">' + ST[v].label + '</button></div>';
      };
      h += '<div class="perso-section"><div class="perso-sec-bar ' + (open ? '' : 'collapsed ') + (isT ? 'av-now' : '') + '" data-wk="' + key + '" role="button" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="perso-sec-lb">Semaine ' + w + (isT ? ' · à programmer' : isC ? ' · en cours' : '') + '<span class="av-dates">' + fmt(m) + ' → ' + fmt(e) + '</span></span>' +
        '<span class="av-wk-ct">' + done + '/' + tot + '</span><span class="perso-sec-arr">▾</span></div>' +
        '<div class="perso-sec-body">' + (open ?
          (gen.length ? '<div class="av-sub">Progs générales</div><div class="av-list">' + gen.map(card).join('') + '</div>' : '') +
          (ind.length ? '<div class="av-sub">Suivis individuels</div><div class="av-list">' + ind.map(card).join('') + '</div>' : '') : '') +
        '</div></div>';
    });

    p.innerHTML = h;
    bind(p);
  }

  function bind(p) {
    p.querySelectorAll('[data-y]').forEach(function (b) { b.onclick = function () { open(+b.dataset.y); }; });
    p.querySelectorAll('[data-wk]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.wk, isOpen = !b.classList.contains('collapsed');
        openWeeks[k] = !isOpen; render();
      };
    });
    p.querySelectorAll('[data-i][data-w]').forEach(function (b) {
      b.onclick = async function () {
        var cur = get(b.dataset.i, +b.dataset.w), nx = NEXT[cur];
        await setStatus(b.dataset.i, +b.dataset.w, nx);
        render();
      };
    });
    p.querySelectorAll('[data-mode]').forEach(function (b) {
      b.onclick = function () { mode = mode === b.dataset.mode ? null : b.dataset.mode; athQ = ''; render(); if (mode) loadPickers(); };
    });
    p.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = async function () {
        var it = items.find(function (i) { return i.id === b.dataset.del; });
        if (!it || !confirm('Retirer « ' + it.label + ' » du suivi ? (son historique est conservé)')) return;
        await sb.from('prog_suivi_items').update({ active: false }).eq('id', it.id);
        await loadItems(); render(); toastMsg('« ' + it.label + ' » retiré');
      };
    });
    p.querySelectorAll('[data-ren]').forEach(function (b) {
      b.onclick = async function () {
        var it = items.find(function (i) { return i.id === b.dataset.ren; }); if (!it) return;
        var v = prompt('Nom affiché', it.label); if (v == null) return; v = v.trim(); if (!v || v === it.label) return;
        await sb.from('prog_suivi_items').update({ label: v }).eq('id', it.id);
        await loadItems(); render();
      };
    });
    function move(id, dir) {
      var it = items.find(function (i) { return i.id === id; }); if (!it) return;
      var same = items.filter(function (i) { return i.kind === it.kind; }), k = same.indexOf(it), j = k + dir;
      if (j < 0 || j >= same.length) return;
      var o = same[j], a = it.sort_order, b2 = o.sort_order; if (a === b2) b2 = a + dir;
      it.sort_order = b2; o.sort_order = a;
      Promise.all([sb.from('prog_suivi_items').update({ sort_order: it.sort_order }).eq('id', it.id), sb.from('prog_suivi_items').update({ sort_order: o.sort_order }).eq('id', o.id)])
        .then(function () { return loadItems(); }).then(render);
    }
    p.querySelectorAll('[data-up]').forEach(function (b) { b.onclick = function () { move(b.dataset.up, -1); }; });
    p.querySelectorAll('[data-down]').forEach(function (b) { b.onclick = function () { move(b.dataset.down, 1); }; });
    p.querySelectorAll('[data-addp]').forEach(function (b) { b.onclick = function () { addItem('general', b.dataset.addp, b.dataset.lbl); }; });
    p.querySelectorAll('[data-adda]').forEach(function (b) { b.onclick = function () { addItem('indiv', b.dataset.adda, b.dataset.lbl); }; });
    var sq = document.getElementById('av-ath-q');
    if (sq) sq.oninput = function () {
      athQ = sq.value; var box = document.getElementById('av-ath-res');
      if (box) { box.innerHTML = athResults(); bindAddA(box); }
    };
  }
  function bindAddA(root) { root.querySelectorAll('[data-adda]').forEach(function (b) { b.onclick = function () { addItem('indiv', b.dataset.adda, b.dataset.lbl); }; }); }

  /* ---------- ajouter / retirer ---------- */
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function followed(id) { return items.some(function (i) { return i.ref_id === id; }); }
  function athResults() {
    if (!athCache) return '<div class="spinner"></div>';
    var q = norm(athQ).trim();
    if (q.length < 2) return '<div class="av-empty">Tape au moins 2 lettres du nom.</div>';
    var list = athCache.filter(function (a) { return !followed(a.id) && norm(a.full_name).indexOf(q) !== -1; }).slice(0, 8);
    if (!list.length) return '<div class="av-empty">Aucun athlète trouvé.</div>';
    return list.map(function (a) {
      return '<button type="button" class="av-pick" data-adda="' + a.id + '" data-lbl="' + esc(a.full_name) + '"><span class="athlete-avatar">' + esc(initials(a.full_name)) + '</span>' + esc(a.full_name) + '<i aria-hidden="true">+</i></button>';
    }).join('');
  }
  function manageBox() {
    if (mode === 'prog') {
      if (!progsCache) return '<div class="av-box"><div class="spinner"></div></div>';
      var list = progsCache.filter(function (pr) { return !followed(pr.id); });
      return '<div class="av-box"><div class="av-box-t">Ajouter une prog générale</div>' +
        (list.length ? list.map(function (pr) {
          return '<button type="button" class="av-pick" data-addp="' + pr.id + '" data-lbl="' + esc(pr.name) + '"><span class="athlete-avatar">' + esc(initials(pr.name)) + '</span>' + esc(pr.name) + '<i aria-hidden="true">+</i></button>';
        }).join('') : '<div class="av-empty">Toutes tes progs sont déjà suivies.</div>') + '</div>';
    }
    if (mode === 'ath') {
      return '<div class="av-box"><div class="av-box-t">Ajouter un athlète suivi</div>' +
        '<input type="search" class="av-search" id="av-ath-q" placeholder="Rechercher un athlète…" value="' + esc(athQ) + '" aria-label="Rechercher un athlète">' +
        '<div id="av-ath-res">' + athResults() + '</div></div>';
    }
    // Modifier la liste : renommer, ordre, retirer
    var row = function (i) {
      return '<div class="av-it"><span>' + esc(i.label) + '</span>' +
        '<button type="button" class="av-ib" data-ren="' + i.id + '" aria-label="Renommer ' + esc(i.label) + '">✎</button>' +
        '<button type="button" class="av-ib" data-up="' + i.id + '" aria-label="Monter">↑</button>' +
        '<button type="button" class="av-ib" data-down="' + i.id + '" aria-label="Descendre">↓</button>' +
        '<button type="button" class="av-ib" data-del="' + i.id + '" aria-label="Retirer ' + esc(i.label) + '">✕</button></div>';
    };
    var gen = items.filter(function (i) { return i.kind === 'general'; }), ind = items.filter(function (i) { return i.kind === 'indiv'; });
    return '<div class="av-box"><div class="av-box-t">Modifier la liste</div>' +
      (gen.length ? '<div class="av-sub">Progs générales</div>' + gen.map(row).join('') : '') +
      (ind.length ? '<div class="av-sub">Suivis individuels</div>' + ind.map(row).join('') : '') +
      (!items.length ? '<div class="av-empty">Aucune prog suivie.</div>' : '') + '</div>';
  }
  async function loadPickers() {
    try {
      if (mode === 'prog' && !progsCache) {
        var pr = await sb.from('programmes').select('id,name').order('name');
        progsCache = pr.data || []; render();
      }
      if (mode === 'ath' && !athCache) {
        var at = await sb.from('profiles').select('id,full_name').not('full_name', 'is', null).order('full_name').limit(2000);
        athCache = (at.data || []).filter(function (a) { return a.full_name; }); render();
        var q = document.getElementById('av-ath-q'); if (q) q.focus();
      }
    } catch (e) { console.error('[avancement] listes', e); }
  }

  async function addItem(kind, refId, label) {
    var same = items.filter(function (i) { return i.kind === kind; });
    var so = (same.length ? Math.max.apply(null, same.map(function (i) { return i.sort_order; })) : (kind === 'general' ? 0 : 10)) + 1;
    var r = await sb.from('prog_suivi_items').insert({ coach_id: uid(), kind: kind, ref_id: refId, label: label, sort_order: so });
    if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
    await loadItems(); render(); toastMsg('« ' + label + ' » ajouté');
  }

  async function fillPickers() {
    try {
      var pr = await sb.from('programmes').select('id,name').order('name');
      var sel = document.getElementById('av-add-prog');
      if (sel && pr.data) pr.data.filter(function (p) { return !items.some(function (i) { return i.ref_id === p.id; }); }).forEach(function (p) {
        var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o);
      });
      var at = await sb.from('profiles').select('id,full_name').order('full_name').limit(1000);
      var dl = document.getElementById('av-ath-list');
      if (dl && at.data) at.data.filter(function (a) { return a.full_name && !items.some(function (i) { return i.ref_id === a.id; }); }).forEach(function (a) {
        var o = document.createElement('option'); o.value = a.full_name; o.dataset.id = a.id; dl.appendChild(o);
      });
    } catch (e) { console.error('[avancement] listes', e); }
  }

  async function open(y) {
    year = y || year || (targetWeek().year in YEARS ? targetWeek().year : 2026);
    loading = true; render();
    try {
      await loadItems();
      await loadStatus(year);
    } catch (e) { console.error('[avancement]', e); }
    loading = false; render();
  }

  /* ---------- onglet admin (bouton caché + panneau, piloté par le menu admin) ---------- */
  function ensureTab() {
    var page = document.getElementById('page-admin'), bar = page && page.querySelector('.admin-tabs');
    if (!bar) return;
    var b = document.getElementById(BTN_ID);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.className = 'admin-tab-btn'; b.id = BTN_ID; b.textContent = 'Avancement';
      b.addEventListener('click', function () {
        document.querySelectorAll('.admin-tab-btn').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('#page-admin .admin-panel').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active'); panel().classList.add('active');
        open();
      });
      bar.appendChild(b);
    }
    var show = allowed();
    if ((b.style.display === 'none') === show) b.style.display = show ? '' : 'none';
    if (!panel()) { var p = document.createElement('div'); p.className = 'admin-panel'; p.id = PANEL_ID; page.appendChild(p); }
  }

  // Ouverture depuis la notification du dimanche (/?admin=avancement)
  window.openAvancement = function () {
    var tries = 0;
    (function wait() {
      if (allowed() && document.getElementById(BTN_ID)) {
        if (typeof goPage === 'function') goPage('admin');
        setTimeout(function () { var b = document.getElementById(BTN_ID); if (b) b.click(); }, 300);
        return;
      }
      if (++tries < 40) setTimeout(wait, 500);
    })();
  };

  function init() {
    ensureTab();
    setInterval(ensureTab, 1500);
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('admin') === 'avancement') {
        q.delete('admin'); var s = q.toString();
        history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        window.openAvancement();
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
