/* ============================================================
   MENU ADMIN v2 — barre latérale groupée + fond d'écran par coach
   - Les anciens boutons .admin-tab-btn restent dans le DOM (cachés) :
     chaque entrée du menu clique simplement le bouton d'origine, donc
     toute la logique existante (adminTab, outils, charge…) est inchangée.
   - Paramètres : seul en haut à droite.
   - Fond d'écran : propre à chaque compte coach (user_metadata.admin_look
     + image dans avatars/<uid>/admin-bg.jpg). Aucun lien avec le studio,
     les autres coachs ni les athlètes.
   ============================================================ */
(function () {
  if (window.__adminNavV2) return;
  window.__adminNavV2 = true;

  var GROUPS = [
    { id: 'prog', label: 'Programmation', items: [
      { key: 'sessions', label: 'Planning des programmations' },
      { key: 'cycle', label: "Mes cycles d'entraînement" },
      { key: 'new-session', label: 'Créer une séance' },
      { key: 'progs', label: 'Vitrine programmation' },
      { key: '#anv-avancement-btn', label: 'Avancement' }] },
    { id: 'indiv', label: 'Suivi individuel', items: [
      { key: 'perso', label: 'Espaces perso' },
      { key: '#anv-recap-btn', label: 'Récap du jour' },
      { key: '#anv-rdv-btn', label: 'RDV & règlements' },
      { key: '#chg-admin-tab-btn', label: "Charge d'entraînement" },
      { key: '#anv-athlete-btn', label: 'Créer un athlète' },
      { key: '#anv-suivicfg-btn', label: 'Configuration des suivis', cls: 'anv-cfg' }] },
    { id: 'tous', label: 'Tous les athlètes', items: [
      { key: 'dashboard', label: 'Dashboard' }] },
    { id: 'outils', label: 'Outils de programmation', items: [
      { key: '#admin-outils-tab-btn', cat: 'force', label: 'Strength Continuum' },
      { key: '#admin-outils-tab-btn', cat: 'endurance', label: 'Endurance' },
      { key: '#admin-outils-tab-btn', cat: 'kids', label: 'Prog Kids' }] },
    { id: 'lib', label: 'Bibliothèque', items: [
      { key: 'benchmarks', label: 'Mouvements & benchmarks' },
      { key: 'videos', label: 'Vidéos' }] },
    { id: 'recomp', label: 'Récompenses', items: [
      { key: '#admin-badges-tab-btn', label: 'Badges' }] },
    { id: 'studios', label: 'Studios', items: [
      { key: 'studios', label: 'Mes studios' }] },
    { id: 'contenu', label: 'Création de contenu', items: [
      { key: '#ct-btn-plan', label: 'Planning contenu' },
      { key: '#ct-btn-ideas', label: "Banque d'idées" },
      { key: '#ct-btn-lib', label: 'Bibliothèque' },
      { key: '#ct-btn-team', label: 'Projets et équipe' }] },
    { id: 'boutique', label: 'Boutique', items: [
      { key: '#bq-admin-tab-btn', label: 'Stock, commandes et devis' }] }
  ];
  var SETTINGS_KEY = '#admin-colors-tab-btn';
  // Disposition du menu : 'bandeau' = onglets + sous-onglets en haut (actif)
  //                        'lateral' = barre latérale (gardée de côté, prête à ressortir)
  var NAV_MODE = 'bandeau';

  // Fonds « Story UDT » : dégradé linéaire anthracite + grain léger (repris des visuels story)
  var NOISE = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.85\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix values=\'0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .06 0\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E")';
  var PRESETS = [
    { id: 'none', label: 'Aucun', css: 'none' },
    { id: 'story', label: 'Story UDT', css: 'linear-gradient(180deg,#2c2c2c 0%,#272727 45%,#1b1b1b 100%)' },
    { id: 'ardoise', label: 'Ardoise', css: 'linear-gradient(180deg,#363636 0%,#2a2a2a 50%,#1e1e1e 100%)' },
    { id: 'charbon', label: 'Charbon', css: 'linear-gradient(180deg,#202020 0%,#181818 55%,#121212 100%)' }
  ];
  var DEFAULT_LOOK = { preset: 'story', img: null, veil: 45, blur: 8, bw: true };

  var CSS = [
    '#page-admin.anv>.admin-tabs{display:none!important}',
    '.anv-it.anv-cfg{border:1.5px dashed var(--accent)!important;color:var(--accent)!important;font-weight:700}',
    '.anv-it.anv-cfg.on,.anv-it.anv-cfg.active,.anv-it.anv-cfg[aria-current]{border-style:solid!important}',
    '.anv-bg{position:fixed;inset:0;z-index:9;pointer-events:none;overflow:hidden;display:none}',
    '.anv-bg.on{display:block}',
    '.anv-bg-img{position:absolute;inset:-40px;background-size:cover;background-position:center}',
    '.anv-bg-veil{position:absolute;inset:0}',
    '.anv-side{box-sizing:border-box;padding:14px 12px;display:flex;flex-direction:column;gap:6px;border-bottom:1px solid var(--border);background:var(--dark)}',
    '.anv-grp{display:flex;flex-direction:column;gap:2px}',
    '.anv-gh{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:44px;padding:0 12px;border:none;border-radius:10px;background:transparent;color:var(--text);cursor:pointer;font-family:"Bebas Neue",sans-serif;font-size:19px;letter-spacing:1.5px;text-align:left}',
    '.anv-gh:hover{background:rgba(255,255,255,.05)}',
    '.anv-gh .anv-dot{width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,.22);flex-shrink:0}',
    '.anv-grp.cur .anv-dot{background:var(--accent)}',
    '.anv-gh .anv-gl{display:flex;align-items:center;gap:10px}',
    '.anv-gh svg{transition:transform .2s;opacity:.7}',
    '.anv-grp.closed .anv-gh svg{transform:rotate(-90deg)}',
    '.anv-grp.closed .anv-items{display:none}',
    '.anv-items{display:flex;flex-direction:column;gap:2px;padding-left:14px}',
    '.anv-it{min-height:40px;padding:0 12px;border:none;border-radius:10px;background:transparent;color:var(--muted);font-size:14px;font-weight:500;text-align:left;cursor:pointer;transition:background .15s,color .15s,padding .15s}',
    '.anv-it:hover{background:rgba(255,255,255,.06);color:var(--text);padding-left:16px}',
    '.anv-it.active{background:var(--accent);color:#111;font-weight:700}',
    '.anv-param{margin-left:auto;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,.04);color:var(--text);font-size:13px;font-weight:600;cursor:pointer}',
    '.anv-param:hover,.anv-param.active{border-color:var(--accent);color:var(--accent)}',
    '#page-admin.anv>.topbar{display:flex;align-items:center;gap:12px}',
    '@media (min-width:900px),(orientation:landscape) and (min-width:640px) and (max-height:600px){',
    '  #page-admin.anv.anv-lat{padding-left:280px;box-sizing:border-box}',
    '  .anv-lat .anv-side{position:fixed;top:0;bottom:0;left:0;width:280px;overflow-y:auto;border-bottom:none;border-right:1px solid var(--border);padding:22px 14px 120px;background:rgba(14,15,17,.72);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);z-index:20}',
    '}',
    /* bandeau : onglets de rubrique + pastilles de pages */
    '.anv-band-nav{padding:0;gap:0;background:transparent;border-bottom:none}',
    '.anv-tabs{display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;padding:0 12px;border-bottom:1px solid var(--border)}',
    '.anv-tabs::-webkit-scrollbar,.anv-subs::-webkit-scrollbar{display:none}',
    '.anv-tab{flex-shrink:0;min-height:48px;padding:0 12px;border:none;border-bottom:3px solid transparent;background:transparent;color:var(--muted);font-family:"Bebas Neue",sans-serif;font-size:19px;letter-spacing:1.5px;cursor:pointer;white-space:nowrap}',
    '.anv-tab:hover{color:var(--text)}',
    '.anv-tab.cur{color:var(--text);border-bottom-color:var(--accent)}',
    '.anv-subs{display:none;gap:8px;overflow-x:auto;scrollbar-width:none;padding:12px 16px}',
    '.anv-subs.cur{display:flex}',
    '.anv-band-nav .anv-it{flex-shrink:0;min-height:40px;padding:0 16px;border-radius:999px;background:rgba(255,255,255,.06);color:var(--text);white-space:nowrap}',
    '.anv-band-nav .anv-it:hover{padding-left:16px;background:rgba(255,255,255,.12)}',
    '.anv-band-nav .anv-it.active{background:var(--accent);color:#111}',
    '@media(max-width:599px){.anv-param span{display:none}.anv-param{padding:0 12px}}',
    '@media (min-width:900px) and (min-height:601px){.anv-tabs{flex-wrap:wrap;overflow:visible;padding:0 20px}.anv-tab{font-size:22px;padding:0 14px}.anv-subs{flex-wrap:wrap;overflow:visible;padding:14px 20px}}',
    '@media (orientation:landscape) and (max-height:600px){#page-admin.anv>.topbar{padding-top:8px;padding-bottom:6px}.anv-tabs{flex-wrap:wrap;overflow:visible;padding:0 10px}.anv-tab{min-height:32px;font-size:16px;padding:0 9px}.anv-subs{flex-wrap:wrap;overflow:visible;gap:6px;padding:8px 12px}.anv-band-nav .anv-it{min-height:30px;padding:0 12px;font-size:12px}}',
    /* fond du coach admin : appliqué à toute l'app (pages transparentes au-dessus du calque fixe) */
    'body.anv-allbg{background:#111}',
    'body.anv-allbg .page{background:transparent!important}',
    'body.anv-allbg .anv-band-nav{background:rgba(14,15,17,.62);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
    'body.anv-allbg .topbar{background:rgba(14,15,17,.62)!important;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
    '#anv-look .anv-crop{margin:4px 0 14px;display:flex;flex-direction:column;gap:10px}',
    '#anv-look .anv-crop-h{font-size:13px;color:var(--muted)}',
    '#anv-look .anv-frames{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap}',
    '#anv-look .anv-fr{display:flex;flex-direction:column;gap:6px;align-items:center;font-size:11px;color:var(--muted);font-weight:600;letter-spacing:.5px}',
    '#anv-look .anv-frame{position:relative;overflow:hidden;border-radius:12px;border:2px solid var(--border);cursor:grab;touch-action:none;background:#111;user-select:none}',
    '#anv-look .anv-frame:active{cursor:grabbing;border-color:var(--accent)}',
    '#anv-look .anv-frame .anv-fi{position:absolute;inset:0;background-size:cover;background-repeat:no-repeat;pointer-events:none}',
    '#anv-look .anv-frame .anv-fv{position:absolute;inset:0;pointer-events:none}',
    '#anv-look .anv-frame .anv-fu{position:absolute;left:8px;right:8px;top:8px;height:8px;border-radius:4px;background:rgba(255,255,255,.35);pointer-events:none}',
    '#anv-look .anv-f-tel{width:110px;height:226px}',
    '#anv-look .anv-f-pc{width:300px;height:188px}',
    /* bloc fond d'écran dans Paramètres */
    '#anv-look{margin-bottom:24px;padding-bottom:20px;border-bottom:1px solid var(--border)}',
    '#anv-look .anv-t{display:flex;align-items:center;justify-content:space-between;width:100%;padding:0;border:none;background:none;color:var(--text);text-align:left;font-family:"Bebas Neue",sans-serif;font-size:18px;letter-spacing:2px;margin-bottom:4px;cursor:default}',
    '#anv-look .anv-chev{display:none;font-size:14px;transition:transform .2s}',
    '#anv-look.anv-in-profil{margin:0 20px 16px;padding:14px;background:var(--card);border:1px solid var(--border);border-radius:12px}',
    '#anv-look.anv-in-profil .anv-t{cursor:pointer;min-height:32px;margin:0}',
    '#anv-look.anv-in-profil .anv-chev{display:inline}',
    '#anv-look.anv-in-profil:not(.open) .anv-body{display:none}',
    '#anv-look.anv-in-profil.open .anv-chev{transform:rotate(180deg)}',
    '#anv-look.anv-in-profil .anv-body{padding-top:10px}',
    '#anv-look.anv-in-profil .anv-pres{grid-template-columns:repeat(3,minmax(0,1fr))}',
    '#anv-look .anv-sub{font-size:12px;color:var(--muted);margin-bottom:14px;line-height:1.5}',
    '#anv-look .anv-pres{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:14px}',
    '#anv-look .anv-pre{position:relative;height:64px;border-radius:10px;border:2px solid var(--border);cursor:pointer;display:flex;align-items:flex-end;padding:5px;font-size:11px;font-weight:700;color:#fff;background:var(--card);overflow:hidden}',
    '#anv-look .anv-pre.sel{border-color:var(--accent)}',
    '#anv-look .anv-pre input{position:absolute;opacity:0;width:1px;height:1px}',
    '#anv-look label.anv-rg{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--muted);margin-bottom:10px}',
    '#anv-look input[type=range]{width:100%;accent-color:var(--accent)}',
    '#anv-look .anv-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px}',
    '#anv-look .anv-btn{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--border2,var(--border));background:var(--card);color:var(--text);font-size:13px;font-weight:600;cursor:pointer}',
    '#anv-look .anv-read{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;margin-top:10px}',
    '#anv-look .anv-read i{width:10px;height:10px;border-radius:50%;display:inline-block}',
    '#anv-look .anv-msg{font-size:12px;color:var(--muted);margin-left:auto}'
  ].join('\n');

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ---------- correspondance menu → bouton d'origine ---------- */
  function findBtn(key) {
    if (key.charAt(0) === '#') return document.getElementById(key.slice(1));
    return $$('.admin-tab-btn').find(function (b) {
      return (b.getAttribute('onclick') || '').indexOf("adminTab('" + key + "'") !== -1;
    }) || null;
  }
  function usable(btn) { return !!btn && btn.style.display !== 'none'; }
  function knownBtns() {
    var set = [];
    GROUPS.forEach(function (g) { g.items.forEach(function (it) { var b = findBtn(it.key); if (b) set.push(b); }); });
    var s = findBtn(SETTINGS_KEY); if (s) set.push(s);
    return set;
  }
  function cleanLabel(t) { return (t || '').replace(/^[^A-Za-zÀ-ÿ0-9]+/, '').trim(); }

  function go(it) {
    var b = findBtn(it.key);
    if (!b) return;
    b.click();
    if (it.cat) setTimeout(function () {
      var t = $('#admin-outils .ot-tab[data-cat="' + it.cat + '"]');
      if (t && !t.classList.contains('active')) t.click();
      sync();
    }, 0);
    if (NAV_MODE === 'lateral' && window.innerWidth < 900) { var p = $('#page-admin .admin-panel.active'); if (p) p.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    setTimeout(sync, 30);
  }


  /* ---------- blocs sortis de Paramètres → Suivi individuel ---------- */
  var MOVED = [
    { btn: 'anv-suivicfg-btn', panel: 'admin-anv-suivicfg', block: 'admin-wellness-settings-block' },
    { btn: 'anv-athlete-btn', panel: 'admin-anv-athlete', block: 'admin-create-athlete-block' }
  ];
  function ensureMovedTabs(page, bar) {
    MOVED.forEach(function (m) {
      if (!document.getElementById(m.btn)) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'admin-tab-btn'; b.id = m.btn; b.textContent = m.btn;
        b.addEventListener('click', function () { openMoved(m, b); });
        bar.appendChild(b);
      }
      if (!document.getElementById(m.panel)) {
        var p = document.createElement('div');
        p.className = 'admin-panel'; p.id = m.panel;
        p.innerHTML = '<div class="anv-moved-empty"><div class="spinner"></div></div>';
        page.appendChild(p);
      }
    });
    relocate();
  }
  function relocate() {
    MOVED.forEach(function (m) {
      var blk = document.getElementById(m.block), pan = document.getElementById(m.panel);
      if (!blk || !pan || blk.parentElement === pan) return;
      var empty = $('.anv-moved-empty', pan); if (empty) empty.remove();
      blk.style.marginTop = '0'; blk.style.paddingTop = '0'; blk.style.borderTop = '0';
      pan.appendChild(blk);
      // le numéro WhatsApp du coach reste dans Paramètres
      if (m.block === 'admin-wellness-settings-block') {
        var colors = document.getElementById('admin-colors');
        var wa = Array.prototype.find.call(blk.children, function (c) { return /WHATSAPP/i.test(c.textContent || '') && !c.querySelector('#ws-rows'); });
        if (wa && colors) { wa.id = wa.id || 'anv-wa-block'; colors.appendChild(wa); }
      }
    });
  }
  async function openMoved(m, btn) {
    if (!document.getElementById(m.block) && typeof window.adminTabColors === 'function') {
      try { await window.adminTabColors(findBtn(SETTINGS_KEY)); } catch (e) { console.error('[admin-nav]', e); }
      await new Promise(function (r) { setTimeout(r, 50); });
    }
    relocate();
    $$('.admin-tab-btn').forEach(function (b) { b.classList.remove('active'); });
    $$('.admin-panel').forEach(function (p) { p.classList.remove('active'); });
    btn.classList.add('active');
    var pan = document.getElementById(m.panel); if (pan) pan.classList.add('active');
    sync();
  }

  /* ---------- construction ---------- */
  var openState = {};
  try { openState = JSON.parse(localStorage.getItem('udt_anv_open') || '{}'); } catch (e) {}

  function renderBand(side, groups) {
    side.innerHTML = '';
    var tabs = document.createElement('div'); tabs.className = 'anv-tabs'; tabs.setAttribute('role', 'tablist');
    side.appendChild(tabs);
    groups.forEach(function (x) {
      var t = document.createElement('button');
      t.type = 'button'; t.className = 'anv-tab'; t.dataset.grp = x.g.id; t.textContent = x.g.label;
      t.setAttribute('role', 'tab');
      t.addEventListener('click', function () { shownGrp = x.g.id; go(x.items[0]); });
      tabs.appendChild(t);
      var subs = document.createElement('div'); subs.className = 'anv-subs'; subs.dataset.grp = x.g.id;
      x.items.forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'anv-it' + (it.cls ? ' ' + it.cls : ''); b.textContent = it.label;
        b.dataset.key = it.key; if (it.cat) b.dataset.cat = it.cat;
        b.addEventListener('click', function () { go(it); });
        subs.appendChild(b);
      });
      side.appendChild(subs);
    });
  }
  var shownGrp = null;

  function build() {
    var page = document.getElementById('page-admin');
    var bar = page && page.querySelector('.admin-tabs');
    if (!page || !bar) return;
    if (!page.classList.contains('anv')) page.classList.add('anv');
    var lat = NAV_MODE === 'lateral';
    if (page.classList.contains('anv-lat') !== lat) page.classList.toggle('anv-lat', lat);
    ensureMovedTabs(page, bar);

    var side = document.getElementById('anv-side');
    if (!side) {
      side = document.createElement('nav');
      side.id = 'anv-side'; side.className = lat ? 'anv-side' : 'anv-side anv-band-nav'; side.setAttribute('aria-label', 'Menu admin');
      bar.insertAdjacentElement('afterend', side);
    }
    var groups = GROUPS.map(function (g) {
      var items = g.items.filter(function (it) { return usable(findBtn(it.key)); });
      return { g: g, items: items };
    }).filter(function (x) { return x.items.length; });

    // boutons inconnus (ajoutés par d'autres modules) → « Autres », pour ne rien perdre
    var known = knownBtns();
    var others = $$('.admin-tab-btn', bar).filter(function (b) { return known.indexOf(b) === -1 && usable(b); });
    if (others.length) groups.push({ g: { id: 'autres', label: 'Autres' }, items: others.map(function (b) {
      if (!b.id) b.id = 'anv-x-' + Math.random().toString(36).slice(2, 8);
      return { key: '#' + b.id, label: cleanLabel(b.textContent) };
    }) });

    var sig = JSON.stringify(groups.map(function (x) { return [x.g.id, x.items.map(function (i) { return i.key + (i.cat || ''); })]; }));
    if (side.dataset.sig !== sig && !lat) {
      side.dataset.sig = sig;
      renderBand(side, groups);
    }
    if (side.dataset.sig !== sig) {
      side.dataset.sig = sig;
      side.innerHTML = '';
      groups.forEach(function (x) {
        var wrap = document.createElement('div');
        wrap.className = 'anv-grp'; wrap.dataset.grp = x.g.id;
        var head = document.createElement('button');
        head.type = 'button'; head.className = 'anv-gh';
        head.innerHTML = '<span class="anv-gl"><span class="anv-dot"></span>' + x.g.label + '</span>' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
        head.addEventListener('click', function () {
          var closed = !wrap.classList.contains('closed');
          wrap.classList.toggle('closed', closed);
          head.setAttribute('aria-expanded', closed ? 'false' : 'true');
          openState[x.g.id] = !closed;
          try { localStorage.setItem('udt_anv_open', JSON.stringify(openState)); } catch (e) {}
        });
        var list = document.createElement('div'); list.className = 'anv-items';
        x.items.forEach(function (it) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'anv-it' + (it.cls ? ' ' + it.cls : ''); b.textContent = it.label;
          b.dataset.key = it.key; if (it.cat) b.dataset.cat = it.cat;
          b.addEventListener('click', function () { go(it); });
          list.appendChild(b);
        });
        wrap.appendChild(head); wrap.appendChild(list);
        side.appendChild(wrap);
      });
    }

    // Paramètres seul en haut à droite
    var tb = page.querySelector(':scope>.topbar');
    if (tb && !document.getElementById('anv-param')) {
      var p = document.createElement('button');
      p.type = 'button'; p.id = 'anv-param'; p.className = 'anv-param';
      p.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg><span>Paramètres</span>';
      p.addEventListener('click', function () { go({ key: SETTINGS_KEY }); });
      tb.appendChild(p);
    }
    var pb = document.getElementById('anv-param');
    if (pb) pb.style.display = usable(findBtn(SETTINGS_KEY)) ? '' : 'none';

    sync();
    injectLookBlock();
  }

  /* ---------- état actif ---------- */
  function sync() {
    var side = document.getElementById('anv-side'); if (!side) return;
    // l'onglet actif se déduit du panneau affiché (certains appels passent un mauvais bouton)
    var panel = $('#page-admin .admin-panel.active');
    var active = null;
    if (panel) {
      var PANEL_BTN = { 'admin-charge': '#chg-admin-tab-btn', 'admin-outils': '#admin-outils-tab-btn', 'admin-badges': '#admin-badges-tab-btn', 'admin-colors': SETTINGS_KEY, 'admin-anv-suivicfg': '#anv-suivicfg-btn', 'admin-anv-athlete': '#anv-athlete-btn' };
      var k = PANEL_BTN[panel.id] || (panel.id.indexOf('admin-') === 0 ? panel.id.slice(6) : null);
      active = k ? findBtn(k) : null;
    }
    if (!active) active = $('#page-admin .admin-tabs .admin-tab-btn.active');
    var cat = ($('#admin-outils .ot-tab.active') || {}).dataset;
    cat = cat ? cat.cat : null;
    $$('.anv-it', side).forEach(function (b) {
      var on = !!active && findBtn(b.dataset.key) === active && (!b.dataset.cat || b.dataset.cat === cat);
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (side.classList.contains('anv-band-nav')) {
      var act = $('.anv-it.active', side);
      if (act) shownGrp = act.parentElement.dataset.grp;
      if (!shownGrp) { var f = $('.anv-subs', side); shownGrp = f ? f.dataset.grp : null; }
      $$('.anv-tab', side).forEach(function (t) { var c = t.dataset.grp === shownGrp; t.classList.toggle('cur', c); t.setAttribute('aria-selected', c ? 'true' : 'false'); });
      $$('.anv-subs', side).forEach(function (d) { d.classList.toggle('cur', d.dataset.grp === shownGrp); });
      // téléphone : garder l'onglet et la pastille actifs visibles (défilement horizontal seulement)
      var key = shownGrp + '|' + (act ? act.textContent : '');
      if (side.dataset.seen !== key) {
        side.dataset.seen = key;
        [$('.anv-tab.cur', side), act].forEach(function (el) {
          if (!el) return; var c = el.parentElement;
          requestAnimationFrame(function () {
            if (c.scrollWidth <= c.clientWidth) return;
            var er = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
            if (er.left < cr.left || er.right > cr.right) c.scrollLeft += (er.left - cr.left) - 16;
          });
        });
      }
    }
    $$('.anv-grp', side).forEach(function (g) {
      var cur = !!$('.anv-it.active', g);
      g.classList.toggle('cur', cur);
      var id = g.dataset.grp;
      var open = openState[id] !== undefined ? openState[id] : (window.matchMedia('(min-width:900px),(orientation:landscape) and (min-width:640px) and (max-height:600px)').matches || cur);
      if (cur) open = true;
      g.classList.toggle('closed', !open);
      $('.anv-gh', g).setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    var pb = document.getElementById('anv-param');
    if (pb) pb.classList.toggle('active', !!active && active === findBtn(SETTINGS_KEY));
  }

  /* ---------- fond d'écran par coach ---------- */
  function cu() { return typeof currentUser !== 'undefined' ? currentUser : null; }
  function uid() { var u = cu(); return (u && u.id) || null; }
  function getLook() {
    var u = cu(); var meta = (u && u.user_metadata && u.user_metadata.admin_look) || null;
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem('udt_admin_look_' + uid()) || 'null'); } catch (e) {}
    // athlètes : rien ne change tant qu'ils n'ont pas choisi de fond (Story UDT par défaut seulement pour les coachs)
    return Object.assign({}, DEFAULT_LOOK, isAdm() ? {} : { preset: 'none' }, meta || cached || {});
  }
  var _draft = null;
  // Le fond ne s'applique qu'aux comptes admin (coachs) ; les athlètes gardent l'app d'origine.
  function isAdm() { try { return typeof currentProfile !== 'undefined' && !!currentProfile && currentProfile.role === 'admin'; } catch (e) { return false; } }
  // Athlète ayant au moins une programmation : il peut aussi personnaliser son fond (réglage dans son Profil)
  function hasProg() {
    try {
      return (typeof myAccess !== 'undefined' && myAccess && myAccess.size > 0) || (typeof myAccessIds !== 'undefined' && myAccessIds && myAccessIds.size > 0);
    } catch (e) { return false; }
  }
  // Photo perso : coachs, et athlètes autorisés par leur coach (athlete_options.bg_photo)
  var _photoOk = null;
  function canPhoto() { return isAdm() || _photoOk === true; }
  function loadPhotoOk() {
    if (_photoOk !== null || isAdm() || !uid() || typeof sb === 'undefined') return;
    _photoOk = false;
    sb.from('athlete_options').select('bg_photo').eq('athlete_id', uid()).maybeSingle().then(function (r) {
      _photoOk = !!(r.data && r.data.bg_photo);
      if (_photoOk) { _draft = getLook(); applyLook(_draft); injectLookBlock(); }
    }, function () {});
  }
  function canLook() { return isAdm() || hasProg() || canPhoto(); }
  function globalBg() {
    var bg = document.getElementById('anv-bg-global');
    if (!bg && document.body) {
      bg = document.createElement('div');
      bg.id = 'anv-bg-global'; bg.className = 'anv-bg'; bg.setAttribute('aria-hidden', 'true');
      bg.innerHTML = '<div class="anv-bg-img"></div><div class="anv-bg-veil"></div>';
      document.body.insertBefore(bg, document.body.firstChild);
    }
    return bg;
  }
  function applyLook(l) {
    var bg = globalBg(); if (!bg) return;
    var pr = PRESETS.find(function (p) { return p.id === l.preset; }) || (l.preset === 'none' ? null : PRESETS[1]);
    var src = canLook() ? (l.img && canPhoto() ? 'url("' + l.img + '")' : (pr && pr.css !== 'none' ? pr.css : null)) : null;
    bg.classList.toggle('on', !!src);
    document.body.classList.toggle('anv-allbg', !!src);
    if (!src) return;
    var im = $('.anv-bg-img', bg), veil = $('.anv-bg-veil', bg);
    if (l.img && canPhoto()) {
      // photo : noir & blanc, flou et voile gris sombre
      im.style.inset = '-40px';
      im.style.backgroundImage = src;
      im.style.backgroundSize = 'cover';
      im.style.backgroundRepeat = 'no-repeat';
      var c = crop(l);
      im.style.backgroundPosition = c.x + '% ' + c.y + '%';
      im.style.transformOrigin = c.x + '% ' + c.y + '%';
      im.style.transform = 'scale(' + (c.z / 100) + ')';
      im.style.filter = (l.bw ? 'grayscale(1) ' : '') + 'blur(' + (+l.blur || 0) + 'px)';
      veil.style.background = 'rgba(16,17,19,' + ((+l.veil || 0) / 100).toFixed(2) + ')';
    } else {
      // fond uni : dégradé linéaire + grain, sans flou ni voile
      im.style.inset = '0';
      im.style.backgroundImage = NOISE + ',' + src;
      im.style.backgroundSize = '180px 180px, 100% 100%';
      im.style.backgroundRepeat = 'repeat, no-repeat';
      im.style.backgroundPosition = '0 0, center';
      im.style.transform = 'none';
      im.style.filter = 'none';
      veil.style.background = 'transparent';
    }
  }
  // cadrage : point focal X/Y en % et zoom en % (compatible avec l'ancien réglage Haut/Centre/Bas)
  function crop(l) {
    var y0 = l.pos === 'top' ? 0 : l.pos === 'bottom' ? 100 : 50;
    var cl = function (v, a, b, d) { v = +v; return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
    return { x: cl(l.px, 0, 100, 50), y: cl(l.py, 0, 100, y0), z: cl(l.zoom, 100, 250, 100) };
  }
  function readability(l) {
    if (!l.img || l.veil >= 40) return ['#3FB950', 'Lisibilité bonne'];
    if (l.veil >= 25) return ['#E3B341', 'Lisibilité moyenne : vise 40 % de voile'];
    return ['#E5484D', 'Lisibilité faible : monte le voile'];
  }

  function lookHost() {
    if (isAdm()) return document.getElementById('admin-colors');
    if (!hasProg() && !canPhoto()) return null;
    return document.getElementById('pf-top') || document.getElementById('page-profil');
  }
  function injectLookBlock() {
    var host = lookHost(), cur = document.getElementById('anv-look');
    if (!host) { if (cur && !isAdm()) cur.remove(); return; }
    if (cur && host.contains(cur)) return;
    if (cur) cur.remove();
    var box = document.createElement('div');
    box.id = 'anv-look';
    if (isAdm()) host.insertBefore(box, host.firstChild);
    else { box.className = 'anv-in-profil'; try { if (localStorage.getItem('udt_look_open') === '1') box.classList.add('open'); } catch (e) {} host.appendChild(box); }
    _draft = getLook();
    renderLook();
  }
  function renderLook(msg) {
    var box = document.getElementById('anv-look'); if (!box || !_draft) return;
    // Photo perso : réservée aux coachs (admin). Les athlètes n'ont que les fonds unis (aucun stockage).
    var photo = canPhoto();
    if (!photo && _draft.img) { _draft.img = null; _draft._file = null; }
    var l = _draft, rd = readability(l);
    box.innerHTML =
      '<button type="button" class="anv-t" id="anv-t">MON FOND D\'ÉCRAN<span class="anv-chev" aria-hidden="true">▾</span></button>' +
      '<div class="anv-body">' +
      '<div class="anv-sub">Visible uniquement par toi, dans toute l\'app (ordi et téléphone) ; personne d\'autre ne le voit.' + (photo ? ' Sur téléphone, une photo verticale rend le mieux.' : '') + '</div>' +
      '<div class="anv-pres">' +
        PRESETS.map(function (p) {
          return '<button type="button" class="anv-pre' + (!l.img && l.preset === p.id ? ' sel' : '') + '" data-p="' + p.id + '" style="' + (p.css !== 'none' ? 'background-image:' + NOISE.replace(/"/g, '&quot;') + ',' + p.css + ';background-size:180px 180px,100% 100%' : '') + '">' + p.label + '</button>';
        }).join('') +
        (!photo ? '' : '<label class="anv-pre' + (l.img ? ' sel' : '') + '" style="align-items:center;justify-content:center;text-align:center;' + (l.img ? 'background:url(&quot;' + l.img + '&quot;) center/cover;filter:grayscale(1)' : 'border-style:dashed;color:var(--muted)') + '">Ma photo<input type="file" accept="image/*" id="anv-file"></label>') +
      '</div>' +
      (!photo ? '' : '<label class="anv-rg">Voile gris sombre (photo) : <b id="anv-v">' + l.veil + ' %</b><input type="range" min="0" max="85" value="' + l.veil + '" id="anv-veil"></label>' +
      '<label class="anv-rg">Flou (photo) : <b id="anv-b">' + l.blur + ' px</b><input type="range" min="0" max="30" value="' + l.blur + '" id="anv-blur"></label>') +
      (photo && l.img ? '<div class="anv-crop" role="group" aria-label="Cadrage de la photo">' +
        '<div class="anv-crop-h"><b style="color:var(--text)">Cadrage</b> : fais glisser la photo dans un des aperçus, règle le zoom.</div>' +
        '<div class="anv-frames">' +
          '<div class="anv-fr"><div class="anv-frame anv-f-tel" data-fr="1"><div class="anv-fi"></div><div class="anv-fv"></div><div class="anv-fu"></div></div>TÉLÉPHONE</div>' +
          '<div class="anv-fr"><div class="anv-frame anv-f-pc" data-fr="1"><div class="anv-fi"></div><div class="anv-fv"></div><div class="anv-fu"></div></div>ORDINATEUR</div>' +
        '</div>' +
        '<label class="anv-rg" style="margin:0">Zoom : <b id="anv-zv">' + crop(l).z + ' %</b><input type="range" min="100" max="250" step="5" value="' + crop(l).z + '" id="anv-zoom"></label>' +
        '<div><button type="button" class="anv-btn" id="anv-recenter">Recentrer</button></div>' +
      '</div>' : '') +
      '<div class="anv-row">' +
        (!photo ? '' : '<button type="button" class="anv-btn" id="anv-bw" aria-pressed="' + (l.bw ? 'true' : 'false') + '">Noir &amp; blanc : ' + (l.bw ? 'oui' : 'non') + '</button>' +
        '<button type="button" class="anv-btn" id="anv-post">Style « post photo »</button>') +
        '<button type="button" class="btn-primary" id="anv-save" style="width:auto;padding:0 18px;min-height:40px">Enregistrer</button>' +
        '<span class="anv-msg" id="anv-msg">' + (msg || '') + '</span>' +
      '</div>' +
      (!photo ? '' : '<div class="anv-read" id="anv-read"><i style="background:' + rd[0] + '"></i>' + rd[1] + '</div>') +
      '</div>';
    var tt = $('#anv-t', box);
    tt.setAttribute('aria-expanded', box.classList.contains('anv-in-profil') ? (box.classList.contains('open') ? 'true' : 'false') : 'true');
    tt.addEventListener('click', function () {
      if (!box.classList.contains('anv-in-profil')) return;
      box.classList.toggle('open');
      tt.setAttribute('aria-expanded', box.classList.contains('open') ? 'true' : 'false');
      try { localStorage.setItem('udt_look_open', box.classList.contains('open') ? '1' : '0'); } catch (e) {}
    });

    $$('.anv-pre[data-p]', box).forEach(function (b) {
      b.addEventListener('click', function () { _draft.preset = b.dataset.p; _draft.img = null; _draft._file = null; applyLook(_draft); renderLook(); });
    });
    if (!photo) { $('#anv-save', box).addEventListener('click', save); return; }
    $('#anv-file', box).addEventListener('change', onFile);
    function live() {
      _draft.veil = +$('#anv-veil', box).value; _draft.blur = +$('#anv-blur', box).value;
      $('#anv-v', box).textContent = _draft.veil + ' %'; $('#anv-b', box).textContent = _draft.blur + ' px';
      var r = readability(_draft);
      $('#anv-read', box).innerHTML = '<i style="background:' + r[0] + '"></i>' + r[1];
      applyLook(_draft);
      if (_draft.img) paintFrames(box);
    }
    $('#anv-veil', box).addEventListener('input', live);
    $('#anv-blur', box).addEventListener('input', live);
    if (l.img) bindCrop(box);
    $('#anv-bw', box).addEventListener('click', function () { _draft.bw = !_draft.bw; applyLook(_draft); renderLook(); });
    $('#anv-post', box).addEventListener('click', function () { _draft.bw = true; _draft.veil = 45; _draft.blur = 10; applyLook(_draft); renderLook(); });
    $('#anv-save', box).addEventListener('click', save);
  }

  function paintFrames(box) {
    var l = _draft, c = crop(l);
    $$('.anv-frame', box).forEach(function (f) {
      var fi = $('.anv-fi', f);
      fi.style.backgroundImage = 'url("' + l.img + '")';
      fi.style.backgroundPosition = c.x + '% ' + c.y + '%';
      fi.style.transformOrigin = c.x + '% ' + c.y + '%';
      fi.style.transform = 'scale(' + (c.z / 100) + ')';
      fi.style.filter = (l.bw ? 'grayscale(1) ' : '') + 'blur(' + Math.round((+l.blur || 0) / 4) + 'px)';
      $('.anv-fv', f).style.background = 'rgba(16,17,19,' + ((+l.veil || 0) / 100).toFixed(2) + ')';
    });
    var zv = $('#anv-zv', box); if (zv) zv.textContent = c.z + ' %';
  }
  function bindCrop(box) {
    paintFrames(box);
    var raf = 0;
    function push() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; paintFrames(box); applyLook(_draft); }); }
    $$('.anv-frame', box).forEach(function (f) {
      var drag = null;
      f.addEventListener('pointerdown', function (e) {
        var c = crop(_draft);
        drag = { x: e.clientX, y: e.clientY, px: c.x, py: c.y, w: f.clientWidth, h: f.clientHeight, z: c.z / 100 };
        try { f.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
      });
      f.addEventListener('pointermove', function (e) {
        if (!drag) return;
        // glisser la photo vers la droite = montrer davantage sa partie gauche
        var k = 1.6 / drag.z;
        _draft.px = Math.min(100, Math.max(0, drag.px - (e.clientX - drag.x) / drag.w * 100 * k));
        _draft.py = Math.min(100, Math.max(0, drag.py - (e.clientY - drag.y) / drag.h * 100 * k));
        _draft.px = Math.round(_draft.px); _draft.py = Math.round(_draft.py);
        delete _draft.pos;
        push();
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { f.addEventListener(t, function () { drag = null; }); });
    });
    var z = $('#anv-zoom', box);
    if (z) z.addEventListener('input', function () { _draft.zoom = +z.value; push(); });
    var rc = $('#anv-recenter', box);
    if (rc) rc.addEventListener('click', function () { _draft.px = 50; _draft.py = 50; _draft.zoom = 100; delete _draft.pos; var zz = $('#anv-zoom', box); if (zz) zz.value = 100; push(); });
  }

  function onFile(ev) {
    var f = ev.target.files && ev.target.files[0]; if (!f) return;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var max = 1800, s = Math.min(1, max / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (blob) {
        _draft._file = blob; _draft.px = 50; _draft.py = 50; _draft.zoom = 100; delete _draft.pos;
        _draft.img = c.toDataURL('image/jpeg', 0.6);
        applyLook(_draft); renderLook('Photo prête : pense à enregistrer');
      }, 'image/jpeg', 0.82);
    };
    img.onerror = function () { renderLook('Image illisible'); };
    img.src = url;
  }

  async function save() {
    var id = uid(); if (!id || typeof sb === 'undefined') return;
    renderLook('Enregistrement…');
    if (!canPhoto()) { _draft.img = null; _draft._file = null; }
    var out = { preset: _draft.preset, veil: _draft.veil, blur: _draft.blur, bw: _draft.bw, img: _draft.img, px: crop(_draft).x, py: crop(_draft).y, zoom: crop(_draft).z };
    try {
      if (_draft._file) {
        var path = id + '/admin-bg.jpg';
        var up = await sb.storage.from('avatars').upload(path, _draft._file, { upsert: true, contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        out.img = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?t=' + Date.now();
      }
      var r = await sb.auth.updateUser({ data: { admin_look: out } });
      if (r.error) throw r.error;
      if (r.data && r.data.user) currentUser = r.data.user;
      try { localStorage.setItem('udt_admin_look_' + id, JSON.stringify(out)); } catch (e) {}
      _draft = Object.assign({}, out);
      applyLook(_draft); renderLook('Enregistré');
    } catch (e) {
      console.error('[admin-nav] fond', e);
      renderLook('Erreur : ' + (e.message || e));
    }
  }

  /* ---------- démarrage ---------- */
  function init() {
    if (!document.getElementById('anv-css')) {
      var st = document.createElement('style'); st.id = 'anv-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var pending = false;
    function schedule() { if (pending) return; pending = true; requestAnimationFrame(function () { pending = false; build(); }); }
    build();
    var page = document.getElementById('page-admin');
    if (page) new MutationObserver(function (muts) {
      // ignore nos propres changements dans le menu
      if (muts.every(function (m) { return m.target.closest && m.target.closest('#anv-side,#anv-look,.anv-bg'); })) return;
      schedule();
    }).observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    var _id = uid(), _adm = canLook();
    applyLook(getLook());
    // La session gardée sur l'appareil peut contenir un ancien réglage : on relit le compte sur le serveur
    // (au démarrage, quand le compte admin est connu, et à chaque retour sur l'app).
    var _fetching = false, _lastFetch = 0;
    function refreshFromServer(force) {
      if (_fetching || !canLook() || typeof sb === 'undefined') return;
      if (!force && Date.now() - _lastFetch < 30000) return;
      _fetching = true; _lastFetch = Date.now();
      sb.auth.getUser().then(function (r) {
        var u = r && r.data && r.data.user;
        if (u && typeof currentUser !== 'undefined' && currentUser && u.id === currentUser.id) {
          currentUser = u;
          var look = u.user_metadata && u.user_metadata.admin_look;
          if (look) { try { localStorage.setItem('udt_admin_look_' + u.id, JSON.stringify(look)); } catch (e) {} }
          if (!document.getElementById('anv-look') || !_draft || !_draft._file) {
            _draft = null; var blk = document.getElementById('anv-look'); if (blk) blk.remove();
            applyLook(getLook()); build();
          }
        }
      }).catch(function () {}).then(function () { _fetching = false; });
    }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshFromServer(false); });
    var _synced = false;
    setInterval(function () { loadPhotoOk(); if (canLook() !== _adm) { _adm = canLook(); applyLook(_draft || getLook()); }
      if (canLook() && !_synced) { _synced = true; refreshFromServer(true); }
      injectLookBlock();
      if (uid() !== _id) { _id = uid(); _photoOk = null; _draft = null; var b = document.getElementById('anv-look'); if (b) b.remove(); applyLook(getLook()); build(); } }, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
