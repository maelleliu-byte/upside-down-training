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
    todo:  { label: 'À faire',  color: '#E5483B', ink: '#F6F4E8' },
    doing: { label: 'En cours', color: '#E8C21C', ink: '#161616' },
    done:  { label: 'Faite',    color: '#22B35E', ink: '#F6F4E8' },
    skip:  { label: 'Pas cette semaine', color: 'rgba(246,244,232,.16)', ink: 'rgba(246,244,232,.7)' }
  };
  var NEXT = { todo: 'doing', doing: 'done', done: 'skip', skip: 'todo' };
  var MOIS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

  var items = [], status = {}, year = null, loading = false, manage = false, loadedYear = null;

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
  // Charte UPSIDE v2 « gris » (CHARTE-VISUELLE.md) : cartes sombres, crème, titres Anton, accent du thème
  var X = '#' + PANEL_ID;
  var CSS = [
    '@font-face{font-family:"Anton";src:url(/fonts/anton-latin-400-normal.woff2) format("woff2");font-weight:400;font-display:swap}',
    '@font-face{font-family:"Space Grotesk";src:url(/fonts/space-grotesk-latin-500-normal.woff2) format("woff2");font-weight:500;font-display:swap}',
    '@font-face{font-family:"Space Grotesk";src:url(/fonts/space-grotesk-latin-700-normal.woff2) format("woff2");font-weight:700;font-display:swap}',
    X + '{--av-cr:#F6F4E8;--av-cr2:rgba(246,244,232,.68);--av-card:rgba(0,0,0,.34);--av-line:rgba(246,244,232,.10);color:var(--av-cr);font-family:"Space Grotesk","Inter",sans-serif}',
    X + ' .av-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}',
    X + ' .av-over{font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:11px;letter-spacing:.28em;text-transform:uppercase;color:var(--accent);margin-bottom:6px}',
    X + ' .av-title{font-family:"Anton",sans-serif;font-weight:400;font-size:40px;line-height:1;text-transform:uppercase;transform:skewX(-9deg);transform-origin:left bottom;color:var(--av-cr)}',
    X + ' .av-tbar{width:120px;height:6px;border-radius:3px;background:var(--accent);margin-top:10px}',
    X + ' .av-years{display:flex;gap:6px}',
    X + ' .av-y{min-height:42px;padding:0 18px;border-radius:999px;border:1px solid var(--av-line);background:var(--av-card);color:var(--av-cr);font-family:"Anton",sans-serif;font-size:18px;letter-spacing:.04em;cursor:pointer}',
    X + ' .av-y.on{background:var(--accent);border-color:var(--accent);color:#fff}',
    X + ' .av-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--av-cr2);margin-bottom:14px}',
    X + ' .av-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}',
    X + ' .av-focus{background:var(--av-card);border:1px solid var(--av-line);border-radius:16px;padding:16px 18px;margin-bottom:16px;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
    X + ' .av-focus-t{font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:var(--accent);margin-bottom:6px}',
    X + ' .av-focus-n{font-family:"Anton",sans-serif;font-size:44px;line-height:1;text-transform:uppercase;transform:skewX(-9deg);transform-origin:left bottom;display:inline-block}',
    X + ' .av-focus-l{font-size:13px;color:var(--av-cr2);margin-top:4px}',
    X + ' .av-bar{height:8px;border-radius:4px;background:rgba(246,244,232,.08);overflow:hidden;margin-top:12px;display:flex}',
    X + ' .av-bar span{height:100%}',
    /* tableau (ordi) */
    X + ' .av-table-wrap{overflow-x:auto;border:1px solid var(--av-line);border-radius:16px;background:var(--av-card);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
    X + ' table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}',
    X + ' th,' + X + ' td{padding:7px 6px;text-align:center;border-bottom:1px solid var(--av-line);white-space:nowrap}',
    X + ' tr:last-child td{border-bottom:none}',
    X + ' th{font-family:"Space Grotesk",sans-serif;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--av-cr2);font-weight:700;position:sticky;top:0;background:rgba(16,16,16,.96)}',
    X + ' th.av-sep,' + X + ' td.av-sep{border-left:1px solid rgba(246,244,232,.18)}',
    X + ' td.av-wk{text-align:left;padding-left:14px}',
    X + ' td.av-wk b{font-family:"Anton",sans-serif;font-weight:400;font-size:19px;letter-spacing:.02em;display:inline-block;transform:skewX(-9deg)}',
    X + ' td.av-wk em{font-style:normal;font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent);margin-left:8px}',
    X + ' td.av-wk small{display:block;color:var(--av-cr2);font-size:11px}',
    X + ' tr.av-target td{background:color-mix(in srgb,var(--accent) 10%,transparent)}',
    X + ' .av-cell{width:34px;height:34px;border-radius:10px;border:none;cursor:pointer;transition:transform .1s}',
    X + ' .av-cell:active{transform:scale(.9)}',
    X + ' td.av-cnt{font-family:"Anton",sans-serif;font-size:17px;color:var(--av-cr)}',
    /* cartes (téléphone) */
    X + ' .av-cards{display:none;flex-direction:column;gap:12px}',
    X + ' .av-card{background:var(--av-card);border:1px solid var(--av-line);border-radius:16px;padding:14px;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
    X + ' .av-card.av-target{border-color:color-mix(in srgb,var(--accent) 70%,transparent)}',
    X + ' .av-card-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}',
    X + ' .av-card-h b{font-family:"Anton",sans-serif;font-size:24px;font-weight:400;display:inline-block;transform:skewX(-9deg)}',
    X + ' .av-card-h em{font-style:normal;font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent);margin-left:6px}',
    X + ' .av-card-h span{font-size:12px;color:var(--av-cr2)}',
    X + ' .av-grp{font-family:"Space Grotesk",sans-serif;font-size:10px;letter-spacing:.24em;color:var(--av-cr2);font-weight:700;margin:10px 0 6px}',
    X + ' .av-chips{display:flex;flex-wrap:wrap;gap:6px}',
    X + ' .av-chip{min-height:38px;padding:0 13px;border-radius:999px;border:none;font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:13px;cursor:pointer}',
    '@media(max-width:899px){' + X + ' .av-table-wrap{display:none}' + X + ' .av-cards{display:flex}' + X + ' .av-title{font-size:34px}}',
    /* gestion de la liste */
    X + ' .av-manage{margin-top:18px}',
    X + ' .av-lnk{min-height:42px;padding:0 16px;border-radius:12px;border:1px solid var(--av-line);background:var(--av-card);color:var(--av-cr);font-family:"Space Grotesk",sans-serif;font-weight:700;cursor:pointer}',
    X + ' .av-it{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--av-line);border-radius:12px;margin-bottom:6px;background:var(--av-card)}',
    X + ' .av-it span{flex:1;font-weight:700}',
    X + ' .av-it em{font-style:normal;font-size:11px;color:var(--av-cr2);font-weight:500}',
    X + ' .av-ib{width:38px;height:38px;border-radius:10px;border:1px solid var(--av-line);background:rgba(246,244,232,.06);color:var(--av-cr);cursor:pointer}',
    X + ' .av-add{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
    X + ' .av-add select,' + X + ' .av-add input{min-height:42px;border-radius:12px;border:none;background:#F6F4E8;color:#161616;padding:0 12px;font:500 14px "Space Grotesk",sans-serif}'
  ].join('\n');

  function panel() { return document.getElementById(PANEL_ID); }
  function toastMsg(m) { if (typeof toast === 'function') toast(m); }

  function weeksList() {
    var cfg = YEARS[year] || { from: 1 }, n = weeksIn(year), out = [];
    for (var w = cfg.from; w <= n; w++) out.push(w);
    return out;
  }

  function render() {
    var p = panel(); if (!p) return;
    if (!document.getElementById('av-css')) { var st = document.createElement('style'); st.id = 'av-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (loading) { p.innerHTML = '<div class="spinner"></div>'; return; }
    var tw = targetWeek(), cw = currentWeek();
    var gen = items.filter(function (i) { return i.kind === 'general'; }), ind = items.filter(function (i) { return i.kind === 'indiv'; });
    var weeks = weeksList();
    var h = '<div class="av-head"><div><div class="av-over">Programmation</div><div class="av-title">Avancement</div><div class="av-tbar"></div></div><div class="av-years">' +
      Object.keys(YEARS).map(function (y) { return '<button type="button" class="av-y' + (+y === year ? ' on' : '') + '" data-y="' + y + '">' + y + '</button>'; }).join('') + '</div></div>';
    h += '<div class="av-legend">' + ['todo', 'doing', 'done', 'skip'].map(function (k) { return '<span><i style="background:' + ST[k].color + '"></i>' + ST[k].label + '</span>'; }).join('') + '<span>Touche une case pour changer</span></div>';

    // Encadré : semaine à programmer
    if (tw.year === year && items.length) {
      var c = { todo: 0, doing: 0, done: 0, skip: 0 };
      items.forEach(function (i) { c[get(i.id, tw.week)]++; });
      var tot = items.length - c.skip, m = mondayOf(year, tw.week), s = new Date(m); s.setUTCDate(m.getUTCDate() + 6);
      h += '<div class="av-focus"><div class="av-focus-t">SEMAINE À PROGRAMMER · S' + tw.week + ' · ' + fmt(m) + ' → ' + fmt(s) + '</div>' +
        '<div class="av-focus-n">' + c.done + ' / ' + tot + '</div>' +
        '<div class="av-focus-l">progs faites' + (c.doing ? ' · ' + c.doing + ' en cours' : '') + (c.todo ? ' · ' + c.todo + ' à faire' : '') + '</div>' +
        '<div class="av-bar">' + ['done', 'doing', 'todo'].map(function (k) { return tot ? '<span style="width:' + (c[k] / tot * 100) + '%;background:' + ST[k].color + '"></span>' : ''; }).join('') + '</div></div>';
    }

    if (!items.length) {
      h += '<p style="color:var(--text2)">Aucune prog suivie. Ajoute-en avec « Gérer la liste ».</p>';
    } else {
      // Tableau (ordi)
      h += '<div class="av-table-wrap"><table><thead><tr><th style="text-align:left;padding-left:12px">Semaine</th>' +
        gen.map(function (i) { return '<th>' + esc(i.label) + '</th>'; }).join('') +
        ind.map(function (i, k) { return '<th' + (k === 0 ? ' class="av-sep"' : '') + '>' + esc(i.label) + '</th>'; }).join('') +
        '<th class="av-sep">Faites</th></tr></thead><tbody>';
      weeks.forEach(function (w) {
        var m = mondayOf(year, w), s = new Date(m); s.setUTCDate(m.getUTCDate() + 6);
        var isT = tw.year === year && tw.week === w, isC = cw.year === year && cw.week === w;
        var done = 0, tot = 0;
        h += '<tr class="' + (isT ? 'av-target' : '') + '" data-w="' + w + '"><td class="av-wk"><b>S' + w + '</b>' + (isT ? '<em>à programmer</em>' : isC ? '<em>en cours</em>' : '') + '<small>' + fmt(m) + ' → ' + fmt(s) + '</small></td>';
        gen.concat(ind).forEach(function (i, k) {
          var v = get(i.id, w); if (v !== 'skip') { tot++; if (v === 'done') done++; }
          h += '<td' + (k === gen.length ? ' class="av-sep"' : '') + '><button type="button" class="av-cell" data-i="' + i.id + '" data-w="' + w + '" style="background:' + ST[v].color + '" aria-label="' + esc(i.label) + ' S' + w + ' : ' + ST[v].label + '" title="' + ST[v].label + '"></button></td>';
        });
        h += '<td class="av-sep av-cnt">' + done + '/' + tot + '</td></tr>';
      });
      h += '</tbody></table></div>';

      // Cartes (téléphone)
      h += '<div class="av-cards">';
      weeks.forEach(function (w) {
        var m = mondayOf(year, w), s = new Date(m); s.setUTCDate(m.getUTCDate() + 6);
        var isT = tw.year === year && tw.week === w, isC = cw.year === year && cw.week === w, done = 0, tot = 0;
        items.forEach(function (i) { var v = get(i.id, w); if (v !== 'skip') { tot++; if (v === 'done') done++; } });
        var chips = function (list) {
          return '<div class="av-chips">' + list.map(function (i) {
            var v = get(i.id, w);
            return '<button type="button" class="av-chip" data-i="' + i.id + '" data-w="' + w + '" style="background:' + ST[v].color + ';color:' + ST[v].ink + '" aria-label="' + esc(i.label) + ' : ' + ST[v].label + '">' + esc(i.label) + '</button>';
          }).join('') + '</div>';
        };
        h += '<div class="av-card' + (isT ? ' av-target' : '') + '" data-w="' + w + '"><div class="av-card-h"><div><b>S' + w + '</b>' + (isT ? '<em>à programmer</em>' : isC ? '<em>en cours</em>' : '') + '</div><span>' + fmt(m) + ' → ' + fmt(s) + ' · ' + done + '/' + tot + '</span></div>' +
          (gen.length ? '<div class="av-grp">PROGS GÉNÉRALES</div>' + chips(gen) : '') +
          (ind.length ? '<div class="av-grp">SUIVIS INDIVIDUELS</div>' + chips(ind) : '') + '</div>';
      });
      h += '</div>';
    }

    // Gestion de la liste
    h += '<div class="av-manage"><button type="button" class="av-lnk" id="av-manage-btn">' + (manage ? 'Fermer' : 'Gérer la liste') + '</button>';
    if (manage) {
      h += '<div style="margin-top:12px">' + items.map(function (i, k) {
        return '<div class="av-it"><span>' + esc(i.label) + ' <em>' + (i.kind === 'general' ? 'générale' : 'individuelle') + '</em></span>' +
          '<button type="button" class="av-ib" data-up="' + i.id + '" aria-label="Monter">↑</button>' +
          '<button type="button" class="av-ib" data-down="' + i.id + '" aria-label="Descendre">↓</button>' +
          '<button type="button" class="av-ib" data-del="' + i.id + '" aria-label="Retirer">✕</button></div>';
      }).join('') + '</div>' +
        '<div class="av-add"><select id="av-add-prog" aria-label="Ajouter une prog générale"><option value="">+ Prog générale…</option></select>' +
        '<input id="av-add-ath" list="av-ath-list" placeholder="+ Athlète suivi (nom)…" aria-label="Ajouter un athlète"><datalist id="av-ath-list"></datalist>' +
        '<button type="button" class="av-lnk" id="av-add-ath-btn">Ajouter</button></div>';
    }
    h += '</div>';
    p.innerHTML = h;
    bind(p);
    if (manage) fillPickers();
    var tgt = p.querySelector('.av-card.av-target');
    if (tgt && window.innerWidth < 900 && !p.dataset.scrolled) { p.dataset.scrolled = '1'; tgt.scrollIntoView({ block: 'center' }); }
  }

  function bind(p) {
    p.querySelectorAll('.av-y').forEach(function (b) { b.onclick = function () { open(+b.dataset.y); }; });
    p.querySelectorAll('[data-i][data-w]').forEach(function (b) {
      b.onclick = async function () {
        var cur = get(b.dataset.i, +b.dataset.w), nx = NEXT[cur];
        await setStatus(b.dataset.i, +b.dataset.w, nx);
        render();
      };
    });
    var mb = document.getElementById('av-manage-btn'); if (mb) mb.onclick = function () { manage = !manage; render(); };
    p.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = async function () {
        var it = items.find(function (i) { return i.id === b.dataset.del; });
        if (!it || !confirm('Retirer « ' + it.label + ' » du suivi ? (l’historique est conservé)')) return;
        await sb.from('prog_suivi_items').update({ active: false }).eq('id', it.id);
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
    var sel = document.getElementById('av-add-prog');
    if (sel) sel.onchange = async function () {
      var o = sel.options[sel.selectedIndex]; if (!sel.value) return;
      await addItem('general', sel.value, o.textContent);
    };
    var ab = document.getElementById('av-add-ath-btn');
    if (ab) ab.onclick = async function () {
      var v = (document.getElementById('av-add-ath').value || '').trim(); if (!v) return;
      var opt = Array.prototype.find.call(document.querySelectorAll('#av-ath-list option'), function (o) { return o.value === v; });
      if (!opt) { toastMsg('Choisis un athlète dans la liste'); return; }
      await addItem('indiv', opt.dataset.id, v);
    };
  }

  async function addItem(kind, refId, label) {
    var same = items.filter(function (i) { return i.kind === kind; });
    var so = (same.length ? Math.max.apply(null, same.map(function (i) { return i.sort_order; })) : (kind === 'general' ? 0 : 10)) + 1;
    var r = await sb.from('prog_suivi_items').insert({ coach_id: uid(), kind: kind, ref_id: refId, label: label, sort_order: so });
    if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
    await loadItems(); render();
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
