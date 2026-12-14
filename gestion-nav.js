/* Bouton « Admin » des gestionnaires (comptes non admin) : un seul bouton dans la barre du bas,
   qui regroupe les modules auxquels le compte a accès (Shop, Contenu…).
   Chaque module s'inscrit avec UDGestion.register(clé, { label, order, allowed(), open() })
   et place son panneau dans UDGestion.host(clé). Charte v2 (crème, teal, Space Grotesk). */
(function () {
  'use strict';
  if (window.UDGestion) return;
  var mods = {}, cur = null;

  function prof() { try { return typeof currentProfile !== 'undefined' ? currentProfile : null; } catch (e) { return null; } }
  function list() {
    return Object.keys(mods).map(function (k) { return mods[k]; })
      .filter(function (m) { try { return !!m.allowed(); } catch (e) { return false; } })
      .sort(function (a, b) { return a.order - b.order; });
  }

  function css() {
    if (document.getElementById('gs-css')) return;
    var s = document.createElement('style'); s.id = 'gs-css';
    s.textContent =
      '#page-gestion{padding:14px 12px 90px}' +
      '#gs-tabs{display:flex;gap:8px;margin:0 0 16px;flex-wrap:wrap}' +
      '#gs-tabs[hidden]{display:none}' +
      '#gs-tabs button{font:700 13px "Space Grotesk",system-ui,sans-serif;letter-spacing:.02em;background:rgba(246,244,232,.07);color:#F6F4E8;' +
      'border:1px solid rgba(246,244,232,.16);border-radius:999px;padding:8px 16px;cursor:pointer}' +
      '#gs-tabs button.on{background:#14A595;border-color:#14A595;color:#161616}';
    document.head.appendChild(s);
  }

  function page() {
    var pg = document.getElementById('page-gestion');
    if (pg) return pg;
    var admin = document.getElementById('page-admin');
    if (!admin) return null;
    css();
    pg = document.createElement('div'); pg.className = 'page'; pg.id = 'page-gestion'; pg.style.display = 'none';
    pg.innerHTML = '<div id="gs-tabs"></div>';
    admin.parentNode.insertBefore(pg, admin.nextSibling);
    pg.querySelector('#gs-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-gs]'); if (b) show(b.dataset.gs);
    });
    return pg;
  }

  function host(key) {
    var pg = page(); if (!pg) return null;
    var h = document.getElementById('gs-host-' + key);
    if (!h) { h = document.createElement('div'); h.id = 'gs-host-' + key; h.style.display = 'none'; pg.appendChild(h); }
    return h;
  }

  function drawTabs(l) {
    var t = document.getElementById('gs-tabs'); if (!t) return;
    t.hidden = l.length < 2;
    t.innerHTML = l.map(function (m) { return '<button type="button" data-gs="' + m.key + '" class="' + (m.key === cur ? 'on' : '') + '">' + m.label + '</button>'; }).join('');
  }

  function show(key) {
    var l = list(); if (!l.length) return;
    if (!l.some(function (m) { return m.key === key; })) key = l[0].key;
    cur = key;
    Object.keys(mods).forEach(function (k) { var h = document.getElementById('gs-host-' + k); if (h) h.style.display = k === key ? '' : 'none'; });
    drawTabs(l);
    try { mods[key].open(); } catch (e) { console.error('[gestion]', e); }
  }

  function openPage() {
    if (!page()) return;
    if (typeof goPage === 'function') goPage('gestion');
    show(cur);
  }

  function sync() {
    var l = list(), btn = document.getElementById('gs-menu-item');
    if (!l.length) { if (btn) btn.style.display = 'none'; return; }
    if (!page()) return;
    var profBtn = document.querySelector('#bottom-nav .nav-btn[data-page="profil"]');
    if (!btn && profBtn) {
      btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nav-btn'; btn.id = 'gs-menu-item';
      btn.dataset.page = 'gestion';
      btn.onclick = openPage;
      profBtn.parentNode.insertBefore(btn, profBtn.nextSibling);
    }
    if (!btn) return;
    // Un admin de studio a déjà son bouton « Admin » : on appelle celui-ci « Gestion » pour ne pas doubler le nom.
    var p = prof(), label = p && p.role === 'admin' ? 'Gestion' : 'Admin';
    var html = '<span class="nav-icon">⚙️</span><span class="nav-label">' + label + '</span>';
    if (btn.innerHTML !== html) btn.innerHTML = html;
    btn.style.display = '';
    if (document.getElementById('page-gestion').style.display !== 'none') drawTabs(l);
  }

  window.UDGestion = {
    register: function (key, o) { mods[key] = { key: key, label: o.label, order: o.order || 0, allowed: o.allowed, open: o.open }; sync(); },
    host: host,
    sync: sync
  };
  setInterval(sync, 1500);
})();
