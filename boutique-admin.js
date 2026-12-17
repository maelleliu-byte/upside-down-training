/* ============================================================
   ADMIN → BOUTIQUE (merch du site upsidedown-training.fr/shop)
   - Visible pour les admins Upside Down (role admin, sans studio), dans Admin → Boutique,
     et pour les gestionnaires boutique (table shop_managers), via le bouton « Shop » de la barre du bas,
     à côté de Profil (page dédiée, sans accès au reste de l'admin).
     La base le vérifie aussi (RLS + fonctions shop_*), le menu n'est qu'un confort.
   - Stock : −/+ par taille, Inventaire (quantités réelles saisies en une fois), Vente en salle,
     Réceptionner (commande fournisseur), filtres ruptures / à réapprovisionner, export CSV,
     statut En vente / Bientôt en stock / Masqué, fiche produit (textes, prix, photos, tailles).
   - Commandes du site (payées sur SumUp) et ventes en salle, avec leur statut ; annulation avec remise en stock.
   - Codes promo (site uniquement) : % ou montant fixe sur les produits, limitables à certains produits,
     avec dates, utilisations max et panier minimum.
   - Mouvements : journal de chaque entrée / sortie de stock (motif, commande, qui, stock après).
   - Devis pro reçus depuis /pro, avec le logo joint.
   ============================================================ */
