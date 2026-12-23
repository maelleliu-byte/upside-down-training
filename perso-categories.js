/* =====================================================================
   CATÉGORIES DE SUIVI INDIVIDUEL — Admin › Suivi individuel › Espaces perso
   Le staff crée ses propres catégories (Personnalisé, Semi personnalisé,
   CrossFit, Endurance…) et range chaque athlète dans une catégorie.
   Tables : perso_categories, perso_athlete_categories (partagées par le
   staff du studio). La liste (wellness.js) s'en sert pour les sections
   et les filtres.
   ===================================================================== */
(function () {
  var COLORS = ['#2dd4bf', '#47c8ff', '#e8ff47', '#ff8c47', '#ff4747', '#c847ff', '#47ff8c', '#ffffff'];
  var PC = window.persoCats = { list: [], map: {}, loaded: false };

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function studio() { try { return (currentProfile && currentProfile.studio_id) || null; } catch (e) { return null; } }
  function rerender() { if (typeof renderPersoAthletes === 'function') renderPersoAthletes(); }

  function css() {
    if (document.getElementById('pcat-css')) return;
    var s = document.createElement('style'); s.id = 'pcat-css';
    s.textContent = [
      '.perso-cat-tag{display:inline-flex;align-items:center;gap:5px;margin-top:5px;padding:2px 8px;border-radius:9px;font-size:10.5px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;border:1px solid var(--c,var(--border2));color:var(--c,var(--muted));background:transparent;cursor:pointer;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.perso-cat-tag.none{border-style:dashed;color:var(--muted);border-color:var(--border2);font-weight:600;text-transform:none;letter-spacing:0}',
      '.perso-cat-tag i{width:7px;height:7px;border-radius:50%;background:var(--c);flex-shrink:0}',
      '.perso-chip.cat i{width:8px;height:8px;border-radius:50%;background:var(--c);display:inline-block}',
      '.perso-chip.cat.on{background:var(--c);border-color:var(--c);color:#000}',
      '.perso-chip.cat.on i{background:#000}',
      '.perso-chip.gear{padding:6px 11px;background:transparent;border:1px dashed var(--accent);color:var(--accent)}',
      '.perso-chip.gear:hover{background:var(--accent);color:#000}',
      '.pcat-mv{display:flex;flex-direction:column;gap:2px;flex-shrink:0}',
      '.pcat-mv button{background:var(--card2);border:1px solid var(--border2);color:var(--text2);border-radius:6px;width:26px;height:15px;font-size:9px;line-height:1;cursor:pointer;padding:0}',
      '.pcat-mv button:disabled{opacity:.25;cursor:default}',
      '.perso-sec-bar.cat .perso-sec-lb{color:var(--c)}',
      '.perso-sec-ic.cat{width:9px;height:9px;border-radius:50%;background:var(--c)}',
      '.pcat-ov{position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:400;display:flex;align-items:flex-end;justify-content:center}',
      '.pcat-box{width:100%;max-width:480px;max-height:85vh;overflow:auto;background:var(--card);border:1px solid var(--border2);border-radius:16px 16px 0 0;padding:18px 16px 22px;position:relative}',
      '@media(min-width:700px){.pcat-ov{align-items:center}.pcat-box{border-radius:16px}}',
      '.pcat-x{position:absolute;top:8px;right:12px;background:none;border:none;color:var(--muted);font-size:24px;cursor:pointer;padding:4px 6px;line-height:1}',
      '.pcat-t{font-family:"Bebas Neue",sans-serif;font-size:22px;letter-spacing:1px;margin-bottom:4px}',
      '.pcat-sub{font-size:12px;color:var(--muted);margin-bottom:14px}',
      '.pcat-opt{display:flex;align-items:center;gap:10px;width:100%;padding:11px 12px;margin-bottom:6px;border-radius:10px;border:1px solid var(--border);background:var(--card2);color:var(--text);font-size:14px;font-weight:600;cursor:pointer;text-align:left}',
      '.pcat-opt.on{border-color:var(--c,var(--accent));box-shadow:inset 0 0 0 1px var(--c,var(--accent))}',
      '.pcat-opt i{width:10px;height:10px;border-radius:50%;background:var(--c,var(--muted));flex-shrink:0}',
      '.pcat-row{display:flex;align-items:center;gap:8px;margin-bottom:8px}',
      '.pcat-row input[type=text]{flex:1;min-width:0;padding:9px 10px;border-radius:9px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font-size:14px}',
      '.pcat-sw{display:flex;gap:4px;flex-wrap:wrap}',
      '.pcat-sw button{width:20px;height:20px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}',
      '.pcat-sw button.on{border-color:var(--text)}',
      '.pcat-del{background:none;border:1px solid var(--border2);color:var(--muted);border-radius:8px;width:32px;height:32px;cursor:pointer;flex-shrink:0}',
      '.pcat-del:hover{color:#ff4747;border-color:#ff4747}',
      '.pcat-btn{width:100%;padding:11px;border-radius:10px;border:none;background:var(--accent);color:#000;font-weight:700;font-size:14px;cursor:pointer;margin-top:6px}',
      '.pcat-btn.sec{background:var(--card2);color:var(--text2);border:1px solid var(--border2)}',
      '.pcat-edit{border-top:1px solid var(--border);padding-top:12px;margin-top:10px}'
    ].join('\n');
    document.head.appendChild(s);
  }

  PC.load = async function () {
    css();
    try {
      var q = sb.from('perso_categories').select('id,name,color,sort').order('sort').order('name');
      var st = studio(); q = st ? q.eq('studio_id', st) : q.is('studio_id', null);
      var r1 = await q;
      PC.list = (r1 && r1.data) || [];
      var r2 = await sb.from('perso_athlete_categories').select('athlete_id,category_id');
      PC.map = {};
      var ids = {}; PC.list.forEach(function (c) { ids[c.id] = 1; });
      ((r2 && r2.data) || []).forEach(function (r) { if (ids[r.category_id]) PC.map[r.athlete_id] = r.category_id; });
    } catch (e) { PC.list = []; PC.map = {}; }
    PC.loaded = true;
  };
  PC.of = function (athleteId) {
    var id = PC.map[athleteId]; if (!id) return null;
    for (var i = 0; i < PC.list.length; i++) if (PC.list[i].id === id) return PC.list[i];
    return null;
  };

  /* Pastille catégorie sur la carte athlète (clic = changer de catégorie) */
  PC.tagHTML = function (a) {
    var c = PC.of(a.id);
    if (c) return '<span class="perso-cat-tag" style="--c:' + esc(c.color) + '" onclick="persoCatPick(\'' + a.id + '\',event)"><i></i>' + esc(c.name) + '</span>';
    return '<span class="perso-cat-tag none" onclick="persoCatPick(\'' + a.id + '\',event)">+ catégorie</span>';
  };

  function overlay(html) {
    close();
    var ov = document.createElement('div'); ov.className = 'pcat-ov'; ov.id = 'pcat-ov';
    ov.innerHTML = '<div class="pcat-box" onclick="event.stopPropagation()"><button class="pcat-x" onclick="persoCatClose()" aria-label="Fermer">×</button>' + html + '</div>';
    ov.addEventListener('click', close);
    document.body.appendChild(ov);
    return ov;
  }
  function close() { var o = document.getElementById('pcat-ov'); if (o) o.remove(); }
  window.persoCatClose = close;

  /* Choisir la catégorie d'un athlète */
  window.persoCatPick = function (athleteId, ev) {
    if (ev) { ev.stopPropagation(); ev.preventDefault(); }
    css();
    var a = ((typeof persoAthletesCache !== 'undefined' && persoAthletesCache) || []).find(function (x) { return x.id === athleteId; }) || {};
    var cur = PC.map[athleteId] || '';
    var opts = PC.list.map(function (c) {
      return '<button class="pcat-opt' + (cur === c.id ? ' on' : '') + '" style="--c:' + esc(c.color) + '" onclick="persoCatSet(\'' + athleteId + '\',\'' + c.id + '\')"><i></i>' + esc(c.name) + '</button>';
    }).join('');
    overlay('<div class="pcat-t">Catégorie de suivi</div><div class="pcat-sub">' + esc(a.full_name || '') + '</div>' +
      (opts || '<div class="pcat-sub">Aucune catégorie pour l\'instant : créez-en une.</div>') +
      (cur ? '<button class="pcat-opt" onclick="persoCatSet(\'' + athleteId + '\',\'\')"><i></i>Aucune catégorie</button>' : '') +
      '<button class="pcat-btn sec" onclick="persoCatManage()">Gérer les catégories</button>');
  };

  window.persoCatSet = async function (athleteId, catId) {
    var prev = PC.map[athleteId];
    if (catId) PC.map[athleteId] = catId; else delete PC.map[athleteId];
    close(); rerender();
    var res = catId
      ? await sb.from('perso_athlete_categories').upsert({ athlete_id: athleteId, category_id: catId, updated_at: new Date().toISOString() }, { onConflict: 'athlete_id' })
      : await sb.from('perso_athlete_categories').delete().eq('athlete_id', athleteId);
    if (res && res.error) {
      if (prev) PC.map[athleteId] = prev; else delete PC.map[athleteId];
      rerender(); toast('❌ ' + res.error.message); return;
    }
    toast(catId ? '🏷 Catégorie enregistrée' : 'Catégorie retirée');
  };

  /* Gérer les catégories : créer, renommer, couleur, supprimer */
  var editColor = COLORS[0];
  function swatches(sel, onPick) {
    return '<div class="pcat-sw">' + COLORS.map(function (c) {
      return '<button type="button" class="' + (c === sel ? 'on' : '') + '" style="background:' + c + '" onclick="' + onPick + '(\'' + c + '\')" aria-label="Couleur ' + c + '"></button>';
    }).join('') + '</div>';
  }
  window.persoCatManage = function () {
    css();
    var counts = {}; Object.keys(PC.map).forEach(function (k) { counts[PC.map[k]] = (counts[PC.map[k]] || 0) + 1; });
    var rows = PC.list.map(function (c, i) {
      return '<div class="pcat-row" data-id="' + c.id + '">' +
        '<div class="pcat-mv"><button ' + (i ? '' : 'disabled ') + 'onclick="persoCatMove(\'' + c.id + '\',-1)" aria-label="Monter">▲</button><button ' + (i < PC.list.length - 1 ? '' : 'disabled ') + 'onclick="persoCatMove(\'' + c.id + '\',1)" aria-label="Descendre">▼</button></div>' +
        '<input type="text" maxlength="40" value="' + esc(c.name) + '" onchange="persoCatRename(\'' + c.id + '\',this.value)" aria-label="Nom de la catégorie">' +
        swatches(c.color, 'persoCatColor_' + c.id.replace(/-/g, '')) +
        '<button class="pcat-del" title="Supprimer' + (counts[c.id] ? ' (' + counts[c.id] + ' athlète' + (counts[c.id] > 1 ? 's' : '') + ')' : '') + '" onclick="persoCatDelete(\'' + c.id + '\')">🗑</button></div>';
    }).join('');
    PC.list.forEach(function (c) {
      window['persoCatColor_' + c.id.replace(/-/g, '')] = function (col) { persoCatUpdate(c.id, { color: col }); };
    });
    overlay('<div class="pcat-t">Catégories de suivi</div><div class="pcat-sub">Classez vos suivis individuels par type. Les flèches changent l\'ordre des filtres et des sections. Les catégories sont partagées avec le staff.</div>' +
      (rows || '<div class="pcat-sub">Aucune catégorie.</div>') +
      '<div class="pcat-edit"><div class="pcat-row"><input type="text" id="pcat-new" maxlength="40" placeholder="Nouvelle catégorie (ex. Endurance)" onkeydown="if(event.key===\'Enter\')persoCatAdd()"></div>' +
      '<div class="pcat-row">' + swatches(editColor, 'persoCatNewColor') + '</div>' +
      '<button class="pcat-btn" onclick="persoCatAdd()">Ajouter la catégorie</button></div>');
  };
  window.persoCatNewColor = function (c) { editColor = c; persoCatManage(); setTimeout(function () { var i = document.getElementById('pcat-new'); if (i) i.focus(); }, 0); };

  window.persoCatAdd = async function () {
    var inp = document.getElementById('pcat-new'); var name = (inp && inp.value || '').trim();
    if (!name) { if (inp) inp.focus(); return; }
    var sort = PC.list.reduce(function (m, c) { return Math.max(m, c.sort || 0); }, 0) + 1;
    var res = await sb.from('perso_categories').insert({ name: name, color: editColor, sort: sort, studio_id: studio() }).select('id,name,color,sort').single();
    if (res.error) { toast('❌ ' + res.error.message); return; }
    PC.list.push(res.data);
    editColor = COLORS[(COLORS.indexOf(editColor) + 1) % COLORS.length];
    persoCatManage(); rerender();
  };
  /* Ordre des catégories (filtres + sections) */
  window.persoCatMove = async function (id, dir) {
    var i = PC.list.findIndex(function (x) { return x.id === id; }), j = i + dir;
    if (i < 0 || j < 0 || j >= PC.list.length) return;
    var t = PC.list[i]; PC.list[i] = PC.list[j]; PC.list[j] = t;
    var ups = [];
    PC.list.forEach(function (c, k) { if (c.sort !== k + 1) { c.sort = k + 1; ups.push(sb.from('perso_categories').update({ sort: k + 1 }).eq('id', c.id)); } });
    persoCatManage(); rerender();
    var res = await Promise.all(ups);
    var err = res.find(function (r) { return r && r.error; });
    if (err) toast('❌ ' + err.error.message);
  };
  window.persoCatRename = function (id, v) { v = String(v || '').trim(); if (v) persoCatUpdate(id, { name: v }); };
  window.persoCatUpdate = async function (id, patch) {
    var c = PC.list.find(function (x) { return x.id === id; }); if (!c) return;
    var old = { name: c.name, color: c.color };
    Object.assign(c, patch);
    if (patch.color) persoCatManage();
    rerender();
    var res = await sb.from('perso_categories').update(patch).eq('id', id);
    if (res.error) { Object.assign(c, old); rerender(); toast('❌ ' + res.error.message); }
  };
  window.persoCatDelete = async function (id) {
    var c = PC.list.find(function (x) { return x.id === id; }); if (!c) return;
    var n = Object.keys(PC.map).filter(function (k) { return PC.map[k] === id; }).length;
    if (!confirm('Supprimer la catégorie « ' + c.name + ' » ?' + (n ? '\n' + n + ' athlète' + (n > 1 ? 's' : '') + ' repasse' + (n > 1 ? 'nt' : '') + ' sans catégorie.' : ''))) return;
    var res = await sb.from('perso_categories').delete().eq('id', id);
    if (res.error) { toast('❌ ' + res.error.message); return; }
    PC.list = PC.list.filter(function (x) { return x.id !== id; });
    Object.keys(PC.map).forEach(function (k) { if (PC.map[k] === id) delete PC.map[k]; });
    if (typeof persoChip !== 'undefined' && persoChip === 'cat:' + id) { try { setPersoChip('all'); } catch (e) {} }
    persoCatManage(); rerender();
  };
})();
