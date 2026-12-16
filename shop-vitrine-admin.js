/* ============================================================
   ADMIN → BOUTIQUE → VITRINE : agencement de la page upsidedown-training.fr/shop
   - Sections de la page (bannière, collection, bloc hiver, infos, bandeau pro) :
     ordre (↑ ↓), affichée / masquée, textes, photos (choisies parmi les photos des produits,
     celles du site ou importées) et cadrage vertical.
   - Ordre des articles de la collection (colonne sort de shop_products).
   - Aperçu en direct : la vraie page /shop?apercu=1 dans un cadre, pilotée par postMessage.
     Cliquer une section dans l'aperçu l'ouvre ici.
   - « Publier » enregistre la table shop_vitrine (une ligne, id = 1) et l'ordre des articles :
     le site est à jour tout de suite, sans republier.
   Appelé par boutique-admin.js (onglet « Vitrine ») : UDShopVitrine.draw(conteneur, ctx).
   ============================================================ */
(function () {
  'use strict';
  if (window.UDShopVitrine) return;

  var SITE = 'https://upsidedown-training.fr';
  var SECS = {
    hero: 'Bannière du haut',
    collection: 'Collection (articles)',
    winter: 'Bloc collection hiver',
    info: 'Infos livraison et paiement',
    pro: 'Bandeau professionnels'
  };
  var FIELDS = {
    hero: [['title', 'Titre'], ['text', 'Texte', 1], ['button', 'Texte du bouton']],
    collection: [['title', 'Titre']],
    winter: [['label', 'Surtitre'], ['title', 'Titre'], ['text', 'Texte', 1], ['button', 'Texte du lien']],
    info: [],
    pro: [['label', 'Surtitre'], ['title', 'Titre'], ['text', 'Texte', 1], ['link', 'Texte du lien']]
  };
  var NPH = { hero: 2, winter: 3, pro: 3 };
  // Photos déjà en ligne sur le site (dossier img/shop)
  var SITE_IMGS = ['spicy-0', 'spicy-1', 'spicy-3', 'spicy-4', 'spicy-blanc-0', 'hoodie-0', 'hoodie-1', 'legging-0', 'legging-1', 'legging-2', 'legging-4',
    'brassiere-0', 'brassiere-2', 'brassiere-3', 'short-0', 'short-1', 'dwyl-0', 'dwyl-1', 'dwyl-2', 'vert-sapin-0', 'vert-sapin-1', 'vert-sapin-2', 'vert-sapin-3',
    'vert-clair-0', 'vert-clair-1', 'vert-clair-2', 'lila-0', 'lila-1', 'lila-2', 'hold-0', 'lock-0', 'lock-1', 'poignets-0', 'poignets-1'
  ].map(function (n) { return SITE + '/img/shop/' + n + '.jpg'; });

  var ctx = null, host = null;
  var cfg = null, saved = '', ids = [], savedIds = '', open = 'hero', device = 'desk', loaded = false, busy = false;
  var frame = null, frameReady = false, listening = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function abs(u) { u = String(u || ''); return /^\//.test(u) ? SITE + u : u; }
  function photo(x) { return typeof x === 'string' ? { u: x, y: 30 } : (x || { u: '', y: 30 }); }
  function previewUrl() { return window.UD_SHOP_PREVIEW_URL || SITE + '/shop?apercu=1'; }
  function previewOrigin() { try { return new URL(previewUrl()).origin; } catch (e) { return SITE; } }
  function dirty() { return JSON.stringify(cfg) !== saved || ids.join() !== savedIds; }
  function prod(id) { return ctx.products().filter(function (p) { return p.id === id; })[0]; }
  function normalize(c) {
    c = c && c.order ? c : { order: Object.keys(SECS), hidden: [] };
    Object.keys(SECS).forEach(function (k) { if (c.order.indexOf(k) < 0) c.order.push(k); c[k] = c[k] || {}; });
    c.hidden = c.hidden || [];
    Object.keys(NPH).forEach(function (k) { var a = c[k].photos || []; c[k].photos = a.map(photo); });
    c.info.lines = c.info.lines || [];
    return c;
  }

  var css = [
    '#bq-vt{color:#F6F4E8}',
    '#bq-vt .vt-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}',
    '#bq-vt .vt-state{font-size:13px;color:rgba(246,244,232,.62)}#bq-vt .vt-state.on{color:#F58A1F}',
    '#bq-vt .vt-grid{display:grid;grid-template-columns:minmax(300px,380px) minmax(0,1fr);gap:18px;align-items:start}',
    '@media(max-width:900px){#bq-vt .vt-grid{grid-template-columns:1fr}}',
    '#bq-vt .vt-sec{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.10);border-radius:10px;margin-bottom:8px}',
    '#bq-vt .vt-sec.open{border-color:#14A595}#bq-vt .vt-sec.off .vt-name{opacity:.45;text-decoration:line-through}',
    '#bq-vt .vt-h{display:flex;align-items:center;gap:6px;padding:10px 10px 10px 14px;cursor:pointer}',
    '#bq-vt .vt-name{flex:1;font:600 14px "Space Grotesk",system-ui}',
    '#bq-vt .vt-ic{background:none;border:1px solid rgba(246,244,232,.16);color:#F6F4E8;border-radius:6px;min-width:30px;height:30px;font-size:14px;cursor:pointer;padding:0 8px}',
    '#bq-vt .vt-ic:hover{border-color:#F6F4E8}#bq-vt .vt-ic[disabled]{opacity:.25;pointer-events:none}',
    '#bq-vt .vt-ic.eye{font-size:12px}',
    '#bq-vt .vt-grip{background:none;border:none;color:rgba(246,244,232,.45);font-size:18px;line-height:1;width:28px;height:32px;flex:none;cursor:grab;touch-action:none;border-radius:6px;user-select:none;-webkit-user-select:none}',
    '#bq-vt .vt-grip:hover,#bq-vt .vt-grip:focus-visible{color:#F6F4E8;background:rgba(246,244,232,.08)}',
    '#bq-vt .vt-dragging{position:relative;z-index:2;box-shadow:0 8px 24px rgba(0,0,0,.55);background:#262626;border-radius:8px;opacity:.97}',
    '#bq-vt .vt-dragging .vt-grip{cursor:grabbing;color:#14A595}',
    '#bq-vt.vt-drag-on,#bq-vt.vt-drag-on *{cursor:grabbing!important;user-select:none}',
    '#bq-vt.vt-drag-on iframe{pointer-events:none}',
    '#bq-vt .vt-b{padding:4px 14px 14px;border-top:1px solid rgba(246,244,232,.08)}',
    '#bq-vt .vt-f{display:flex;flex-direction:column;gap:5px;margin-top:10px}#bq-vt .vt-f label{font-size:12.5px;color:rgba(246,244,232,.62)}',
    '#bq-vt input[type=text],#bq-vt textarea{font:inherit;font-size:14px;background:#F6F4E8;color:#161616;border:1px solid transparent;border-radius:6px;padding:8px 10px;width:100%}',
    '#bq-vt textarea{min-height:74px;resize:vertical}',
    '#bq-vt .vt-phs{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}',
    '#bq-vt .vt-ph{width:96px}',
    '#bq-vt .vt-ph .im{width:96px;height:120px;border-radius:6px;background:#2a2a2a center/cover;border:1px solid rgba(246,244,232,.14);cursor:pointer;position:relative}',
    '#bq-vt .vt-ph .im span{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.65);font-size:11.5px;text-align:center;padding:3px 0;border-radius:0 0 6px 6px}',
    '#bq-vt .vt-ph input[type=range]{width:96px;margin-top:6px;accent-color:#14A595}',
    '#bq-vt .vt-ph small{display:block;font-size:11px;color:rgba(246,244,232,.5);text-align:center}',
    '#bq-vt .vt-ck{display:flex;align-items:center;gap:8px;margin-top:12px;font-size:13.5px}',
    '#bq-vt .vt-hint{font-size:12px;color:rgba(246,244,232,.5);margin-top:4px}',
    '#bq-vt .vt-prods{margin-top:12px}',
    '#bq-vt .vt-p{display:flex;align-items:center;gap:8px;padding:6px 4px 6px 0;border-bottom:1px solid rgba(246,244,232,.07)}',
    '#bq-vt .vt-p:last-child{border-bottom:none}',
    '#bq-vt .vt-p .n{flex:1;font-size:13.5px;min-width:0}#bq-vt .vt-p .n small{display:block;color:rgba(246,244,232,.5);font-size:11.5px}',
    '#bq-vt .vt-p .th{width:34px;height:42px;border-radius:4px;background:#e9e9e6 center/cover;flex:none}',
    '#bq-vt .vt-p .num{width:20px;text-align:right;color:rgba(246,244,232,.5);font-size:12px}',
    '#bq-vt .vt-p.hid{opacity:.5}',
    '#bq-vt .vt-pv{position:sticky;top:10px}',
    '#bq-vt .vt-dev{display:flex;gap:6px;justify-content:flex-end;margin-bottom:8px}',
    '#bq-vt .vt-dev button{background:rgba(246,244,232,.07);border:none;color:rgba(246,244,232,.7);border-radius:20px;padding:5px 12px;font-size:12.5px;cursor:pointer}',
    '#bq-vt .vt-dev button.on{background:#F6F4E8;color:#161616}',
    '#bq-vt .vt-fw{background:#0d0d0d;border:1px solid rgba(246,244,232,.12);border-radius:10px;overflow:hidden;margin:0 auto;transition:max-width .2s}',
    '#bq-vt .vt-fw iframe{display:block;width:100%;height:calc(100vh - 190px);min-height:520px;border:0;background:#161616}',
    '#bq-vt.mob .vt-fw{max-width:390px}',
    '#bq-vtp-ov{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px}',
    '#bq-vtp{background:#1a1a1a;color:#F6F4E8;border-radius:12px;width:min(820px,100%);max-height:88vh;overflow:auto;padding:20px;position:relative;font-family:Inter,system-ui,sans-serif}',
    '#bq-vtp h3{font:700 19px "Space Grotesk",system-ui;margin:0 0 4px}',
    '#bq-vtp h4{font:600 12px "Space Grotesk",system-ui;letter-spacing:.12em;text-transform:uppercase;color:rgba(246,244,232,.55);margin:16px 0 8px}',
    '#bq-vtp .x{position:absolute;top:10px;right:12px;background:none;border:none;color:rgba(246,244,232,.6);font-size:26px;cursor:pointer}',
    '#bq-vtp .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}',
    '#bq-vtp .g button{aspect-ratio:4/5;border-radius:6px;background:#2a2a2a center/cover;border:2px solid transparent;cursor:pointer}',
    '#bq-vtp .g button:hover{border-color:#F6F4E8}#bq-vtp .g button.on{border-color:#14A595}',
    '#bq-vtp .up{display:inline-block;margin-top:6px;background:#0F8F80;color:#fff;border-radius:6px;padding:9px 14px;font:700 13px "Space Grotesk",system-ui;cursor:pointer}',
    '#bq-vtp .err{color:#F58A1F;font-size:13px;margin-top:6px;min-height:16px}'
  ].join('\n');
  function injectCss() { if ($('#bq-vt-css')) return; var s = document.createElement('style'); s.id = 'bq-vt-css'; s.textContent = css; document.head.appendChild(s); }

  /* ---------- données ---------- */
  function load() {
    var c = ctx.client(); if (!c) return;
    busy = true; render();
    c.from('shop_vitrine').select('config').eq('id', 1).maybeSingle().then(function (r) {
      busy = false;
      if (r.error) throw r.error;
      cfg = normalize(r.data && r.data.config);
      saved = JSON.stringify(cfg);
      ids = ctx.products().slice().sort(function (a, b) { return a.sort - b.sort; }).map(function (p) { return p.id; });
      savedIds = ids.join();
      loaded = true; render(); push(true);
    }).catch(function (e) { busy = false; render(); ctx.fail(e); });
  }

  function publish() {
    var c = ctx.client(); if (!c || !dirty()) return;
    busy = true; render();
    var changed = [];
    ids.forEach(function (id, i) { var p = prod(id), s = (i + 1) * 10; if (p && p.sort !== s) changed.push({ p: p, s: s }); });
    var jobs = [c.from('shop_vitrine').upsert({ id: 1, config: cfg, updated_at: new Date().toISOString() })];
    changed.forEach(function (x) { jobs.push(c.from('shop_products').update({ sort: x.s }).eq('id', x.p.id)); });
    Promise.all(jobs).then(function (rs) {
      rs.forEach(function (r) { if (r.error) throw r.error; });
      changed.forEach(function (x) { x.p.sort = x.s; });
      saved = JSON.stringify(cfg); savedIds = ids.join(); busy = false;
      render(); ctx.toast('Vitrine publiée : le shop est à jour.');
    }).catch(function (e) { busy = false; render(); ctx.fail(e); });
  }

  function discard() {
    if (!dirty() || !confirm('Annuler toutes les modifications non publiées ?')) return;
    cfg = JSON.parse(saved); ids = savedIds ? savedIds.split(',') : []; render(); push(true);
  }

  /* ---------- aperçu ---------- */
  function push(full, scroll) {
    if (!frame || !frameReady || !cfg) return;
    var m = { type: 'udt-vitrine', sel: open, scroll: !!scroll };
    if (full !== false) { m.config = cfg; m.sort = ids; }
    try { frame.contentWindow.postMessage(JSON.parse(JSON.stringify(m)), previewOrigin()); } catch (e) { }
  }
  function onMessage(e) {
    if (e.origin !== previewOrigin() || !e.data || !host || !document.body.contains(host)) return;
    if (e.data.type === 'udt-vitrine-ready') { frameReady = true; push(true); }
    if (e.data.type === 'udt-vitrine-select' && SECS[e.data.sec]) { open = e.data.sec; render(); push(false); var el = $('[data-sec="' + open + '"]', host); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }

  /* ---------- rendu ---------- */
  function render() {
    if (!host || !document.body.contains(host)) return;
    if (!loaded) { host.innerHTML = '<div class="spinner"></div>'; return; }
    var root = $('#bq-vt', host);
    var keepFrame = root && $('iframe', root);
    var d = dirty();
    var left = '<div class="vt-top"><span class="vt-state' + (d ? ' on' : '') + '">' + (busy ? 'Enregistrement…' : d ? 'Modifications non publiées' : 'À jour avec le site') + '</span>' +
      '<span style="display:flex;gap:8px"><button type="button" class="bq-ln" data-vt-undo' + (d && !busy ? '' : ' disabled') + '>Annuler</button>' +
      '<button type="button" class="bq-btn" data-vt-pub' + (d && !busy ? '' : ' disabled') + '>Publier</button></span></div>' +
      '<div class="bq-sub" style="margin-bottom:10px">Range les sections en les glissant avec ⠿, masque-les avec l’œil, clique sur une section pour changer ses textes et ses photos. Tu peux aussi cliquer directement dans l’aperçu.</div>' +
      '<div data-dnd-list="order">' + cfg.order.map(drawSec).join('') + '</div>';
    var right = '<div class="vt-pv"><div class="vt-dev"><button type="button" data-dev="desk" class="' + (device === 'desk' ? 'on' : '') + '">Ordinateur</button><button type="button" data-dev="mob" class="' + (device === 'mob' ? 'on' : '') + '">Téléphone</button></div>' +
      '<div class="vt-fw" data-fw></div></div>';
    if (!root) { host.innerHTML = '<div id="bq-vt"><div class="vt-grid"><div data-left></div>' + right + '</div></div>'; root = $('#bq-vt', host); }
    root.classList.toggle('mob', device === 'mob');
    $$('[data-dev]', root).forEach(function (b) { b.classList.toggle('on', b.dataset.dev === device); });
    $('[data-left]', root).innerHTML = left;
    if (!keepFrame) {
      frameReady = false;
      frame = document.createElement('iframe'); frame.title = 'Aperçu du shop'; frame.src = previewUrl();
      $('[data-fw]', root).appendChild(frame);
    }
    bind(root);
  }

  function drawSec(id) {
    var off = cfg.hidden.indexOf(id) >= 0, i = cfg.order.indexOf(id), isOpen = open === id;
    var h = '<div class="vt-sec' + (isOpen ? ' open' : '') + (off ? ' off' : '') + '" data-sec="' + id + '" data-dnd="' + id + '">' +
      '<div class="vt-h" data-open="' + id + '">' + grip(SECS[id]) + '<span class="vt-name">' + esc(SECS[id]) + '</span>' +
      '<button type="button" class="vt-ic eye" data-eye="' + id + '">' + (off ? 'Masquée' : 'Affichée') + '</button></div>';
    if (!isOpen) return h + '</div>';
    h += '<div class="vt-b">';
    FIELDS[id].forEach(function (f) {
      var v = esc(cfg[id][f[0]] || '');
      h += '<div class="vt-f"><label>' + f[1] + '</label>' + (f[2] ? '<textarea data-txt="' + id + '.' + f[0] + '">' + v + '</textarea>' : '<input type="text" data-txt="' + id + '.' + f[0] + '" value="' + v + '">') + '</div>';
    });
    if (NPH[id]) {
      h += '<div class="vt-f"><label>Photos</label><div class="vt-phs">';
      for (var k = 0; k < NPH[id]; k++) {
        var p = photo(cfg[id].photos[k]);
        h += '<div class="vt-ph"><div class="im" data-pick="' + id + '" data-i="' + k + '" style="background-image:url(\'' + esc(abs(p.u)) + '\');background-position:50% ' + (+p.y || 0) + '%"><span>Changer</span></div>' +
          (p.u ? '<input type="range" min="0" max="100" value="' + (+p.y || 0) + '" data-y="' + id + '" data-i="' + k + '" aria-label="Cadrage vertical"><small>Cadrage ↕</small>' : '') + '</div>';
      }
      h += '</div><div class="vt-hint">Clique sur une photo pour la changer ; la réglette remonte ou descend le cadrage.</div></div>';
    }
    if (id === 'hero') h += '<label class="vt-ck"><input type="checkbox" data-bw' + (cfg.hero.bw !== false ? ' checked' : '') + '> Photos en noir et blanc</label>';
    if (id === 'info') h += '<div class="vt-f"><label>Une info par ligne</label><textarea data-lines style="min-height:110px">' + esc(cfg.info.lines.join('\n')) + '</textarea><div class="vt-hint">« conditions de vente » devient automatiquement un lien vers les CGV.</div></div>';
    if (id === 'collection') {
      h += '<div class="vt-prods"><label class="bq-sub">Ordre des articles · glisse avec ⠿</label><div data-dnd-list="ids">' + ids.map(function (pid, j) {
        var p = prod(pid); if (!p) return '';
        var st = p.status === 'hidden' ? 'Masqué (pas sur le site)' : p.status === 'coming_soon' ? 'Bientôt en stock' : 'En vente';
        return '<div class="vt-p' + (p.status === 'hidden' ? ' hid' : '') + '" data-dnd="' + pid + '">' + grip(p.name) + '<span class="num">' + (j + 1) + '</span><span class="th" style="background-image:url(\'' + esc(abs((p.images || [])[0])) + '\')"></span>' +
          '<span class="n">' + esc(p.name) + '<small>' + st + '</small></span>' +
          '<button type="button" class="vt-ic" data-pt="' + pid + '" aria-label="Mettre en premier" title="Mettre en premier"' + (j === 0 ? ' disabled' : '') + '>⤒</button>' +
          '</div>';
      }).join('') + '</div></div><div class="vt-hint">Pour masquer un article ou changer ses photos : onglet Stock, fiche du produit.</div>';
    }
    return h + '</div></div>';
  }

  /* ---------- glisser-déposer (souris, doigt, et flèches du clavier sur la poignée) ---------- */
  function grip(label) { return '<button type="button" class="vt-grip" data-grip aria-label="Déplacer ' + esc(label) + ' (glisser, ou flèches haut et bas)" title="Glisser pour déplacer">⠿</button>'; }
  function listOf(name) { return name === 'order' ? cfg.order : ids; }
  function commit(name, keys) { var a = listOf(name); a.splice.apply(a, [0, a.length].concat(keys)); render(); changed(); }
  function sortable(list) {
    var name = list.dataset.dndList;
    $$(':scope > [data-dnd]', list).forEach(function (item) {
      var g = $('[data-grip]', item); if (!g) return;
      g.onclick = function (e) { e.stopPropagation(); };
      g.onkeydown = function (e) {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault(); var a = listOf(name).slice(); move(a, item.dataset.dnd, e.key === 'ArrowUp' ? -1 : 1);
        var key = item.dataset.dnd; commit(name, a);
        var ng = $('[data-dnd-list="' + name + '"] > [data-dnd="' + key + '"] [data-grip]', host); if (ng) ng.focus();
      };
      g.onpointerdown = function (e) {
        if (e.button > 0) return;
        e.preventDefault(); e.stopPropagation();
        var root = $('#bq-vt', host), startY = e.clientY, scrollTimer = null, lastY = e.clientY, base = item.getBoundingClientRect().top;
        item.classList.add('vt-dragging'); root.classList.add('vt-drag-on');
        function place(y) {
          // on garde l'élément sous le doigt, puis on le change de place dès qu'il dépasse le milieu d'un voisin
          var sibs = $$(':scope > [data-dnd]', list).filter(function (x) { return x !== item; });
          item.style.transform = '';
          var before = null;
          for (var k = 0; k < sibs.length; k++) { var r = sibs[k].getBoundingClientRect(); if (y < r.top + r.height / 2) { before = sibs[k]; break; } }
          if (before !== item.nextElementSibling) list.insertBefore(item, before);
          var now = item.getBoundingClientRect().top;
          item.style.transform = 'translateY(' + (y - startY - (now - base)) + 'px)';
        }
        function edgeScroll() {
          clearInterval(scrollTimer); scrollTimer = null;
          var d = lastY < 70 ? -12 : lastY > window.innerHeight - 70 ? 12 : 0;
          if (d) scrollTimer = setInterval(function () { window.scrollBy(0, d); place(lastY); }, 16);
        }
        // écoute sur la fenêtre : déplacer l'élément dans la page ferait perdre la capture du pointeur
        var pid = e.pointerId;
        function mv(ev) { if (ev.pointerId !== pid) return; ev.preventDefault(); lastY = ev.clientY; place(ev.clientY); edgeScroll(); }
        function up(ev) {
          if (ev.pointerId !== pid) return;
          window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
          clearInterval(scrollTimer);
          item.classList.remove('vt-dragging'); item.style.transform = ''; root.classList.remove('vt-drag-on');
          var keys = $$(':scope > [data-dnd]', list).map(function (x) { return x.dataset.dnd; });
          if (keys.join() !== listOf(name).join()) commit(name, keys);
        }
        window.addEventListener('pointermove', mv, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      };
    });
  }

  function move(arr, v, d) { var i = arr.indexOf(v), j = i + d; if (i < 0 || j < 0 || j >= arr.length) return; arr.splice(i, 1); arr.splice(j, 0, v); }
  function changed(full) { push(full); var st = $('#bq-vt .vt-state'); if (st) { var d = dirty(); st.textContent = d ? 'Modifications non publiées' : 'À jour avec le site'; st.classList.toggle('on', d); $$('#bq-vt [data-vt-undo],#bq-vt [data-vt-pub]').forEach(function (b) { b.disabled = !d; }); } }

  function bind(root) {
    $$('[data-dev]', root).forEach(function (b) { b.onclick = function () { device = b.dataset.dev; render(); }; });
    var pub = $('[data-vt-pub]', root); if (pub) pub.onclick = publish;
    var und = $('[data-vt-undo]', root); if (und) und.onclick = discard;
    $$('[data-open]', root).forEach(function (h) { h.onclick = function (e) { if (e.target.closest('button')) return; open = open === h.dataset.open ? null : h.dataset.open; render(); push(false, true); }; });
    $$('[data-eye]', root).forEach(function (b) { b.onclick = function () { var id = b.dataset.eye, i = cfg.hidden.indexOf(id); if (i < 0) cfg.hidden.push(id); else cfg.hidden.splice(i, 1); render(); changed(); }; });
    $$('[data-txt]', root).forEach(function (el) { el.oninput = function () { var k = el.dataset.txt.split('.'); cfg[k[0]][k[1]] = el.value; changed(); }; });
    var ln = $('[data-lines]', root); if (ln) ln.oninput = function () { cfg.info.lines = ln.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); changed(); };
    var bw = $('[data-bw]', root); if (bw) bw.onchange = function () { cfg.hero.bw = bw.checked; changed(); };
    $$('[data-y]', root).forEach(function (r) { r.oninput = function () { var p = cfg[r.dataset.y].photos[+r.dataset.i]; p.y = +r.value; var im = r.parentNode.querySelector('.im'); im.style.backgroundPosition = '50% ' + p.y + '%'; changed(); }; });
    $$('[data-pick]', root).forEach(function (b) { b.onclick = function () { picker(b.dataset.pick, +b.dataset.i); }; });
    $$('[data-pt]', root).forEach(function (b) { b.onclick = function () { var i = ids.indexOf(b.dataset.pt); ids.splice(i, 1); ids.unshift(b.dataset.pt); render(); changed(); }; });
    $$('[data-dnd-list]', root).forEach(sortable);
  }

  /* ---------- choix d'une photo ---------- */
  function picker(sec, i) {
    var cur = photo(cfg[sec].photos[i]).u;
    var prodImgs = [];
    ctx.products().forEach(function (p) { (p.images || []).concat((p.colors || []).map(function (c) { return c.image; })).forEach(function (u) { u = abs(u); if (u && prodImgs.indexOf(u) < 0) prodImgs.push(u); }); });
    var site = SITE_IMGS.filter(function (u) { return prodImgs.indexOf(u) < 0; });
    function grid(list) { return '<div class="g">' + list.map(function (u) { return '<button type="button" data-u="' + esc(u) + '" class="' + (abs(cur) === u ? 'on' : '') + '" style="background-image:url(\'' + esc(u) + '\')" aria-label="Choisir cette photo"></button>'; }).join('') + '</div>'; }
    var ov = document.createElement('div'); ov.id = 'bq-vtp-ov';
    ov.innerHTML = '<div id="bq-vtp" role="dialog" aria-label="Choisir une photo"><button type="button" class="x" aria-label="Fermer">×</button>' +
      '<h3>' + esc(SECS[sec]) + ' · photo ' + (i + 1) + '</h3>' +
      '<label class="up">Importer une photo<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label><div class="err"></div>' +
      '<h4>Photos de tes produits</h4>' + grid(prodImgs) +
      '<h4>Autres photos du site</h4>' + grid(site) + '</div>';
    document.body.appendChild(ov);
    function close() { ov.remove(); }
    function choose(u) { var p = photo(cfg[sec].photos[i]); cfg[sec].photos[i] = { u: u, y: p.u ? p.y : 30 }; close(); render(); changed(); }
    ov.onclick = function (e) { if (e.target === ov) close(); };
    $('.x', ov).onclick = close;
    $$('[data-u]', ov).forEach(function (b) { b.onclick = function () { choose(b.dataset.u); }; });
    $('input[type=file]', ov).onchange = function () {
      var f = this.files[0], err = $('.err', ov); if (!f) return;
      if (f.size > 8 * 1024 * 1024) { err.textContent = 'Photo trop lourde : 8 Mo maximum.'; return; }
      err.textContent = 'Envoi en cours…';
      var ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
      var path = 'vitrine/' + Date.now() + '-' + String(f.name).toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '.' + ext;
      var st = ctx.client().storage.from('shop');
      st.upload(path, f, { contentType: f.type, upsert: false }).then(function (r) {
        if (r.error) throw r.error; choose(st.getPublicUrl(path).data.publicUrl);
      }).catch(function (e) { err.textContent = (e && e.message) || 'Envoi impossible, réessaie.'; });
    };
  }

  window.UDShopVitrine = {
    // c : { client(), products(), toast(msg), fail(err) }
    draw: function (el, c) {
      ctx = c; injectCss();
      if (!listening) { listening = true; window.addEventListener('message', onMessage); }
      if (host !== el) { host = el; frame = null; frameReady = false; }
      if (!loaded) { load(); return; }
      render();
    },
    dirty: function () { return loaded && dirty(); }
  };
})();