(function () {
  if (window.__boutiqueAdmin) return;
  window.__boutiqueAdmin = true;

  var BTN_ID = 'bq-admin-tab-btn', PANEL_ID = 'bq-admin-panel';
  var SITE = 'https://upsidedown-training.fr';
  var CATS = [['tshirt', 'T-shirts'], ['hiver', 'Collection hiver'], ['acc', 'Accessoires'], ['autre', 'Autre']];
  var STATUS = [['active', 'En vente'], ['coming_soon', 'Bientôt en stock'], ['hidden', 'Masqué']];
  var OST = {
    pending: ['Paiement en cours', 'wait'], paid: ['Payée · à préparer', 'new'], preparing: ['En préparation', 'prep'],
    shipped: ['Envoyée', 'done'], ready: ['Prête à récupérer', 'prep'], done: ['Remise', 'done'],
    cancelled: ['Annulée', 'off'], failed: ['Paiement échoué', 'off'], expired: ['Paiement expiré', 'off']
  };
  var QST = { new: 'Nouveau', sent: 'Devis envoyé', accepted: 'Accepté', declined: 'Refusé' };
  var LOW = 2; // seuil « presque épuisé » par taille

  var tab = 'stock', P = [], O = [], Q = [], M = [], R = [], oFilter = 'todo', sFilter = 'all', loading = false;
  var vView = 'sales', vPeriod = 'month', vChan = 'all', vProd = 'all', vInv = '';

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function eur(c) { return ((c || 0) / 100).toFixed(2).replace('.', ',') + ' €'; }
  function prof() { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (e) { return null; } }
  function superadmin() { var p = prof(); return !!(p && p.role === 'admin' && !p.studio_id); }
  // Gestionnaire boutique : vérifié une fois par compte auprès de la base (shop_is_admin)
  var mgr = false, mgrFor = null;
  function checkMgr() {
    var p = prof(), c = client();
    if (!p || !p.id || !c) { mgr = false; mgrFor = null; return; }
    if (mgrFor === p.id || superadmin()) return;
    mgrFor = p.id; mgr = false;
    c.rpc('shop_is_admin').then(function (r) { if (mgrFor === p.id) { mgr = r.data === true; ensureTab(); } });
  }
  function allowed() { return superadmin() || mgr; }
  function client() { try { return typeof sb !== 'undefined' ? sb : null; } catch (e) { return null; } }
  function panel() { return document.getElementById(PANEL_ID); }
  function total(p) { return p.variants.reduce(function (a, v) { return a + v.stock; }, 0); }
  function d8(s) { var d = new Date(s); return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function short(s) { return String(s).replace(' ans', ' a').replace('Smarter Harder', 'S/H').replace('Noir Upside Down', 'Noir'); }
  function toast(m, bad) {
    var t = $('#bq-toast'); if (!t) { t = document.createElement('div'); t.id = 'bq-toast'; document.body.appendChild(t); }
    t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(t._t); t._t = setTimeout(function () { t.className = ''; }, 2800);
  }
  function fail(e) { console.error('[boutique]', e); toast((e && (e.message || e.error_description)) || 'Erreur, réessaie.', true); }

  /* ---------- styles (charte v2 : fond gris, crème, teal) ---------- */
  var css = [
    '#' + PANEL_ID + '{color:#F6F4E8;font-family:Inter,system-ui,sans-serif;font-size:14px;padding-bottom:60px}',
    '#' + PANEL_ID + ' .bq-head{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:10px;margin:6px 0 4px}',
    '#' + PANEL_ID + ' .bq-head a{font-size:13px;color:rgba(246,244,232,.62)}',
    '#' + PANEL_ID + ' .bq-stats{display:flex;gap:28px;flex-wrap:wrap;margin:12px 0 18px;color:rgba(246,244,232,.62);font-size:13px}',
    '#' + PANEL_ID + ' .bq-stats b{display:block;font-family:"Space Grotesk",system-ui;font-size:24px;color:#F6F4E8}',
    '#' + PANEL_ID + ' .bq-tabs{display:flex;gap:22px;border-bottom:1px solid rgba(246,244,232,.12);margin-bottom:16px;overflow-x:auto}',
    '#' + PANEL_ID + ' .bq-tabs button{background:none;border:none;color:rgba(246,244,232,.62);font:600 14px "Space Grotesk",system-ui;padding:10px 0;border-bottom:2px solid transparent;margin-bottom:-1px;cursor:pointer;white-space:nowrap}',
    '#' + PANEL_ID + ' .bq-tabs button.on{color:#F6F4E8;border-bottom-color:#14A595}',
    '#' + PANEL_ID + ' .bq-card{background:rgba(0,0,0,.34);border:1px solid rgba(246,244,232,.10);border-radius:10px;padding:14px 16px;margin-bottom:10px}',
    '#' + PANEL_ID + ' .bq-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}',
    '#' + PANEL_ID + ' .bq-th{width:46px;height:56px;border-radius:6px;background:#e9e9e6 center/cover;flex:none}',
    '#' + PANEL_ID + ' .bq-name{font-weight:600;font-size:15px}',
    '#' + PANEL_ID + ' .bq-sub{color:rgba(246,244,232,.55);font-size:12.5px}',
    '#' + PANEL_ID + ' .bq-grow{flex:1;min-width:140px}',
    '#' + PANEL_ID + ' .bq-stk{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}',
    '#' + PANEL_ID + ' .bq-sz{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:62px;padding:6px 4px;border:1px solid rgba(246,244,232,.10);border-radius:8px;font-size:11.5px;color:rgba(246,244,232,.55)}',
    '#' + PANEL_ID + ' .bq-sz .c{display:flex;align-items:center;gap:6px;font-size:15px;color:#F6F4E8;font-weight:600}',
    '#' + PANEL_ID + ' .bq-sz button{background:none;border:none;color:rgba(246,244,232,.55);font-size:17px;width:22px;height:26px;cursor:pointer;border-radius:4px}',
    '#' + PANEL_ID + ' .bq-sz button:hover{background:rgba(246,244,232,.08);color:#F6F4E8}',
    '#' + PANEL_ID + ' .bq-sz.low .c span{color:#F58A1F}#' + PANEL_ID + ' .bq-sz.zero .c span{color:rgba(246,244,232,.35)}',
    '#' + PANEL_ID + ' .bq-col{font-size:12px;color:rgba(246,244,232,.55);margin:12px 0 -4px}',
    '#' + PANEL_ID + ' .bq-btn{background:#0F8F80;color:#fff;border:none;border-radius:6px;padding:9px 14px;font:700 13px "Space Grotesk",system-ui;cursor:pointer}',
    '#' + PANEL_ID + ' .bq-btn:hover{background:#14A595}#' + PANEL_ID + ' .bq-btn[disabled]{opacity:.4;pointer-events:none}',
    '#' + PANEL_ID + ' .bq-ln{background:none;border:1px solid rgba(246,244,232,.2);color:#F6F4E8;border-radius:6px;padding:8px 12px;font:600 13px "Space Grotesk",system-ui;cursor:pointer}',
    '#' + PANEL_ID + ' .bq-ln:hover{border-color:#F6F4E8}',
    '#' + PANEL_ID + ' select,#bq-modal select,#bq-modal input,#bq-modal textarea,#' + PANEL_ID + ' input{font:inherit;font-size:14px;background:#F6F4E8;color:#161616;border:1px solid transparent;border-radius:6px;padding:8px 10px}',
    '#' + PANEL_ID + ' .bq-pill{font-size:12px;font-weight:600;padding:3px 8px;border-radius:20px;background:rgba(246,244,232,.08)}',
    '#' + PANEL_ID + ' .bq-pill.new{background:#14A595;color:#fff}#' + PANEL_ID + ' .bq-pill.prep{background:rgba(246,244,232,.85);color:#161616}',
    '#' + PANEL_ID + ' .bq-pill.off{opacity:.5}#' + PANEL_ID + ' .bq-pill.warn{background:#F58A1F;color:#161616}',
    '#' + PANEL_ID + ' .bq-chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}',
    '#' + PANEL_ID + ' .bq-chips button{background:rgba(246,244,232,.07);border:none;color:rgba(246,244,232,.7);border-radius:20px;padding:6px 12px;font-size:13px;cursor:pointer}',
    '#' + PANEL_ID + ' .bq-chips button.on{background:#F6F4E8;color:#161616}',
    '#' + PANEL_ID + ' .bq-items{margin:8px 0;color:rgba(246,244,232,.85)}',
    '#' + PANEL_ID + ' .bq-empty{color:rgba(246,244,232,.55);padding:30px 0;text-align:center}',
    '#' + PANEL_ID + ' a{color:#F6F4E8}',
    '#' + PANEL_ID + ' .bq-mv{display:flex;align-items:baseline;gap:12px;padding:9px 0;border-bottom:1px solid rgba(246,244,232,.08)}',
    '#' + PANEL_ID + ' .bq-mv:last-child{border-bottom:none}',
    '#' + PANEL_ID + ' .bq-mv .d{color:rgba(246,244,232,.55);font-size:12.5px;white-space:nowrap;min-width:92px}',
    '#' + PANEL_ID + ' .bq-mv .q{font:700 15px "Space Grotesk",system-ui;min-width:40px;text-align:right}',
    '#' + PANEL_ID + ' .bq-mv .q.in{color:#14A595}#' + PANEL_ID + ' .bq-mv .q.out{color:#F58A1F}',
    '#' + PANEL_ID + ' .bq-mv .a{color:rgba(246,244,232,.55);font-size:12.5px;min-width:40px;white-space:nowrap}',
    '#bq-ov{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:9998;display:none}#bq-ov.on{display:block}',
    '#bq-modal{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,94vw);max-height:90vh;overflow:auto;background:#1a1a1a;color:#F6F4E8;border-radius:12px;z-index:9999;padding:24px 22px;display:none;font-family:Inter,system-ui,sans-serif;font-size:14px}',
    '#bq-modal.on{display:block}',
    '#bq-modal h3{font:700 20px "Space Grotesk",system-ui;margin:2px 0 6px;padding-right:30px}',
    '#bq-modal .lbl{font:500 11px "Space Grotesk",system-ui;letter-spacing:.14em;text-transform:uppercase;color:rgba(246,244,232,.55)}',
    '#bq-modal .x{position:absolute;top:12px;right:12px;background:none;border:none;color:rgba(246,244,232,.6);font-size:24px;cursor:pointer;width:36px;height:36px}',
    '#bq-modal .f{display:flex;flex-direction:column;gap:5px;margin-top:12px}#bq-modal .f label{font-size:12.5px;color:rgba(246,244,232,.62)}',
    '#bq-modal .f2{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '#bq-modal .opts{display:flex;gap:6px;flex-wrap:wrap}',
    '#bq-modal .opt{background:none;border:1px solid rgba(246,244,232,.2);color:#F6F4E8;border-radius:6px;padding:8px 11px;font-size:14px;cursor:pointer}',
    '#bq-modal .opt.on{background:#F6F4E8;color:#161616}#bq-modal .opt.out{opacity:.35;pointer-events:none}',
    '#bq-modal .opt small{opacity:.6;margin-left:4px}',
    '#bq-modal .rl{display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid rgba(246,244,232,.1)}',
    '#bq-modal .rl input{width:84px;text-align:right}',
    '#bq-modal .act{display:flex;gap:10px;justify-content:flex-end;margin-top:18px;flex-wrap:wrap}',
    '#bq-modal .bq-btn{background:#0F8F80;color:#fff;border:none;border-radius:6px;padding:11px 16px;font:700 14px "Space Grotesk",system-ui;cursor:pointer}',
    '#bq-modal .bq-btn[disabled]{opacity:.4;pointer-events:none}',
    '#bq-modal .bq-ln{background:none;border:1px solid rgba(246,244,232,.2);color:#F6F4E8;border-radius:6px;padding:10px 14px;font:600 13px "Space Grotesk",system-ui;cursor:pointer}',
    '#bq-modal .imgs{display:flex;gap:8px;flex-wrap:wrap}',
    '#bq-modal .imgs .ph{width:76px}',
    '#bq-modal .imgs .th{position:relative;width:76px;height:95px;border-radius:6px;background:#e9e9e6 center/cover}',
    '#bq-modal .imgs .tags{display:flex;flex-wrap:wrap;gap:3px;margin-top:4px}',
    '#bq-modal .imgs .tags button{background:none;border:1px solid rgba(246,244,232,.22);color:rgba(246,244,232,.6);border-radius:10px;padding:1px 6px;font-size:10.5px;cursor:pointer;max-width:76px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#bq-modal .imgs .tags button.on{background:#14A595;border-color:#14A595;color:#fff}',
    '#bq-modal .imgs .th button{position:absolute;top:2px;right:2px;background:#161616;color:#F6F4E8;border:none;border-radius:50%;width:20px;height:20px;font-size:13px;line-height:1;cursor:pointer}',
    '#bq-modal .hint{font-size:12.5px;color:rgba(246,244,232,.55);margin-top:4px}',
    '#bq-modal .err{color:#F58A1F;font-size:13px;min-height:18px;margin-top:8px}',
    '#bq-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#F6F4E8;color:#161616;font-size:14px;padding:10px 16px;border-radius:8px;z-index:10000;opacity:0;transition:opacity .2s;pointer-events:none;max-width:90vw}',
    '#bq-toast.on{opacity:1}#bq-toast.bad{background:#F58A1F}',
    '@media(max-width:560px){#bq-modal{top:auto;bottom:0;left:0;transform:none;width:100%;border-radius:14px 14px 0 0;max-height:92vh}#bq-modal .f2{grid-template-columns:1fr}}'
  ].join('\n');
  function injectCss() { if ($('#bq-css')) return; var s = document.createElement('style'); s.id = 'bq-css'; s.textContent = css; document.head.appendChild(s); }

  /* ---------- données ---------- */
  function loadAll() {
    var c = client(); if (!c) return Promise.resolve();
    loading = true; draw();
    return Promise.all([
      c.from('shop_products').select('*, variants:shop_variants(*)').order('sort'),
      c.from('shop_orders').select('*, items:shop_order_items(*)').neq('status', 'pending').order('created_at', { ascending: false }).limit(3000),
      c.from('shop_quotes').select('*').order('created_at', { ascending: false }).limit(200),
      c.from('shop_stock_moves').select('variant_id,delta,reason,created_at').order('created_at', { ascending: false }).limit(20000),
      c.from('shop_promos').select('*').order('created_at', { ascending: false })
    ]).then(function (r) {
      loading = false;
      r.slice(0, 3).forEach(function (x) { if (x.error) throw x.error; });
      P = r[0].data.map(function (p) { p.variants.sort(function (a, b) { return a.sort - b.sort; }); return p; });
      O = r[1].data; Q = r[2].data; M = r[3].error ? [] : r[3].data; R = r[4].error ? [] : r[4].data;
      draw();
    }).catch(function (e) { loading = false; draw(); fail(e); });
  }

  /* ---------- rendu ---------- */
  function draw() {
    var p = panel(); if (!p) return;
    if (loading && !P.length) { p.innerHTML = '<div class="spinner"></div>'; return; }
    var units = P.filter(function (x) { return x.status === 'active'; }).reduce(function (a, x) { return a + total(x); }, 0);
    var low = P.filter(needsRestock).length;
    var value = P.filter(function (x) { return x.status !== 'hidden'; }).reduce(function (a, x) { return a + total(x) * x.price_cents; }, 0);
    var todo = O.filter(function (o) { return o.status === 'paid' || o.status === 'preparing' || o.status === 'ready' || o.refund_status === 'failed'; }).length;
    var newQ = Q.filter(function (q) { return q.status === 'new'; }).length;
    var h = '<div class="bq-head"><h2>Boutique</h2><a href="' + SITE + '/shop" target="_blank" rel="noopener">Voir le shop ↗</a></div>' +
      '<div class="bq-stats"><div><b>' + units + '</b>pièces en vente</div><div><b>' + eur(value).replace(',00', '') + '</b>valeur du stock (prix public)</div><div><b>' + low + '</b>produits à réapprovisionner</div>' +
      '<div><b>' + todo + '</b>commandes à traiter</div><div><b>' + newQ + '</b>nouveaux devis</div></div>' +
      '<div class="bq-tabs">' + [['stock', 'Stock'], ['sales', 'Ventes'], ['promos', 'Codes promo'], ['orders', 'Commandes' + (todo ? ' (' + todo + ')' : '')], ['quotes', 'Devis pro' + (newQ ? ' (' + newQ + ')' : '')], ['vitrine', 'Vitrine']].map(function (t) {
        return '<button type="button" data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div>';
    h += tab === 'stock' ? drawStock() : tab === 'sales' ? drawSales() : tab === 'promos' ? drawPromos() : tab === 'orders' ? drawOrders() : tab === 'vitrine' ? '<div id="bq-vt-host"></div>' : drawQuotes();
    p.innerHTML = h;
    if (tab === 'vitrine') {
      var vh = document.getElementById('bq-vt-host');
      if (window.UDShopVitrine) UDShopVitrine.draw(vh, { client: client, products: function () { return P; }, toast: toast, fail: fail });
      else vh.innerHTML = '<div class="bq-empty">La vitrine ne s’est pas chargée. Recharge la page.</div>';
    }
    $$('[data-tab]', p).forEach(function (b) { b.onclick = function () {
      if (tab === 'vitrine' && b.dataset.tab !== 'vitrine' && window.UDShopVitrine && UDShopVitrine.dirty() && !confirm('Tu as des modifications de vitrine non publiées. Elles restent en brouillon tant que l’app est ouverte. Continuer ?')) return;
      tab = b.dataset.tab; draw(); }; });
    bind(p);
  }

  // Produit en vente (ou bientôt en stock) dont au moins une taille est à 0 ou presque
  function needsRestock(p) { return p.status !== 'hidden' && p.variants.some(function (v) { return v.stock <= LOW; }); }
  function soldOut(p) { return p.status === 'active' && total(p) === 0; }

  function drawStock() {
    var F = [['all', 'Tous'], ['restock', 'À réapprovisionner'], ['out', 'Épuisés'], ['hidden', 'Masqués']];
    var list = P.filter(function (p) {
      if (sFilter === 'restock') return needsRestock(p);
      if (sFilter === 'out') return soldOut(p);
      if (sFilter === 'hidden') return p.status === 'hidden';
      return true;
    });
    var outN = P.filter(soldOut).length;
    var h = (outN ? '<div class="bq-card" style="border-color:#F58A1F"><b>' + outN + ' produit' + (outN > 1 ? 's' : '') + ' en vente sans aucune pièce en stock</b><div class="bq-sub">Ils s’affichent « épuisé » sur le site. Clique sur « Inventaire » pour saisir les quantités que tu as réellement.</div></div>' : '') +
      '<div class="bq-row" style="justify-content:space-between;margin-bottom:12px"><span class="bq-sub">Le stock baisse tout seul quand une commande est payée sur SumUp. « Inventaire » remplace les quantités par celles comptées ; « Réceptionner » les ajoute.</span>' +
      '<span class="bq-row" style="gap:8px"><button type="button" class="bq-ln" data-csv>Export CSV</button><button type="button" class="bq-ln" data-new>+ Nouveau produit</button></span></div>' +
      '<div class="bq-chips">' + F.map(function (f) { return '<button type="button" data-sf="' + f[0] + '" class="' + (sFilter === f[0] ? 'on' : '') + '">' + f[1] + '</button>'; }).join('') + '</div>';
    if (!list.length) return h + '<div class="bq-empty">' + (P.length ? 'Aucun produit ici.' : 'Aucun produit.') + '</div>';
    return h + list.map(function (p) {
      var colors = []; p.variants.forEach(function (v) { if (colors.indexOf(v.color) < 0) colors.push(v.color); });
      var stk = colors.map(function (c) {
        return (c ? '<div class="bq-col">' + esc(c) + '</div>' : '') + '<div class="bq-stk">' + p.variants.filter(function (v) { return v.color === c; }).map(function (v) {
          return '<div class="bq-sz' + (v.stock === 0 ? ' zero' : v.stock <= LOW ? ' low' : '') + '">' + esc(short(v.size)) +
            '<div class="c"><button type="button" data-adj="' + v.id + '" data-d="-1" aria-label="Retirer un ' + esc(v.size) + '">−</button><span>' + v.stock + '</span><button type="button" data-adj="' + v.id + '" data-d="1" aria-label="Ajouter un ' + esc(v.size) + '">+</button></div></div>';
        }).join('') + '</div>';
      }).join('');
      return '<div class="bq-card"><div class="bq-row">' +
        '<div class="bq-th" style="background-image:url(\'' + esc(p.images[0] || '') + '\')"></div>' +
        '<div class="bq-grow"><div class="bq-name">' + esc(p.name) + '</div><div class="bq-sub">' + eur(p.price_cents) + ' · ' + total(p) + ' en stock</div></div>' +
        '<select data-status="' + p.id + '" aria-label="Statut de ' + esc(p.name) + '">' + STATUS.map(function (s) { return '<option value="' + s[0] + '"' + (p.status === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
        '<button type="button" class="bq-btn" data-inv="' + p.id + '">Inventaire</button>' +
        '<button type="button" class="bq-ln" data-recv="' + p.id + '">Réceptionner</button>' +
        '<button type="button" class="bq-ln" data-sale="' + p.id + '"' + (total(p) ? '' : ' disabled') + '>Vente en salle</button>' +
        '<button type="button" class="bq-ln" data-edit="' + p.id + '">Modifier</button>' +
        '</div>' + stk + '</div>';
    }).join('');
  }

  function drawOrders() {
    var F = [['todo', 'À traiter'], ['web', 'Site'], ['salle', 'En salle'], ['all', 'Toutes']];
    var list = O.filter(function (o) {
      if (oFilter === 'todo') return o.status === 'paid' || o.status === 'preparing' || o.status === 'ready' || o.refund_status === 'failed';
      if (oFilter === 'web') return o.channel === 'web';
      if (oFilter === 'salle') return o.channel === 'salle';
      return true;
    });
    var h = '<div class="bq-chips">' + F.map(function (f) { return '<button type="button" data-of="' + f[0] + '" class="' + (oFilter === f[0] ? 'on' : '') + '">' + f[1] + '</button>'; }).join('') + '</div>';
    if (!list.length) return h + '<div class="bq-empty">Aucune commande ici.</div>';
    return h + list.map(function (o) {
      var st = OST[o.status] || [o.status, ''];
      var its = (o.items || []).map(function (i) { return i.qty + ' × ' + esc(i.product_name) + (i.color ? ' ' + esc(i.color) : '') + ' · ' + esc(i.size); }).join('<br>');
      var addr = o.address ? [o.address.line1, o.address.line2, (o.address.zip || '') + ' ' + (o.address.city || '')].filter(function (x) { return x && x.trim(); }).map(esc).join(', ') : '';
      var opts = o.channel === 'salle' ? ['done', 'cancelled'] : ['paid', 'preparing', o.delivery === 'poste' ? 'shipped' : 'ready', 'done', 'cancelled'];
      if (o.cancel_reason) opts = ['cancelled'];
      if (opts.indexOf(o.status) < 0) opts.unshift(o.status);
      return '<div class="bq-card"><div class="bq-row">' +
        '<div class="bq-grow"><div class="bq-name">' + esc(o.number) + ' · ' + eur(o.total_cents) + '</div><div class="bq-sub">' + d8(o.paid_at || o.created_at) + ' · ' +
        (o.channel === 'salle' ? 'Vente en salle · ' + (o.payment_method === 'cash' ? 'espèces' : 'terminal SumUp') : esc(o.customer_name) + (o.email ? ' · <a href="mailto:' + esc(o.email) + '">' + esc(o.email) + '</a>' : '') + (o.phone ? ' · <a href="tel:' + esc(o.phone) + '">' + esc(o.phone) + '</a>' : '')) + '</div></div>' +
        (o.refund_status === 'failed' ? '<span class="bq-pill warn">Remboursement à faire</span>' : o.refund_status === 'done' ? '<span class="bq-pill off">Remboursée</span>' : o.refund_status === 'pending' ? '<span class="bq-pill warn">Remboursement en cours</span>' : '') +
        '<span class="bq-pill ' + st[1] + '">' + st[0] + '</span>' +
        '<select data-ost="' + o.id + '" aria-label="Statut de ' + esc(o.number) + '">' + opts.map(function (k) { return '<option value="' + k + '"' + (o.status === k ? ' selected' : '') + '>' + (OST[k] ? OST[k][0] : k) + '</option>'; }).join('') + '</select>' +
        '</div><div class="bq-items">' + its + '</div>' +
        (o.discount_cents ? '<div class="bq-sub">Code promo ' + esc(o.promo_code) + ' · −' + eur(o.discount_cents) + ' sur ' + eur(o.subtotal_cents) + '</div>' : '') +
        (o.channel === 'web' ? '<div class="bq-sub">' + (o.delivery === 'poste' ? 'Livraison : ' + addr + (o.shipping_cents ? ' · port ' + eur(o.shipping_cents) : ' · port offert') : 'Retrait CrossFit Sandglass') + (o.sumup_transaction_code ? ' · SumUp ' + esc(o.sumup_transaction_code) : '') + '</div>' : '') +
        (o.cancel_reason ? '<div class="bq-sub" style="color:#F58A1F">Annulée : dernière pièce prise par un autre client (' + esc(o.cancel_reason) + ')' + (o.refund_status === 'failed' ? ' · rembourser ' + eur(o.total_cents) + ' depuis SumUp (transaction ' + esc(o.sumup_transaction_code || '?') + '), puis <button type="button" class="bq-ln" style="padding:3px 8px" data-refunded="' + o.id + '">Marquer remboursée</button>' : '') + '</div>' : '') +
        (o.tracking ? '<div class="bq-sub">Suivi : ' + esc(o.tracking) + '</div>' : '') +
        (o.notified_at ? '<div class="bq-sub">Client prévenu le ' + d8(o.notified_at) + '</div>' : '') +
        (o.admin_note ? '<div class="bq-sub" style="color:#F58A1F">' + esc(o.admin_note) + '</div>' : '') +
        '</div>';
    }).join('');
  }

  /* ---------- ventes et inventaire de fin de mois ---------- */
  var SOLD = ['paid', 'preparing', 'ready', 'shipped', 'done'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function odate(o) { return new Date(o.paid_at || o.created_at); }
  function monthStart(y, m) { return new Date(y, m, 1); }
  function chips(list, cur, attr) { return '<div class="bq-chips">' + list.map(function (f) { return '<button type="button" ' + attr + '="' + esc(f[0]) + '" class="' + (cur === f[0] ? 'on' : '') + '">' + esc(f[1]) + '</button>'; }).join('') + '</div>'; }
  function periodRange() {
    var n = new Date(), y = n.getFullYear(), m = n.getMonth();
    if (vPeriod === 'month') return [monthStart(y, m), null];
    if (vPeriod === 'prev') return [monthStart(y, m - 1), monthStart(y, m)];
    if (vPeriod === 'year') return [new Date(y, 0, 1), null];
    return [null, null];
  }
  function salesList() {
    var r = periodRange();
    return O.filter(function (o) {
      if (SOLD.indexOf(o.status) < 0) return false;
      if (vChan !== 'all' && o.channel !== vChan) return false;
      var d = odate(o); if (r[0] && d < r[0]) return false; if (r[1] && d >= r[1]) return false;
      if (vProd !== 'all' && !(o.items || []).some(function (i) { return i.product_name === vProd; })) return false;
      return true;
    });
  }
  function itemsOf(o) { return (o.items || []).filter(function (i) { return vProd === 'all' || i.product_name === vProd; }); }

  function drawSales() {
    var h = chips([['sales', 'Ventes'], ['inv', 'Inventaire de fin de mois']], vView, 'data-vv');
    return h + (vView === 'inv' ? drawInv() : drawSalesList());
  }
  function drawSalesList() {
    var names = []; O.forEach(function (o) { if (SOLD.indexOf(o.status) >= 0) (o.items || []).forEach(function (i) { if (names.indexOf(i.product_name) < 0) names.push(i.product_name); }); });
    names.sort(function (a, b) { return a.localeCompare(b, 'fr'); });
    if (vProd !== 'all' && names.indexOf(vProd) < 0) vProd = 'all';
    var h = '<div class="bq-row" style="gap:8px;margin-bottom:6px">' +
      '<select data-vperiod aria-label="Période">' + [['month', 'Ce mois-ci'], ['prev', 'Mois dernier'], ['year', 'Cette année'], ['all', 'Depuis le début']].map(function (o) { return '<option value="' + o[0] + '"' + (vPeriod === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select data-vchan aria-label="Canal">' + [['all', 'Site et salle'], ['web', 'Site uniquement'], ['salle', 'Salle uniquement']].map(function (o) { return '<option value="' + o[0] + '"' + (vChan === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select data-vprod aria-label="Produit"><option value="all">Tous les produits</option>' + names.map(function (n) { return '<option value="' + esc(n) + '"' + (vProd === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>' +
      '<span class="bq-grow"></span><button type="button" class="bq-ln" data-vcsv>Export CSV</button></div>';
    var list = salesList();
    if (!list.length) return h + '<div class="bq-empty">Aucune vente sur cette période.</div>';
    var pcs = 0, ca = 0, by = {};
    list.forEach(function (o) { itemsOf(o).forEach(function (i) {
      pcs += i.qty; ca += i.qty * i.unit_price_cents;
      var x = by[i.product_name] || (by[i.product_name] = { q: 0, ca: 0 }); x.q += i.qty; x.ca += i.qty * i.unit_price_cents;
    }); });
    var cashed = list.reduce(function (a, o) { return a + (o.total_cents || 0); }, 0);
    var disc = list.reduce(function (a, o) { return a + (o.discount_cents || 0); }, 0);
    h += '<div class="bq-stats" style="margin-top:6px"><div><b>' + list.length + '</b>vente' + (list.length > 1 ? 's' : '') + '</div><div><b>' + pcs + '</b>pièces</div><div><b>' + eur(ca) + '</b>chiffre articles</div>' +
      (vProd === 'all' ? '<div><b>' + eur(cashed) + '</b>encaissé (livraison incluse, remises déduites)</div>' + (disc ? '<div><b>' + eur(disc) + '</b>remises</div>' : '') : '') + '</div>';
    var rows = Object.keys(by).sort(function (a, b) { return by[b].q - by[a].q; });
    h += '<div class="bq-card" style="padding:4px 16px"><div class="bq-mv bq-sub"><span class="bq-grow">Par produit</span><span class="a">Pièces</span><span class="a" style="min-width:80px;text-align:right">Chiffre</span></div>' + rows.map(function (n) {
      return '<div class="bq-mv"><span class="bq-grow">' + esc(n) + '</span><span class="q">' + by[n].q + '</span><span class="a" style="min-width:80px;text-align:right">' + eur(by[n].ca) + '</span></div>';
    }).join('') + '</div>';
    h += '<div class="bq-card" style="padding:4px 16px">' + list.map(function (o) {
      var its = itemsOf(o).map(function (i) { return i.qty + ' × ' + esc(i.product_name) + (i.color ? ' ' + esc(i.color) : '') + ' · ' + esc(i.size); }).join('<br>');
      return '<div class="bq-mv"><span class="d">' + d8(odate(o)) + '</span><span class="bq-grow">' + its +
        '<div class="bq-sub">' + esc(o.number) + ' · ' + (o.channel === 'salle' ? 'Vente en salle' : 'Site') + (o.customer_name ? ' · ' + esc(o.customer_name) : '') + (o.promo_code ? ' · code ' + esc(o.promo_code) : '') + '</div></span>' +
        '<span class="a" style="min-width:80px;text-align:right;color:#F6F4E8">' + eur(o.total_cents) + '</span></div>';
    }).join('') + '</div>';
    return h;
  }

  // Le stock à une date se déduit du stock actuel moins tout ce qui a bougé depuis (journal des mouvements) :
  // l'inventaire de chaque fin de mois s'arrête donc tout seul, sans saisie.
  function journalStart() { return M.length ? new Date(M[M.length - 1].created_at) : null; }
  function closedMonths() {
    var js = journalStart(), n = new Date(), out = [];
    if (!js) return out;
    for (var d = monthStart(n.getFullYear(), n.getMonth()); ; d = monthStart(d.getFullYear(), d.getMonth() - 1)) {
      var start = monthStart(d.getFullYear(), d.getMonth() - 1);
      if (d <= js) break;
      out.push({ key: start.getFullYear() + '-' + (start.getMonth() + 1), label: MOIS[start.getMonth()] + ' ' + start.getFullYear(), start: start, end: d });
      if (out.length > 36) break;
    }
    return out;
  }
  function invRows(mo) {
    var end = mo ? mo.end : null, after = {}, sold = {};
    if (end) M.forEach(function (m) {
      var t = new Date(m.created_at);
      if (t >= end && m.variant_id) after[m.variant_id] = (after[m.variant_id] || 0) + m.delta;
      if (t >= mo.start && t < end && m.variant_id && (m.reason === 'vente_web' || m.reason === 'vente_salle')) sold[m.variant_id] = (sold[m.variant_id] || 0) - m.delta;
    });
    return P.filter(function (p) { return !end || new Date(p.created_at) < end; }).map(function (p) {
      var vs = p.variants.map(function (v) { return { v: v, s: Math.max(0, v.stock - (after[v.id] || 0)), sold: sold[v.id] || 0 }; });
      return { p: p, vs: vs, n: vs.reduce(function (a, x) { return a + x.s; }, 0), sold: vs.reduce(function (a, x) { return a + x.sold; }, 0) };
    });
  }
  function drawInv() {
    var ms = closedMonths(), mo = null;
    if (vInv !== 'now') { mo = ms.filter(function (x) { return x.key === vInv; })[0] || ms[0] || null; if (!mo) vInv = 'now'; }
    var h = '<div class="bq-sub" style="margin-bottom:10px">Arrêté automatiquement le dernier jour de chaque mois à minuit, à partir des ventes, réceptions et ajustements enregistrés. Rien à saisir.</div>' +
      chips(ms.map(function (x) { return [x.key, 'Fin ' + x.label]; }).concat([['now', 'Aujourd’hui']]), mo ? mo.key : 'now', 'data-vinv');
    if (!ms.length) { var n = new Date(), last = new Date(n.getFullYear(), n.getMonth() + 1, 0); h += '<div class="bq-sub" style="margin-bottom:10px">Premier inventaire de fin de mois : ' + last.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + ' au soir. En attendant, voici le stock d’aujourd’hui.</div>'; }
    var rows = invRows(mo), pcs = 0, val = 0, sold = 0;
    rows.forEach(function (r) { pcs += r.n; val += r.n * r.p.price_cents; sold += r.sold; });
    h += '<div class="bq-row" style="justify-content:space-between"><div class="bq-stats" style="margin:6px 0 12px"><div><b>' + pcs + '</b>pièces en stock</div><div><b>' + eur(val).replace(',00', '') + '</b>valeur (prix public)</div>' + (mo ? '<div><b>' + sold + '</b>pièces vendues en ' + esc(MOIS[mo.start.getMonth()]) + '</div>' : '') + '</div>' +
      '<button type="button" class="bq-ln" data-icsv>Export CSV</button></div>';
    return h + rows.map(function (r) {
      return '<div class="bq-card"><div class="bq-row"><div class="bq-grow"><div class="bq-name">' + esc(r.p.name) + '</div><div class="bq-sub">' + r.n + ' en stock' + (mo && r.sold ? ' · ' + r.sold + ' vendu' + (r.sold > 1 ? 's' : '') + ' dans le mois' : '') + '</div></div></div>' +
        '<div class="bq-stk">' + r.vs.map(function (x) {
          return '<div class="bq-sz' + (x.s === 0 ? ' zero' : '') + '">' + esc((x.v.color ? x.v.color + ' ' : '') + short(x.v.size)) + '<div class="c"><span>' + x.s + '</span></div></div>';
        }).join('') + '</div></div>';
    }).join('');
  }
  function csvDownload(rows, name) {
    var csv = '﻿' + rows.map(function (r) { return r.map(function (x) { x = String(x == null ? '' : x); return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(';'); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function money(c) { return ((c || 0) / 100).toFixed(2).replace('.', ','); }
  function exportSales() {
    var rows = [['Date', 'Commande', 'Canal', 'Client', 'Produit', 'Coloris', 'Taille', 'Quantité', 'Prix unitaire', 'Total ligne', 'Code promo']];
    salesList().forEach(function (o) { itemsOf(o).forEach(function (i) {
      rows.push([odate(o).toLocaleDateString('fr-FR'), o.number, o.channel === 'salle' ? 'Salle' : 'Site', o.customer_name || '', i.product_name, i.color, i.size, i.qty, money(i.unit_price_cents), money(i.qty * i.unit_price_cents), o.promo_code || '']);
    }); });
    csvDownload(rows, 'ventes-boutique.csv');
  }
  function exportInv() {
    var ms = closedMonths(), mo = vInv === 'now' ? null : (ms.filter(function (x) { return x.key === vInv; })[0] || ms[0] || null);
    var rows = [['Produit', 'Coloris', 'Taille', 'Stock', 'Vendus dans le mois', 'Prix', 'Valeur']];
    invRows(mo).forEach(function (r) { r.vs.forEach(function (x) { rows.push([r.p.name, x.v.color, x.v.size, x.s, mo ? x.sold : '', money(r.p.price_cents), money(x.s * r.p.price_cents)]); }); });
    csvDownload(rows, 'inventaire-' + (mo ? mo.key : 'aujourdhui') + '.csv');
  }

  /* ---------- codes promo ---------- */
  function promoLabel(r) { return r.kind === 'percent' ? '−' + r.value + ' %' : '−' + eur(r.value); }
  function dfr(s) { return s ? new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; }
  function promoState(r) {
    var now = Date.now();
    if (!r.active) return ['Désactivé', 'off'];
    if (r.ends_at && new Date(r.ends_at).getTime() < now) return ['Expiré', 'off'];
    if (r.max_uses && r.uses >= r.max_uses) return ['Épuisé', 'off'];
    if (r.starts_at && new Date(r.starts_at).getTime() > now) return ['Programmé', 'prep'];
    return ['Actif', 'new'];
  }
  function drawPromos() {
    var h = '<div class="bq-row" style="justify-content:space-between;margin-bottom:12px"><span class="bq-sub">Un code par commande, sur le site uniquement. La remise porte sur les articles, jamais sur la livraison. Une utilisation est comptée au paiement confirmé.</span>' +
      '<button type="button" class="bq-btn" data-pnew>+ Nouveau code</button></div>';
    if (!R.length) return h + '<div class="bq-empty">Aucun code promo pour l’instant.</div>';
    var names = {}; P.forEach(function (p) { names[p.id] = p.name; });
    var sales = {}; O.forEach(function (o) { if (o.promo_code && ['paid', 'preparing', 'ready', 'shipped', 'done'].indexOf(o.status) >= 0) { var x = sales[o.promo_code] || (sales[o.promo_code] = { n: 0, d: 0, t: 0 }); x.n++; x.d += o.discount_cents || 0; x.t += o.total_cents || 0; } });
    return h + R.map(function (r) {
      var st = promoState(r), sc = sales[r.code];
      var scope = (r.product_ids || []).length ? (r.product_ids || []).map(function (id) { return esc(names[id] || 'produit supprimé'); }).join(', ') : 'Tous les produits';
      var lim = [];
      if (r.starts_at || r.ends_at) lim.push(r.starts_at && r.ends_at ? 'du ' + dfr(r.starts_at) + ' au ' + dfr(r.ends_at) : r.starts_at ? 'à partir du ' + dfr(r.starts_at) : 'jusqu’au ' + dfr(r.ends_at));
      if (r.min_cents) lim.push('dès ' + eur(r.min_cents) + ' d’achat');
      return '<div class="bq-card"><div class="bq-row">' +
        '<div class="bq-grow"><div class="bq-name" style="font-family:\'Space Grotesk\',system-ui;letter-spacing:.04em">' + esc(r.code) + ' <span style="font-family:Inter,system-ui;letter-spacing:0;color:#14A595">' + promoLabel(r) + '</span></div>' +
        '<div class="bq-sub">' + scope + (lim.length ? ' · ' + lim.join(' · ') : '') + '</div>' +
        '<div class="bq-sub">' + r.uses + (r.max_uses ? ' / ' + r.max_uses : '') + ' utilisation' + (r.uses > 1 ? 's' : '') + (sc ? ' · ' + eur(sc.d) + ' de remise · ' + eur(sc.t) + ' encaissés' : '') + (r.note ? ' · ' + esc(r.note) : '') + '</div></div>' +
        '<span class="bq-pill ' + st[1] + '">' + st[0] + '</span>' +
        '<button type="button" class="bq-ln" data-ptog="' + r.id + '">' + (r.active ? 'Désactiver' : 'Activer') + '</button>' +
        '<button type="button" class="bq-ln" data-pedit="' + r.id + '">Modifier</button>' +
        (r.uses ? '' : '<button type="button" class="bq-ln" data-pdel="' + r.id + '" aria-label="Supprimer ' + esc(r.code) + '">Supprimer</button>') +
        '</div></div>';
    }).join('');
  }
  function byR(id) { return R.filter(function (r) { return r.id === id; })[0]; }
  function dayIso(d, end) { if (!d) return null; var x = new Date(d + 'T00:00:00'); if (end) x.setHours(23, 59, 59, 999); return x.toISOString(); }
  function isoDay(s) { if (!s) return ''; var d = new Date(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function openPromo(r) {
    var isNew = !r;
    var d = r ? JSON.parse(JSON.stringify(r)) : { code: '', kind: 'percent', value: 10, product_ids: [], min_cents: 0, starts_at: null, ends_at: null, max_uses: null, active: true, note: '' };
    var groups = CATS.map(function (c) { return [c, P.filter(function (p) { return p.category === c[0]; })]; }).filter(function (g) { return g[1].length; });
    var m = modal('<div class="lbl">' + (isNew ? 'Nouveau code promo' : 'Modifier le code') + '</div><h3>' + esc(d.code || 'Code promo') + '</h3>' +
      '<div class="f"><label>Code (lettres, chiffres, - ou _)</label><input id="pr-code" maxlength="30" value="' + esc(d.code) + '" style="text-transform:uppercase" placeholder="NOEL15"></div>' +
      '<div class="f2"><div class="f"><label>Type de remise</label><select id="pr-kind"><option value="percent"' + (d.kind === 'percent' ? ' selected' : '') + '>Pourcentage (%)</option><option value="amount"' + (d.kind === 'amount' ? ' selected' : '') + '>Montant fixe (€)</option></select></div>' +
      '<div class="f"><label id="pr-vl">' + (d.kind === 'percent' ? 'Remise (%)' : 'Remise (€)') + '</label><input id="pr-val" type="number" min="0" step="' + (d.kind === 'percent' ? '1' : '0.01') + '" value="' + (d.kind === 'percent' ? d.value : (d.value / 100).toFixed(2)) + '"></div></div>' +
      '<div class="f"><label>Produits concernés</label><label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" id="pr-all"' + (d.product_ids.length ? '' : ' checked') + ' style="width:16px;height:16px;accent-color:#14A595">Tous les produits</label>' +
      '<div id="pr-prods" style="' + (d.product_ids.length ? '' : 'display:none;') + 'margin-top:6px">' + groups.map(function (g) {
        return '<div class="hint" style="margin-top:8px">' + esc(g[0][1]) + '</div>' + g[1].map(function (p) {
          return '<label style="display:flex;gap:8px;align-items:center;padding:4px 0;cursor:pointer"><input type="checkbox" data-pp="' + p.id + '"' + (d.product_ids.indexOf(p.id) >= 0 ? ' checked' : '') + ' style="width:16px;height:16px;accent-color:#14A595">' + esc(p.name) + (p.status === 'hidden' ? ' <span class="hint">(masqué)</span>' : '') + '</label>';
        }).join('');
      }).join('') + '</div></div>' +
      '<div class="f2"><div class="f"><label>Valable à partir du (facultatif)</label><input id="pr-start" type="date" value="' + isoDay(d.starts_at) + '"></div>' +
      '<div class="f"><label>Jusqu’au (inclus, facultatif)</label><input id="pr-end" type="date" value="' + isoDay(d.ends_at) + '"></div></div>' +
      '<div class="f2"><div class="f"><label>Utilisations max (facultatif)</label><input id="pr-max" type="number" min="1" step="1" value="' + (d.max_uses || '') + '" placeholder="Illimité"></div>' +
      '<div class="f"><label>Panier minimum en € (facultatif)</label><input id="pr-min" type="number" min="0" step="0.01" value="' + (d.min_cents ? (d.min_cents / 100).toFixed(2) : '') + '" placeholder="Aucun"></div></div>' +
      '<div class="f"><label>Note interne (facultatif)</label><input id="pr-note" maxlength="120" value="' + esc(d.note || '') + '" placeholder="Ex. offre Noël Instagram"></div>' +
      (isNew ? '' : '<div class="hint" style="margin-top:10px">Déjà utilisé ' + d.uses + ' fois.</div>') +
      '<div class="err" id="bq-err"></div><div class="act"><button type="button" class="bq-btn" id="bq-ok">' + (isNew ? 'Créer le code' : 'Enregistrer') + '</button></div>');
    $('#pr-kind', m).onchange = function () {
      var pct = this.value === 'percent'; $('#pr-vl', m).textContent = pct ? 'Remise (%)' : 'Remise (€)'; $('#pr-val', m).step = pct ? '1' : '0.01';
    };
    $('#pr-all', m).onchange = function () { $('#pr-prods', m).style.display = this.checked ? 'none' : ''; };
    $('#bq-ok', m).onclick = function () {
      var err = $('#bq-err'), code = $('#pr-code', m).value.trim().toUpperCase().replace(/\s+/g, ''), kind = $('#pr-kind', m).value;
      var raw = parseFloat(String($('#pr-val', m).value).replace(',', '.')) || 0;
      var value = kind === 'percent' ? Math.round(raw) : Math.round(raw * 100);
      var prods = $('#pr-all', m).checked ? [] : $$('[data-pp]', m).filter(function (i) { return i.checked; }).map(function (i) { return i.dataset.pp; });
      var start = $('#pr-start', m).value, end = $('#pr-end', m).value, max = parseInt($('#pr-max', m).value, 10);
      var min = Math.round((parseFloat(String($('#pr-min', m).value).replace(',', '.')) || 0) * 100);
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) { err.textContent = 'Le code doit faire 3 à 30 caractères : lettres sans accent, chiffres, - ou _.'; return; }
      if (!(value > 0) || (kind === 'percent' && value > 100)) { err.textContent = kind === 'percent' ? 'La remise doit être entre 1 et 100 %.' : 'Indique un montant de remise.'; return; }
      if (!$('#pr-all', m).checked && !prods.length) { err.textContent = 'Coche au moins un produit, ou « Tous les produits ».'; return; }
      if (start && end && end < start) { err.textContent = 'La date de fin est avant la date de début.'; return; }
      var row = { code: code, kind: kind, value: value, product_ids: prods, min_cents: min, starts_at: dayIso(start), ends_at: dayIso(end, true), max_uses: max > 0 ? max : null, note: $('#pr-note', m).value.trim() || null };
      var btn = this; btn.disabled = true; err.textContent = '';
      var c = client(), q = isNew ? c.from('shop_promos').insert(row) : c.from('shop_promos').update(row).eq('id', d.id);
      q.then(function (x) {
        if (x.error) { btn.disabled = false; err.textContent = /duplicate|unique/i.test(x.error.message) ? 'Ce code existe déjà.' : x.error.message; return; }
        closeModal(); toast(isNew ? 'Code ' + code + ' créé' : 'Code ' + code + ' enregistré'); loadAll();
      });
    };
  }

  function exportCsv() {
    var rows = [['Produit', 'Statut', 'Coloris', 'Taille', 'Stock', 'Prix (€)']];
    var stl = {}; STATUS.forEach(function (s) { stl[s[0]] = s[1]; });
    P.forEach(function (p) { p.variants.forEach(function (v) { rows.push([p.name, stl[p.status] || p.status, v.color, v.size, v.stock, (p.price_cents / 100).toFixed(2).replace('.', ',')]); }); });
    var csv = '\ufeff' + rows.map(function (r) { return r.map(function (x) { x = String(x); return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(';'); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'stock-boutique-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function drawQuotes() {
    if (!Q.length) return '<div class="bq-empty">Aucune demande de devis pour l’instant. Le formulaire est sur ' + SITE.replace('https://', '') + '/pro.</div>';
    return Q.map(function (q) {
      var what = (q.items || []).map(function (i) { return esc(i.support) + ' ×' + (i.qty || '?'); }).join(', ');
      return '<div class="bq-card"><div class="bq-row"><div class="bq-grow"><div class="bq-name">' + esc(q.structure) + '</div>' +
        '<div class="bq-sub">' + d8(q.created_at) + ' · ' + esc(q.contact) + ' · <a href="mailto:' + esc(q.email) + '">' + esc(q.email) + '</a>' + (q.phone ? ' · <a href="tel:' + esc(q.phone) + '">' + esc(q.phone) + '</a>' : '') + '</div></div>' +
        '<select data-qst="' + q.id + '" aria-label="Statut du devis">' + Object.keys(QST).map(function (k) { return '<option value="' + k + '"' + (q.status === k ? ' selected' : '') + '>' + QST[k] + '</option>'; }).join('') + '</select></div>' +
        '<div class="bq-items">' + what + '</div>' +
        '<div class="bq-sub">Technique : ' + esc((q.techniques || []).join(', ') || 'à conseiller') + (q.placement ? ' · Emplacement : ' + esc(q.placement) : '') + (q.wanted_date ? ' · Pour le ' + esc(q.wanted_date.split('-').reverse().join('/')) : '') + '</div>' +
        (q.message ? '<div style="margin-top:8px;white-space:pre-wrap">' + esc(q.message) + '</div>' : '') +
        (q.logo_path ? '<div style="margin-top:10px"><button type="button" class="bq-ln" data-logo="' + esc(q.logo_path) + '">Voir le logo</button></div>' : '') +
        '</div>';
    }).join('');
  }

  function byP(id) { return P.filter(function (p) { return p.id === id; })[0]; }
  function bind(root) {
    var c = client();
    $$('[data-adj]', root).forEach(function (b) {
      b.onclick = function () {
        b.disabled = true;
        c.rpc('shop_adjust_stock', { p_variant: b.dataset.adj, p_delta: +b.dataset.d }).then(function (r) {
          b.disabled = false; if (r.error) return fail(r.error);
          P.forEach(function (p) { p.variants.forEach(function (v) { if (v.id === b.dataset.adj) v.stock = r.data; }); }); draw();
        });
      };
    });
    $$('[data-status]', root).forEach(function (s) {
      s.onchange = function () {
        c.from('shop_products').update({ status: s.value, updated_at: new Date().toISOString() }).eq('id', s.dataset.status).then(function (r) {
          if (r.error) return fail(r.error); byP(s.dataset.status).status = s.value; draw();
          toast(s.value === 'active' ? 'En vente sur le site' : s.value === 'hidden' ? 'Masqué du site' : 'Affiché « Bientôt en stock »');
        });
      };
    });
    $$('[data-sale]', root).forEach(function (b) { b.onclick = function () { openSale(byP(b.dataset.sale)); }; });
    $$('[data-recv]', root).forEach(function (b) { b.onclick = function () { openRecv(byP(b.dataset.recv)); }; });
    $$('[data-inv]', root).forEach(function (b) { b.onclick = function () { openInv(byP(b.dataset.inv)); }; });
    $$('[data-sf]', root).forEach(function (b) { b.onclick = function () { sFilter = b.dataset.sf; draw(); }; });
    $$('[data-vv]', root).forEach(function (b) { b.onclick = function () { vView = b.dataset.vv; draw(); }; });
    $$('[data-vinv]', root).forEach(function (b) { b.onclick = function () { vInv = b.dataset.vinv; draw(); }; });
    $$('[data-vperiod]', root).forEach(function (s) { s.onchange = function () { vPeriod = s.value; draw(); }; });
    $$('[data-vchan]', root).forEach(function (s) { s.onchange = function () { vChan = s.value; draw(); }; });
    $$('[data-vprod]', root).forEach(function (s) { s.onchange = function () { vProd = s.value; draw(); }; });
    $$('[data-vcsv]', root).forEach(function (b) { b.onclick = exportSales; });
    $$('[data-icsv]', root).forEach(function (b) { b.onclick = exportInv; });
    $$('[data-csv]', root).forEach(function (b) { b.onclick = exportCsv; });
    $$('[data-pnew]', root).forEach(function (b) { b.onclick = function () { openPromo(null); }; });
    $$('[data-pedit]', root).forEach(function (b) { b.onclick = function () { openPromo(byR(b.dataset.pedit)); }; });
    $$('[data-ptog]', root).forEach(function (b) {
      b.onclick = function () {
        var r = byR(b.dataset.ptog); b.disabled = true;
        c.from('shop_promos').update({ active: !r.active }).eq('id', r.id).then(function (x) {
          b.disabled = false; if (x.error) return fail(x.error); r.active = !r.active; draw(); toast('Code ' + r.code + (r.active ? ' activé' : ' désactivé'));
        });
      };
    });
    $$('[data-pdel]', root).forEach(function (b) {
      b.onclick = function () {
        var r = byR(b.dataset.pdel); if (!confirm('Supprimer le code ' + r.code + ' ?')) return;
        c.from('shop_promos').delete().eq('id', r.id).eq('uses', 0).then(function (x) {
          if (x.error) return fail(x.error); R = R.filter(function (y) { return y.id !== r.id; }); draw(); toast('Code supprimé');
        });
      };
    });
    $$('[data-edit]', root).forEach(function (b) { b.onclick = function () { openEdit(byP(b.dataset.edit)); }; });
    $$('[data-new]', root).forEach(function (b) { b.onclick = function () { openEdit(null); }; });
    $$('[data-of]', root).forEach(function (b) { b.onclick = function () { oFilter = b.dataset.of; draw(); }; });
    $$('[data-refunded]', root).forEach(function (b) {
      b.onclick = function () {
        c.from('shop_orders').update({ refund_status: 'done' }).eq('id', b.dataset.refunded).then(function (r) {
          if (r.error) return fail(r.error); O.forEach(function (o) { if (o.id === b.dataset.refunded) o.refund_status = 'done'; }); draw(); toast('Remboursement noté');
        });
      };
    });
    $$('[data-ost]', root).forEach(function (s) {
      s.onchange = function () {
        var ord = O.filter(function (o) { return o.id === s.dataset.ost; })[0];
        if (ord && ord.channel === 'web' && (s.value === 'ready' || s.value === 'shipped')) { var nv = s.value; s.value = ord.status; return openNotify(ord, nv); }
        if (ord && s.value === 'cancelled' && !ord.cancel_reason && ['paid', 'preparing', 'ready', 'shipped', 'done'].indexOf(ord.status) >= 0) { s.value = ord.status; return openCancel(ord); }
        c.from('shop_orders').update({ status: s.value }).eq('id', s.dataset.ost).then(function (r) {
          if (r.error) return fail(r.error); O.forEach(function (o) { if (o.id === s.dataset.ost) o.status = s.value; }); draw(); toast('Statut mis à jour');
        });
      };
    });
    $$('[data-qst]', root).forEach(function (s) {
      s.onchange = function () {
        c.from('shop_quotes').update({ status: s.value }).eq('id', s.dataset.qst).then(function (r) {
          if (r.error) return fail(r.error); Q.forEach(function (q) { if (q.id === s.dataset.qst) q.status = s.value; }); draw();
        });
      };
    });
    $$('[data-logo]', root).forEach(function (b) {
      b.onclick = function () {
        var w = window.open('', '_blank');
        c.storage.from('shop-quotes').createSignedUrl(b.dataset.logo, 600).then(function (r) {
          if (r.error) { if (w) w.close(); return fail(r.error); }
          if (w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
        });
      };
    });
  }

  /* ---------- fenêtres ---------- */
  function modal(html) {
    var ov = $('#bq-ov'), m = $('#bq-modal');
    if (!ov) { ov = document.createElement('div'); ov.id = 'bq-ov'; ov.onclick = closeModal; document.body.appendChild(ov); }
    if (!m) { m = document.createElement('div'); m.id = 'bq-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); document.body.appendChild(m); }
    m.innerHTML = '<button type="button" class="x" aria-label="Fermer">×</button>' + html;
    $('.x', m).onclick = closeModal;
    ov.className = 'on'; m.className = 'on';
    return m;
  }
  function closeModal() { var o = $('#bq-ov'), m = $('#bq-modal'); if (o) o.className = ''; if (m) m.className = ''; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  // Commande prête / envoyée : prévenir le client par email (fonction serveur shop-order-notify)
  function openNotify(o, status) {
    var ship = status === 'shipped';
    var m = modal('<div class="lbl">' + esc(o.number) + '</div><h3>' + (ship ? 'Commande envoyée' : 'Prête à récupérer') + '</h3>' +
      '<p class="hint">' + esc(o.customer_name || '') + (o.email ? ' · ' + esc(o.email) : '') + '</p>' +
      (ship ? '<div class="f"><label>Numéro de suivi (facultatif)</label><input id="bq-track" maxlength="80" value="' + esc(o.tracking || '') + '"></div>' : '') +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:14px;cursor:pointer"><input type="checkbox" id="bq-notify" checked style="width:16px;height:16px;accent-color:#14A595">Prévenir le client par email</label>' +
      '<p class="hint">' + (ship ? 'Email « Ta commande est en route », avec le numéro de suivi s’il est rempli.' : 'Email « Ta commande est prête » : à récupérer chez CrossFit Sandglass, 11 Grande Rue, Corcelles-Ferrières.') + '</p>' +
      '<div class="err" id="bq-err"></div><div class="act"><button type="button" class="bq-btn" id="bq-ok">' + (ship ? 'Marquer envoyée' : 'Marquer prête') + '</button></div>');
    $('#bq-ok', m).onclick = function () {
      var btn = this; btn.disabled = true;
      var body = { order_id: o.id, status: status, notify: $('#bq-notify', m).checked, tracking: ship ? $('#bq-track', m).value : null };
      client().auth.getSession().then(function (r) {
        var tok = r && r.data && r.data.session ? r.data.session.access_token : '';
        return fetch('/.netlify/functions/shop-order-notify', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) });
      }).then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok) { btn.disabled = false; $('#bq-err').textContent = x.d.error || 'Erreur, réessaie.'; return; }
          closeModal(); toast(x.d.mailed ? 'Statut mis à jour, client prévenu par email' : 'Statut mis à jour'); loadAll();
        }).catch(function () { btn.disabled = false; $('#bq-err').textContent = 'Connexion impossible, réessaie.'; });
    };
  }

  // Vente en salle : choisir la taille (et le coloris), la quantité et le moyen de paiement
  function openSale(p) {
    var s = { v: null, q: 1, m: 'sumup_terminal' };
    function vv() { return p.variants.filter(function (x) { return x.id === s.v; })[0]; }
    function render() {
      var v = vv();
      var m = modal('<div class="lbl">Vente en salle</div><h3>' + esc(p.name) + '</h3><p class="hint">Pour une pièce vendue à la salle : le stock du site baisse tout de suite.</p>' +
        '<div class="f"><label>Taille vendue (stock)</label><div class="opts">' + p.variants.map(function (x) {
          return '<button type="button" class="opt' + (x.stock <= 0 ? ' out' : '') + (s.v === x.id ? ' on' : '') + '" data-v="' + x.id + '">' + esc((x.color ? x.color + ' · ' : '') + x.size) + '<small>' + x.stock + '</small></button>';
        }).join('') + '</div></div>' +
        '<div class="f2"><div class="f"><label>Quantité</label><input type="number" id="bq-sq" min="1" max="' + (v ? v.stock : 1) + '" value="' + s.q + '"></div>' +
        '<div class="f"><label>Paiement</label><select id="bq-sm"><option value="sumup_terminal"' + (s.m === 'sumup_terminal' ? ' selected' : '') + '>Carte (terminal SumUp)</option><option value="cash"' + (s.m === 'cash' ? ' selected' : '') + '>Espèces</option></select></div></div>' +
        '<div class="err" id="bq-err"></div><div class="act"><button type="button" class="bq-btn" id="bq-ok"' + (v ? '' : ' disabled') + '>Enregistrer la vente' + (v ? ' · ' + eur(p.price_cents * s.q) : '') + '</button></div>');
      $$('[data-v]', m).forEach(function (b) { b.onclick = function () { s.v = b.dataset.v; s.q = 1; render(); }; });
      $('#bq-sq', m).onchange = function () { s.q = Math.max(1, Math.min(v ? v.stock : 1, parseInt(this.value, 10) || 1)); render(); };
      $('#bq-sm', m).onchange = function () { s.m = this.value; };
      $('#bq-ok', m).onclick = function () {
        var btn = this; btn.disabled = true;
        client().rpc('shop_sale_in_store', { p_variant: s.v, p_qty: s.q, p_method: s.m }).then(function (r) {
          if (r.error) { btn.disabled = false; $('#bq-err').textContent = r.error.message; return; }
          closeModal(); toast('Vente ' + r.data + ' enregistrée : ' + p.name + ' ' + vv().size + (s.q > 1 ? ' ×' + s.q : '') + ', stock mis à jour'); loadAll();
        });
      };
    }
    render();
  }

  // Réception d'une commande fournisseur : quantités reçues par taille, puis remise en vente
  function openRecv(p) {
    var m = modal('<div class="lbl">Réception</div><h3>' + esc(p.name) + '</h3><p class="hint">Saisis les quantités reçues : elles s’ajoutent au stock et le produit repasse « En vente » sur le site.</p>' +
      '<div style="margin-top:10px">' + p.variants.map(function (v) {
        return '<label class="rl"><span>' + esc((v.color ? v.color + ' · ' : '') + v.size) + ' <span class="hint">(' + v.stock + ' en stock)</span></span><input type="number" min="0" value="0" data-rv="' + v.id + '" aria-label="Reçus ' + esc(v.size) + '"></label>';
      }).join('') + '</div><div class="f"><label>Note (facultatif)</label><input id="bq-rnote" maxlength="120" placeholder="Fournisseur, n° de bon de livraison…"></div><div class="err" id="bq-err"></div>' +
      '<div class="act"><button type="button" class="bq-btn" id="bq-ok">Ajouter au stock et mettre en vente</button></div>');
    $('#bq-ok', m).onclick = function () {
      var q = {}, n = 0;
      $$('[data-rv]', m).forEach(function (i) { var x = Math.max(0, parseInt(i.value, 10) || 0); if (x) { q[i.dataset.rv] = x; n += x; } });
      if (!n) { $('#bq-err').textContent = 'Indique au moins une quantité reçue.'; return; }
      var btn = this; btn.disabled = true;
      client().rpc('shop_receive', { p_product: p.id, p_qty: q, p_note: $('#bq-rnote', m).value || null }).then(function (r) {
        if (r.error) { btn.disabled = false; $('#bq-err').textContent = r.error.message; return; }
        closeModal(); toast(p.name + ' : ' + r.data + ' pièces ajoutées, en vente sur le site'); loadAll();
      });
    };
  }

  // Inventaire : on saisit les quantités réellement présentes, elles remplacent le stock actuel
  function openInv(p) {
    var m = modal('<div class="lbl">Inventaire</div><h3>' + esc(p.name) + '</h3><p class="hint">Saisis le nombre de pièces que tu as réellement pour chaque taille : il remplace le stock actuel. Seules les tailles modifiées sont enregistrées dans les mouvements.</p>' +
      '<div style="margin-top:10px">' + p.variants.map(function (v) {
        return '<label class="rl"><span>' + esc((v.color ? v.color + ' · ' : '') + v.size) + ' <span class="hint">(actuel ' + v.stock + ')</span></span><input type="number" min="0" inputmode="numeric" value="' + v.stock + '" data-iv="' + v.id + '" data-old="' + v.stock + '" aria-label="Stock ' + esc(v.size) + '"></label>';
      }).join('') + '</div><div class="f"><label>Note (facultatif)</label><input id="bq-inote" maxlength="120" placeholder="Ex. inventaire de décembre"></div>' +
      (p.status !== 'active' ? '<label style="display:flex;gap:8px;align-items:center;margin-top:14px;cursor:pointer"><input type="checkbox" id="bq-iact" style="width:16px;height:16px;accent-color:#14A595">Mettre le produit en vente sur le site</label>' : '') +
      '<div class="err" id="bq-err"></div><div class="act"><button type="button" class="bq-btn" id="bq-ok">Enregistrer l’inventaire</button></div>');
    var first = $('[data-iv]', m); if (first) { first.focus(); first.select(); }
    $$('[data-iv]', m).forEach(function (i) { i.onfocus = function () { i.select(); }; });
    $('#bq-ok', m).onclick = function () {
      var q = {}, n = 0, bad = false;
      $$('[data-iv]', m).forEach(function (i) {
        var x = parseInt(i.value, 10); if (isNaN(x) || x < 0) { bad = true; return; }
        if (x !== +i.dataset.old) { q[i.dataset.iv] = x; n++; }
      });
      if (bad) { $('#bq-err').textContent = 'Les quantités doivent être des nombres positifs ou 0.'; return; }
      var act = $('#bq-iact', m) && $('#bq-iact', m).checked;
      if (!n && !act) { closeModal(); toast('Aucun changement'); return; }
      var btn = this; btn.disabled = true; var c = client();
      (n ? c.rpc('shop_set_stock', { p_product: p.id, p_qty: q, p_note: $('#bq-inote', m).value || null }) : Promise.resolve({ data: 0 })).then(function (r) {
        if (r.error) throw r.error;
        if (!act) return r;
        return c.from('shop_products').update({ status: 'active', updated_at: new Date().toISOString() }).eq('id', p.id).then(function (u) { if (u.error) throw u.error; return r; });
      }).then(function (r) {
        closeModal(); toast(p.name + ' : ' + r.data + ' taille' + (r.data > 1 ? 's' : '') + ' mise' + (r.data > 1 ? 's' : '') + ' à jour' + (act ? ', en vente sur le site' : '')); loadAll();
      }).catch(function (e) { btn.disabled = false; $('#bq-err').textContent = e.message || 'Erreur, réessaie.'; });
    };
  }

  // Annuler une commande payée ou une vente en salle, en remettant les pièces en stock
  function openCancel(o) {
    var its = (o.items || []).map(function (i) { return i.qty + ' × ' + esc(i.product_name) + (i.color ? ' ' + esc(i.color) : '') + ' · ' + esc(i.size); }).join('<br>');
    var m = modal('<div class="lbl">' + esc(o.number) + '</div><h3>Annuler ' + (o.channel === 'salle' ? 'la vente en salle' : 'la commande') + '</h3>' +
      '<div class="bq-items" style="margin:8px 0">' + its + '</div>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:10px;cursor:pointer"><input type="checkbox" id="bq-rs" checked style="width:16px;height:16px;accent-color:#14A595">Remettre ces pièces en stock</label>' +
      '<p class="hint">Décoche si les pièces ne sont pas revenues (perdues, abîmées).' + (o.channel === 'web' && o.total_cents ? ' Le remboursement de ' + eur(o.total_cents) + ' se fait depuis SumUp' + (o.sumup_transaction_code ? ' (transaction ' + esc(o.sumup_transaction_code) + ')' : '') + '.' : '') + '</p>' +
      '<div class="f"><label>Motif (facultatif)</label><input id="bq-cn" maxlength="120" placeholder="Ex. échange de taille, client absent…"></div>' +
      '<div class="err" id="bq-err"></div><div class="act"><button type="button" class="bq-btn" id="bq-ok">Annuler ' + (o.channel === 'salle' ? 'la vente' : 'la commande') + '</button></div>');
    $('#bq-ok', m).onclick = function () {
      var btn = this; btn.disabled = true;
      client().rpc('shop_cancel_order', { p_order: o.id, p_restock: $('#bq-rs', m).checked, p_note: $('#bq-cn', m).value || null }).then(function (r) {
        if (r.error) { btn.disabled = false; $('#bq-err').textContent = r.error.message; return; }
        closeModal(); toast(o.number + ' annulée' + (r.data ? ', ' + r.data + ' pièce' + (r.data > 1 ? 's' : '') + ' remise' + (r.data > 1 ? 's' : '') + ' en stock' : '')); loadAll();
      });
    };
  }

  // Fiche produit : textes, prix, catégorie, photos, coloris et tailles
  function slugify(t) { return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'produit'; }
  function openEdit(p) {
    var isNew = !p;
    var d = p ? JSON.parse(JSON.stringify(p)) : { name: '', price_cents: 3500, category: 'tshirt', description: [], images: [], colors: [], status: 'hidden', variants: [], sort: (P.length ? P[P.length - 1].sort + 10 : 10) };
    var adultes = [], enfants = [], modeles = [];
    d.variants.forEach(function (v) { var l = v.size_group === 'enfant' ? enfants : v.size_group === 'modele' ? modeles : adultes; if (l.indexOf(v.size) < 0) l.push(v.size); });
    var colorNames = (d.colors || []).map(function (c) { return c.name; });
    // Photos par coloris : quelle photo montre quel coloris (une photo sans coloris s'affiche pour tous)
    var tags = {};
    (d.colors || []).forEach(function (c) {
      var ph = c.photos && c.photos.length ? c.photos : (c.image && d.images.indexOf(c.image) >= 0 ? [c.image] : []);
      ph.forEach(function (u) { (tags[u] = tags[u] || []).push(c.name); });
    });
    function render() {
      var m = modal('<div class="lbl">' + (isNew ? 'Nouveau produit' : 'Modifier') + '</div><h3>' + esc(d.name || 'Nouveau produit') + '</h3>' +
        '<div class="f"><label>Nom</label><input id="e-name" value="' + esc(d.name) + '" maxlength="80"></div>' +
        '<div class="f2"><div class="f"><label>Prix (€)</label><input id="e-price" type="number" min="0" step="0.01" value="' + (d.price_cents / 100).toFixed(2) + '"></div>' +
        '<div class="f"><label>Catégorie</label><select id="e-cat">' + CATS.map(function (c) { return '<option value="' + c[0] + '"' + (d.category === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="f"><label>Description (une ligne par point)</label><textarea id="e-desc" rows="4">' + esc((d.description || []).join('\n')) + '</textarea></div>' +
        '<div class="f"><label>Photos (la première sert de vignette)' + (colorNames.length ? ' · touche un coloris sous chaque photo pour dire ce qu’elle montre' : '') + '</label><div class="imgs">' + d.images.map(function (u, i) {
          return '<div class="ph"><div class="th" style="background-image:url(\'' + esc(u) + '\')"><button type="button" data-rmimg="' + i + '" aria-label="Retirer la photo">×</button></div>' +
            (colorNames.length ? '<div class="tags">' + colorNames.map(function (n) { return '<button type="button" data-tag="' + i + '" data-c="' + esc(n) + '" class="' + ((tags[u] || []).indexOf(n) >= 0 ? 'on' : '') + '">' + esc(n) + '</button>'; }).join('') + '</div>' : '') + '</div>';
        }).join('') + '</div>' + (colorNames.length ? '<div class="hint">Sur le site, chaque coloris n’affiche que ses photos (et celles sans coloris). Pense à enregistrer après avoir changé les coloris.</div>' : '') + '<input type="file" id="e-img" accept="image/jpeg,image/png,image/webp" multiple style="background:none;color:#F6F4E8;padding:6px 0"><div class="hint">JPG ou PNG, idéalement 1200 px de large, format portrait 4:5.</div></div>' +
        '<div class="f"><label>Coloris, séparés par des virgules (vide si un seul)</label><input id="e-colors" value="' + esc(colorNames.join(', ')) + '"></div>' +
        '<div class="f"><label>Tailles adulte, séparées par des virgules</label><input id="e-ad" value="' + esc(adultes.join(', ')) + '"></div>' +
        '<div class="f2"><div class="f"><label>Tailles enfant</label><input id="e-kid" value="' + esc(enfants.join(', ')) + '" placeholder="4 ans, 6 ans…"></div>' +
        '<div class="f"><label>Modèles (au lieu de tailles)</label><input id="e-mod" value="' + esc(modeles.join(', ')) + '"></div></div>' +
        '<div class="hint">Retirer une taille ou un coloris n’est possible que si son stock est à 0.</div>' +
        '<div class="err" id="bq-err"></div><div class="act"><button type="button" class="bq-btn" id="bq-ok">Enregistrer</button></div>');
      $$('[data-rmimg]', m).forEach(function (b) { b.onclick = function () { keep(); delete tags[d.images[+b.dataset.rmimg]]; d.images.splice(+b.dataset.rmimg, 1); render(); }; });
      $$('[data-tag]', m).forEach(function (b) { b.onclick = function () {
        keep(); var u = d.images[+b.dataset.tag], t = tags[u] = tags[u] || [], k = t.indexOf(b.dataset.c);
        if (k < 0) t.push(b.dataset.c); else t.splice(k, 1); render(); }; });
      $('#e-img', m).onchange = function () {
        var files = Array.prototype.slice.call(this.files || []); if (!files.length) return;
        keep(); $('#bq-err').textContent = 'Envoi des photos…';
        Promise.all(files.map(function (f) {
          if (f.size > 5 * 1024 * 1024) return Promise.reject(new Error(f.name + ' dépasse 5 Mo'));
          var path = slugify(d.name || 'produit') + '/' + Date.now() + '-' + slugify(f.name.replace(/\.[^.]+$/, '')) + '.' + (f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg');
          return client().storage.from('shop').upload(path, f, { contentType: f.type, upsert: false }).then(function (r) {
            if (r.error) throw r.error; return client().storage.from('shop').getPublicUrl(path).data.publicUrl;
          });
        })).then(function (urls) { d.images = d.images.concat(urls); render(); }).catch(function (e) { render(); $('#bq-err').textContent = e.message; });
      };
      $('#bq-ok', m).onclick = function () { keep(); save(this); };
    }
    function list(id) { return ($('#' + id).value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); }
    function keep() {
      if (!$('#e-name')) return;
      d.name = $('#e-name').value.trim(); d.price_cents = Math.round((parseFloat(String($('#e-price').value).replace(',', '.')) || 0) * 100);
      d.category = $('#e-cat').value; d.description = $('#e-desc').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      colorNames = list('e-colors'); adultes = list('e-ad'); enfants = list('e-kid'); modeles = list('e-mod');
    }
    function save(btn) {
      var err = $('#bq-err');
      if (!d.name) { err.textContent = 'Le nom est obligatoire.'; return; }
      if (!adultes.length && !enfants.length && !modeles.length) { err.textContent = 'Indique au moins une taille ou un modèle.'; return; }
      var cols = colorNames.length ? colorNames : [''];
      var want = [], sort = 0;
      cols.forEach(function (c) {
        adultes.forEach(function (s) { want.push({ color: c, size: s, size_group: 'adulte', sort: ++sort }); });
        modeles.forEach(function (s) { want.push({ color: c, size: s, size_group: 'modele', sort: ++sort }); });
        enfants.forEach(function (s) { want.push({ color: c, size: s, size_group: 'enfant', sort: ++sort }); });
      });
      function key(v) { return v.color + '|' + v.size; }
      var wantKeys = want.map(key);
      var gone = d.variants.filter(function (v) { return wantKeys.indexOf(key(v)) < 0; });
      var blocked = gone.filter(function (v) { return v.stock > 0; });
      if (blocked.length) { err.textContent = 'Impossible de retirer ' + blocked.map(function (v) { return (v.color ? v.color + ' ' : '') + v.size; }).join(', ') + ' : il en reste en stock.'; return; }
      var oldColors = {}; (d.colors || []).forEach(function (c) { oldColors[c.name] = c.image; });
      var row = {
        name: d.name, price_cents: d.price_cents, category: d.category, description: d.description, images: d.images,
        colors: colorNames.map(function (n) {
          var ph = d.images.filter(function (u) { return (tags[u] || []).indexOf(n) >= 0; });
          var keepOld = oldColors[n] && d.images.indexOf(oldColors[n]) >= 0 ? oldColors[n] : '';
          return { name: n, image: ph[0] || keepOld || d.images[0] || '', photos: ph };
        }), updated_at: new Date().toISOString()
      };
      var c = client(); btn.disabled = true; err.textContent = '';
      var step = isNew
        ? c.from('shop_products').insert(Object.assign(row, { slug: slugify(d.name) + '-' + Date.now().toString(36), status: 'hidden', sort: d.sort })).select('id').single()
        : c.from('shop_products').update(row).eq('id', d.id).select('id').single();
      step.then(function (r) {
        if (r.error) throw r.error;
        var pid = r.data.id;
        var ups = want.map(function (w) { return { product_id: pid, color: w.color, size: w.size, size_group: w.size_group, sort: w.sort }; });
        return c.from('shop_variants').upsert(ups, { onConflict: 'product_id,color,size' }).then(function (u) {
          if (u.error) throw u.error;
          if (!gone.length) return;
          return c.from('shop_variants').delete().in('id', gone.map(function (v) { return v.id; })).eq('stock', 0).then(function (x) { if (x.error) throw x.error; });
        });
      }).then(function () {
        closeModal(); toast(isNew ? 'Produit créé (masqué) : passe-le « En vente » quand le stock est saisi' : 'Produit enregistré'); loadAll();
      }).catch(function (e) { btn.disabled = false; err.textContent = e.message || 'Erreur'; });
    }
    render();
  }

  /* ---------- gestionnaires boutique (pas d'accès à l'admin) : onglet « Shop » du bouton Admin (gestion-nav.js) ---------- */
  var mgrReg = false;
  function ensureMgrPage() {
    if (!window.UDGestion) return;
    if (!mgrReg) {
      mgrReg = true;
      UDGestion.register('boutique', { label: 'Shop', order: 1, allowed: function () { return mgr && !superadmin(); }, open: function () { injectCss(); loadAll(); } });
    }
    if (!mgr || superadmin()) { UDGestion.sync(); return; }
    var h = UDGestion.host('boutique');
    if (h && !panel()) { var p = document.createElement('div'); p.id = PANEL_ID; h.appendChild(p); }
    UDGestion.sync();
  }

  /* ---------- onglet admin (même principe que les autres modules) ---------- */
  function ensureTab() {
    checkMgr(); ensureMgrPage();
    if (!superadmin()) { var ob = document.getElementById(BTN_ID); if (ob) ob.style.display = 'none'; return; }
    var page = document.getElementById('page-admin'), bar = page && page.querySelector('.admin-tabs');
    if (!bar) return;
    var b = document.getElementById(BTN_ID);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.className = 'admin-tab-btn'; b.id = BTN_ID; b.textContent = 'Boutique';
      b.addEventListener('click', function () {
        document.querySelectorAll('.admin-tab-btn').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('#page-admin .admin-panel').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active'); panel().classList.add('active');
        injectCss(); loadAll();
      });
      bar.appendChild(b);
    }
    var show = allowed();
    if ((b.style.display === 'none') === show) b.style.display = show ? '' : 'none';
    if (!panel()) { var p = document.createElement('div'); p.className = 'admin-panel'; p.id = PANEL_ID; page.appendChild(p); }
  }

  function init() { ensureTab(); setInterval(ensureTab, 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
