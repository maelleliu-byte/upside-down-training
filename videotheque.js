/* ============================================================
   VIDÉOTHÈQUE : vidéos rangées par type et sous-type
   - Types : table video_categories (parent_id null), sous-types : parent_id = type.
     Types communs (studio_id null) + types propres à un studio.
   - movement_videos.cat_id / subcat_id. « À classer » = sans type.
   - Athlète : recherche, onglets de types, sous-types, lecture.
   - Admin : glisser une vidéo sur un type / sous-type (ordi),
     bouton « Déplacer » (téléphone), + type, + sous-type, renommer, supprimer.
   Remplace l'affichage de la page Vidéos (renderVideosAthlete).
   ============================================================ */
(function () {
  if (window.__videotheque) return;
  window.__videotheque = true;

  var S = { host: 'videos-athlete-list', cats: null, type: 'all', sub: 'all', q: '', playing: null, moving: null };
  var UNSORTED = '__none__';

  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function prof() { return typeof currentProfile !== 'undefined' ? currentProfile : null; }
  function isAdmin() { var p = prof(); return !!(p && (p.role === 'admin' || p.role === 'coach')); }
  function sid() { try { return typeof getStudioId === 'function' ? getStudioId() : null; } catch (e) { return null; } }
  function toastMsg(m) { if (typeof showToast === 'function') showToast(m); else if (typeof toast === 'function') toast(m); }
  function ytId(u) { var m = String(u || '').match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/); return m ? m[1] : null; }
  function vids() { return (typeof allVideos !== 'undefined' && allVideos) ? allVideos : []; }

  function css() {
    if ($('vt-css')) return;
    var st = document.createElement('style'); st.id = 'vt-css';
    st.textContent = [
      '#video-cats,#page-videos .pr-search{display:none!important}',
      '.vt-q{width:100%;box-sizing:border-box;background:var(--card);border:1px solid var(--border2);color:var(--text);border-radius:12px;height:44px;padding:0 14px;font:15px "DM Sans",sans-serif}',
      '.vt{display:flex;flex-direction:column;gap:12px;padding-bottom:24px}',
      '.vt-wrap{display:flex;flex-direction:column;gap:12px}',
      '@media(min-width:900px){.vt-wrap{display:grid;grid-template-columns:220px minmax(0,1fr);align-items:start}.vt-types{flex-direction:column;overflow:visible;position:sticky;top:12px}}',
      '.vt-types{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}',
      '.vt-ty{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:40px;padding:0 12px;border-radius:11px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:600 13.5px "DM Sans",sans-serif;cursor:pointer;text-align:left}',
      '.vt-ty b{font-size:12px;color:var(--muted);font-weight:700}',
      '.vt-ty.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent)}',
      '.vt-ty.on b{color:var(--accent)}',
      '.vt-ty.none{border-style:dashed}',
      '.vt-ty.over,.vt-sub.over{outline:2px dashed var(--accent);outline-offset:2px}',
      '.vt-ty.add{color:var(--muted);border-style:dashed;justify-content:center}',
      '.vt-subs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
      '.vt-sub{min-height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--border2);background:transparent;color:var(--muted);font:600 12.5px "DM Sans",sans-serif;cursor:pointer}',
      '.vt-sub.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
      '.vt-sub.tool{border-style:dashed}',
      '.vt-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}',
      '.vt-head h3{margin:0;font:400 22px "Bebas Neue",sans-serif;letter-spacing:1.5px;color:var(--text)}',
      '.vt-head span{font-size:12px;color:var(--muted)}',
      '.vt-head .vt-mg{margin-left:auto}',
      '.vt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}',
      '.vt-card{background:var(--card);border:1px solid var(--border);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}',
      '.vt-card.drag{opacity:.45}',
      '.vt-th{position:relative;aspect-ratio:16/9;background:#111;cursor:pointer;border:0;padding:0;width:100%;display:block}',
      '.vt-th img{width:100%;height:100%;object-fit:cover;display:block}',
      '.vt-th .pl{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}',
      '.vt-th .pl span{width:46px;height:46px;border-radius:50%;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center}',
      '.vt-th .pl svg{width:20px;height:20px;fill:#fff;margin-left:3px}',
      '.vt-th iframe{width:100%;height:100%;border:0;display:block}',
      '.vt-b{padding:9px 11px;display:flex;flex-direction:column;gap:4px}',
      '.vt-t{font:700 13.5px "DM Sans",sans-serif;color:var(--text);line-height:1.3}',
      '.vt-m{font-size:11.5px;color:var(--muted)}',
      '.vt-acts{display:flex;gap:6px;margin-top:4px}',
      '.vt-a{min-height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font:600 12px "DM Sans",sans-serif;cursor:pointer}',
      '.vt-empty{padding:28px 10px;text-align:center;color:var(--muted);font-size:13px}',
      '.vt-mv{position:fixed;inset:0;z-index:460;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}',
      '@media(min-width:700px){.vt-mv{align-items:center}}',
      '.vt-mv-b{width:100%;max-width:460px;max-height:80vh;overflow:auto;background:var(--dark);border:1px solid var(--border2);border-radius:18px 18px 0 0;padding:16px;display:flex;flex-direction:column;gap:6px}',
      '@media(min-width:700px){.vt-mv-b{border-radius:18px}}',
      '.vt-mv-b h4{margin:0 0 6px;font:400 20px "Bebas Neue",sans-serif;letter-spacing:1.2px;color:var(--text)}',
      '.vt-mv-r{display:flex;align-items:center;gap:8px;min-height:42px;padding:0 12px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:600 13.5px "DM Sans",sans-serif;cursor:pointer;text-align:left}',
      '.vt-mv-r.sub{margin-left:18px;font-weight:500;color:var(--muted)}',
      '.vt-mv-r.cur{border-color:var(--accent)}',
      '.vt-mv-r .x{margin-left:auto;font-size:12px;color:var(--muted)}',
      '.vt-in{width:100%;box-sizing:border-box;background:var(--card2);border:1px solid var(--border2);color:var(--text);border-radius:10px;height:40px;padding:0 10px;font:14px "DM Sans",sans-serif}'
    ].join('\n');
    document.head.appendChild(st);
  }

  async function loadCats(force) {
    if (S.cats && !force) return S.cats;
    var r = await sb.from('video_categories').select('id,studio_id,parent_id,name,sort_order').order('sort_order').order('name');
    S.cats = r.error ? [] : (r.data || []);
    return S.cats;
  }
  function types() { return (S.cats || []).filter(function (c) { return !c.parent_id; }); }
  function subsOf(tid) { return (S.cats || []).filter(function (c) { return c.parent_id === tid; }); }
  function catName(id) { var c = (S.cats || []).find(function (x) { return x.id === id; }); return c ? c.name : ''; }

  function filtered() {
    var q = (S.q || '').toLowerCase().trim();
    return vids().filter(function (v) {
      if (S.type === UNSORTED) { if (v.cat_id) return false; }
      else if (S.type !== 'all') { if (v.cat_id !== S.type) return false; if (S.sub !== 'all' && v.subcat_id !== S.sub) return false; }
      if (q && (v.title || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function render() {
    var host = $(S.host); if (!host) return;
    css();
    if (!S.cats) { host.innerHTML = '<div class="spinner"></div>'; loadCats().then(render); return; }
    var all = vids(), admin = isAdmin();
    var cnt = {}; var none = 0;
    all.forEach(function (v) { if (v.cat_id) cnt[v.cat_id] = (cnt[v.cat_id] || 0) + 1; else none++; });
    var ts = types();
    if (S.type !== 'all' && S.type !== UNSORTED && !ts.some(function (t) { return t.id === S.type; })) { S.type = 'all'; S.sub = 'all'; }

    var h = '<div class="vt"><input type="search" class="vt-q" id="vt-q" placeholder="Rechercher une vidéo" aria-label="Rechercher une vidéo" value="' + esc(S.q) + '"><div class="vt-wrap"><div class="vt-types" role="tablist" aria-label="Types de vidéos">';
    h += '<button type="button" role="tab" class="vt-ty' + (S.type === 'all' ? ' on' : '') + '" data-ty="all" aria-selected="' + (S.type === 'all') + '"><span>Toutes</span><b>' + all.length + '</b></button>';
    ts.forEach(function (t) {
      h += '<button type="button" role="tab" class="vt-ty' + (S.type === t.id ? ' on' : '') + '" data-ty="' + t.id + '" data-drop-ty="' + t.id + '" aria-selected="' + (S.type === t.id) + '"><span>' + esc(t.name) + '</span><b>' + (cnt[t.id] || 0) + '</b></button>';
    });
    if (admin || none) h += '<button type="button" role="tab" class="vt-ty none' + (S.type === UNSORTED ? ' on' : '') + '" data-ty="' + UNSORTED + '" data-drop-ty="' + UNSORTED + '" aria-selected="' + (S.type === UNSORTED) + '"><span>À classer</span><b>' + none + '</b></button>';
    if (admin) h += '<button type="button" class="vt-ty add" id="vt-add-type">+ Type</button>';
    h += '</div><div style="display:flex;flex-direction:column;gap:10px;min-width:0">';

    var title = S.type === 'all' ? 'Toutes les vidéos' : S.type === UNSORTED ? 'À classer' : catName(S.type);
    var list = filtered();
    h += '<div class="vt-head"><h3>' + esc(title) + '</h3><span>' + list.length + ' vidéo' + (list.length > 1 ? 's' : '') + '</span>' +
      (admin && S.type !== 'all' && S.type !== UNSORTED ? '<button type="button" class="vt-a vt-mg" id="vt-edit-type">Renommer / supprimer</button>' : '') + '</div>';
    if (S.type !== 'all' && S.type !== UNSORTED) {
      var ss = subsOf(S.type);
      if (ss.length || admin) {
        h += '<div class="vt-subs"><button type="button" class="vt-sub' + (S.sub === 'all' ? ' on' : '') + '" data-sub="all">Tout</button>';
        ss.forEach(function (s) { h += '<button type="button" class="vt-sub' + (S.sub === s.id ? ' on' : '') + '" data-sub="' + s.id + '" data-drop-sub="' + s.id + '">' + esc(s.name) + '</button>'; });
        if (admin) h += '<button type="button" class="vt-sub tool" id="vt-add-sub">+ sous-type</button>' + (S.sub !== 'all' ? '<button type="button" class="vt-sub tool" id="vt-edit-sub">Renommer / supprimer</button>' : '');
        h += '</div>';
      }
    }
    if (!list.length) h += '<div class="vt-empty">' + (S.q ? 'Aucune vidéo pour « ' + esc(S.q) + ' ».' : 'Aucune vidéo ici pour l’instant.') + '</div>';
    else {
      h += '<div class="vt-grid">' + list.map(function (v) {
        var id = ytId(v.youtube_url), play = S.playing === v.id && id;
        var lab = [v.cat_id ? catName(v.cat_id) : 'À classer', v.subcat_id ? catName(v.subcat_id) : ''].filter(Boolean).join(' · ');
        return '<div class="vt-card" data-vid="' + v.id + '"' + (admin ? ' draggable="true"' : '') + '>' +
          (play ? '<div class="vt-th"><iframe src="https://www.youtube.com/embed/' + id + '?autoplay=1&rel=0" allow="autoplay; encrypted-media; fullscreen" allowfullscreen title="' + esc(v.title) + '"></iframe></div>'
            : '<button type="button" class="vt-th" data-play="' + v.id + '" aria-label="Lire ' + esc(v.title) + '">' + (id ? '<img loading="lazy" alt="" src="https://i.ytimg.com/vi/' + id + '/mqdefault.jpg">' : '') +
              '<span class="pl"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg></span></span></button>') +
          '<div class="vt-b"><div class="vt-t">' + esc(v.title) + '</div><div class="vt-m">' + esc(lab) + '</div>' +
          (v.description ? '<div class="vt-m">' + esc(v.description) + '</div>' : '') +
          '<div class="vt-acts">' + (admin ? '<button type="button" class="vt-a" data-move="' + v.id + '">Déplacer</button>' : '') +
            (admin && S.host === 'videos-list' ? '<button type="button" class="vt-a" data-edit="' + v.id + '">Modifier</button><button type="button" class="vt-a" data-del="' + v.id + '" style="color:var(--red)">Supprimer</button>' : '') +
            '<button type="button" class="vt-a" data-copy="' + v.id + '">Copier le lien</button></div></div></div>';
      }).join('') + '</div>';
      if (admin) h += '<div class="vt-m">Sur ordi : glisse une vidéo sur un type ou un sous-type. Sur téléphone : bouton « Déplacer ».</div>';
    }
    h += '</div></div></div>';
    var hadFocus = document.activeElement && document.activeElement.id === 'vt-q';
    host.innerHTML = h;
    bind(host);
    if (hadFocus) { var qi = $('vt-q'); qi.focus(); try { qi.setSelectionRange(qi.value.length, qi.value.length); } catch (e) {} }
  }

  function bind(host) {
    var qi = $('vt-q'); if (qi) qi.addEventListener('input', function () { S.q = qi.value; S.playing = null; render(); });
    host.querySelectorAll('[data-ty]').forEach(function (b) { b.onclick = function () { S.type = b.dataset.ty; S.sub = 'all'; S.playing = null; render(); }; });
    host.querySelectorAll('[data-sub]').forEach(function (b) { b.onclick = function () { S.sub = b.dataset.sub; S.playing = null; render(); }; });
    host.querySelectorAll('[data-play]').forEach(function (b) { b.onclick = function () { S.playing = b.dataset.play; render(); }; });
    host.querySelectorAll('[data-copy]').forEach(function (b) {
      b.onclick = function () {
        var v = vids().find(function (x) { return x.id === b.dataset.copy; }); if (!v) return;
        try { navigator.clipboard.writeText(v.youtube_url); toastMsg('Lien copié'); } catch (e) { toastMsg(v.youtube_url); }
      };
    });
    host.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { if (typeof editVideo === 'function') { editVideo(b.dataset.edit); window.scrollTo({ top: 0, behavior: 'smooth' }); } }; });
    host.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { var v = vids().find(function (x) { return x.id === b.dataset.del; }); if (v && window.confirm('Supprimer la vidéo « ' + v.title + ' » de la bibliothèque ?') && typeof deleteVideo === 'function') deleteVideo(v.id); }; });
    host.querySelectorAll('[data-move]').forEach(function (b) { b.onclick = function () { moveMenu(b.dataset.move); }; });
    var at = $('vt-add-type'); if (at) at.onclick = function () { addCat(null); };
    var as = $('vt-add-sub'); if (as) as.onclick = function () { addCat(S.type); };
    var et = $('vt-edit-type'); if (et) et.onclick = function () { editCat(S.type); };
    var es = $('vt-edit-sub'); if (es) es.onclick = function () { editCat(S.sub); };
    if (!isAdmin()) return;
    // glisser-déposer (ordi)
    host.querySelectorAll('.vt-card[draggable]').forEach(function (c) {
      c.addEventListener('dragstart', function (e) { S.moving = c.dataset.vid; c.classList.add('drag'); try { e.dataTransfer.setData('text/plain', c.dataset.vid); e.dataTransfer.effectAllowed = 'move'; } catch (x) {} });
      c.addEventListener('dragend', function () { c.classList.remove('drag'); S.moving = null; host.querySelectorAll('.over').forEach(function (o) { o.classList.remove('over'); }); });
    });
    host.querySelectorAll('[data-drop-ty],[data-drop-sub]').forEach(function (t) {
      t.addEventListener('dragover', function (e) { if (!S.moving) return; e.preventDefault(); t.classList.add('over'); });
      t.addEventListener('dragleave', function () { t.classList.remove('over'); });
      t.addEventListener('drop', function (e) {
        e.preventDefault(); t.classList.remove('over');
        var vid = S.moving || (e.dataTransfer && e.dataTransfer.getData('text/plain')); if (!vid) return;
        if (t.dataset.dropSub) setCat(vid, S.type, t.dataset.dropSub);
        else setCat(vid, t.dataset.dropTy === UNSORTED ? null : t.dataset.dropTy, null);
      });
    });
  }

  async function setCat(vid, cat, sub) {
    var v = vids().find(function (x) { return x.id === vid; }); if (!v) return;
    var old = { c: v.cat_id, s: v.subcat_id };
    v.cat_id = cat || null; v.subcat_id = sub || null; render();
    var r = await sb.from('movement_videos').update({ cat_id: v.cat_id, subcat_id: v.subcat_id }).eq('id', vid);
    if (r.error) { v.cat_id = old.c; v.subcat_id = old.s; render(); toastMsg('Erreur : ' + r.error.message); return; }
    toastMsg('Rangée dans ' + (cat ? catName(cat) + (sub ? ' · ' + catName(sub) : '') : 'À classer'));
  }

  function sheet(title, inner) {
    var ov = document.createElement('div'); ov.className = 'vt-mv';
    ov.innerHTML = '<div class="vt-mv-b" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h4>' + esc(title) + '</h4>' + inner + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { ov.remove(); document.removeEventListener('keydown', k); } });
    return ov;
  }
  function moveMenu(vid) {
    var v = vids().find(function (x) { return x.id === vid; }); if (!v) return;
    var h = '';
    types().forEach(function (t) {
      h += '<button type="button" class="vt-mv-r' + (v.cat_id === t.id && !v.subcat_id ? ' cur' : '') + '" data-c="' + t.id + '" data-s="">' + esc(t.name) + '</button>';
      subsOf(t.id).forEach(function (s) { h += '<button type="button" class="vt-mv-r sub' + (v.subcat_id === s.id ? ' cur' : '') + '" data-c="' + t.id + '" data-s="' + s.id + '">' + esc(s.name) + '</button>'; });
    });
    h += '<button type="button" class="vt-mv-r' + (!v.cat_id ? ' cur' : '') + '" data-c="" data-s="">À classer</button>';
    var ov = sheet('Déplacer « ' + v.title + ' »', h);
    ov.querySelectorAll('[data-c]').forEach(function (b) { b.onclick = function () { ov.remove(); setCat(vid, b.dataset.c || null, b.dataset.s || null); }; });
  }
  function addCat(parent) {
    var ov = sheet(parent ? 'Nouveau sous-type · ' + catName(parent) : 'Nouveau type',
      '<label class="vt-m" for="vt-nc">Nom</label><input class="vt-in" id="vt-nc" placeholder="' + (parent ? 'Ex : Anneaux' : 'Ex : Strongman') + '">' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px"><button type="button" class="vt-a" id="vt-nc-x">Annuler</button><button type="button" class="vt-a" id="vt-nc-ok" style="background:var(--accent);color:var(--on-accent,#000);border:0">Créer</button></div>');
    var inp = ov.querySelector('#vt-nc'); setTimeout(function () { inp.focus(); }, 40);
    ov.querySelector('#vt-nc-x').onclick = function () { ov.remove(); };
    var go = async function () {
      var n = inp.value.trim(); if (!n) return;
      var sib = parent ? subsOf(parent) : types();
      var r = await sb.from('video_categories').insert({ name: n, parent_id: parent || null, studio_id: sid(), sort_order: sib.length + 1 }).select().single();
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      ov.remove(); await loadCats(true);
      if (parent) S.sub = r.data.id; else { S.type = r.data.id; S.sub = 'all'; }
      render();
    };
    ov.querySelector('#vt-nc-ok').onclick = go;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }
  function editCat(id) {
    var c = (S.cats || []).find(function (x) { return x.id === id; }); if (!c) return;
    var n = vids().filter(function (v) { return v.cat_id === id || v.subcat_id === id; }).length;
    var mine = (c.studio_id || null) === (sid() || null);
    var ov = sheet((c.parent_id ? 'Sous-type' : 'Type') + ' · ' + c.name,
      (mine ? '' : '<p class="vt-m">Ce type est commun à tous les studios : seul Upside Down peut le modifier.</p>') +
      '<label class="vt-m" for="vt-ec">Nom</label><input class="vt-in" id="vt-ec" value="' + esc(c.name) + '">' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:8px">' +
        '<button type="button" class="vt-a" id="vt-ec-del" style="color:var(--red);margin-right:auto">Supprimer</button>' +
        '<button type="button" class="vt-a" id="vt-ec-x">Annuler</button><button type="button" class="vt-a" id="vt-ec-ok" style="background:var(--accent);color:var(--on-accent,#000);border:0">Enregistrer</button></div>' +
      '<p class="vt-m">' + (n ? 'Supprimer remet ses ' + n + ' vidéo' + (n > 1 ? 's' : '') + ' ' + (c.parent_id ? 'dans le type parent' : 'dans « À classer »') + '. Aucune vidéo n’est effacée.' : 'Aucune vidéo dedans.') + '</p>');
    ov.querySelector('#vt-ec-x').onclick = function () { ov.remove(); };
    ov.querySelector('#vt-ec-ok').onclick = async function () {
      var v = ov.querySelector('#vt-ec').value.trim(); if (!v) return;
      var r = await sb.from('video_categories').update({ name: v }).eq('id', id);
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      ov.remove(); await loadCats(true); render();
    };
    ov.querySelector('#vt-ec-del').onclick = async function () {
      if (!window.confirm('Supprimer « ' + c.name + ' » ? Les vidéos restent dans la bibliothèque.')) return;
      var r = await sb.from('video_categories').delete().eq('id', id);
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      vids().forEach(function (x) { if (x.subcat_id === id) x.subcat_id = null; if (x.cat_id === id) { x.cat_id = null; x.subcat_id = null; } });
      ov.remove(); await loadCats(true);
      if (c.parent_id) S.sub = 'all'; else { S.type = 'all'; S.sub = 'all'; }
      render();
    };
  }

  // la page Vidéos utilise la vidéothèque
  window.renderVideosAthlete = function () { S.host = 'videos-athlete-list'; render(); };
  window.filterVideos = function () { S.playing = null; render(); };
  // onglet Admin › Vidéos : même vidéothèque (le formulaire d'ajout reste au-dessus)
  window.loadAdminVideos = async function () {
    if (typeof loadVideos === 'function') await loadVideos();
    S.host = 'videos-list'; render();
  };
  window.__vtRender = render;
})();
