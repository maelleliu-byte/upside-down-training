/* =========================================================================
   ICÔNES DE L'APP — un seul jeu d'icônes au trait (couleur du texte / du thème)
   Remplace les émojis de navigation (barre du bas, menu du Profil, en-têtes de
   cartes) pour un rendu d'appli homogène, comme le menu Admin.
   Les émojis restent dans les contenus (séances, messages, notes).
   ========================================================================= */
(function () {
  if (window.__udtIcons) return;
  window.__udtIcons = true;

  // Tracés 24×24, trait 2 px, sans remplissage (couleur = currentColor)
  var P = {
    prog: '<path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12"/>',
    pr: '<path d="M4 19h16"/><path d="M6 16l4-5 3 3 5-7"/><path d="M15 7h3v3"/>',
    videos: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/>',
    profil: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    admin: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
    shop: '<path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
    idcard: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5 16c.6-1.6 2-2.4 3.5-2.4s2.9.8 3.5 2.4M14.5 9.5h4M14.5 13h4"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.4-1.9l-.5-1.2c-.4-1 .3-1.9 1.4-1.9H17a4 4 0 0 0 4-4c0-5-4-9-9-9z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="11" cy="7.2" r="1.2" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"/>',
    studio: '<path d="M3 21h18M5 21V9l7-5 7 5v12"/><path d="M9.5 21v-6h5v6"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
    medal: '<circle cx="12" cy="15" r="5"/><path d="M8.5 3.5L10.5 10M15.5 3.5L13.5 10M12 13v4"/>',
    gauge: '<path d="M3.5 17a9 9 0 1 1 17 0"/><path d="M12 14l4-5"/><circle cx="12" cy="14.5" r="1.4" fill="currentColor"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    chat: '<path d="M20.5 12a8.5 8.5 0 0 1-12.4 7.6L3.5 21l1.4-4.4A8.5 8.5 0 1 1 20.5 12z"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'
  };
  var EMO = [
    ['🏋️', 'prog'], ['🏋', 'prog'], ['📈', 'pr'], ['🎬', 'videos'], ['👤', 'profil'], ['⚙️', 'admin'], ['⚙', 'admin'],
    ['🛍️', 'shop'], ['🛍', 'shop'], ['🌙', 'moon'], ['☀️', 'sun'], ['☀', 'sun'], ['📊', 'chart'], ['💳', 'card'],
    ['🪪', 'idcard'], ['🎨', 'palette'], ['🏟️', 'studio'], ['🏟', 'studio'], ['🏆', 'trophy'], ['🏅', 'medal'],
    ['🧪', 'gauge'], ['🎯', 'target'], ['📅', 'calendar'], ['💬', 'chat'], ['📲', 'phone']
  ];
  function svg(name) {
    return '<svg class="udt-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + P[name] + '</svg>';
  }
  // Zones où les émojis servent d'icônes (navigation, en-têtes de cartes du Profil)
  var SEL = [
    '.bottom-nav .nav-icon',
    '#page-profil .menu-item-label',
    '#page-profil .pf-fold-head .pf-ic',
    '#dsp-card .dsp-head > span:first-child',
    '#ob-card-a .ob-ah'
  ].join(',');

  function fix(el) {
    var t = el.firstChild;
    while (t && t.nodeType === 3 && !t.nodeValue.trim()) t = t.nextSibling;
    if (!t || t.nodeType !== 3) return;
    var v = t.nodeValue.replace(/^\s+/, '');
    for (var i = 0; i < EMO.length; i++) {
      var e = EMO[i][0];
      if (v.indexOf(e) === 0) {
        var rest = v.slice(e.length).replace(/^️/, '').replace(/^\s+/, '');
        var span = document.createElement('span');
        span.className = 'udt-ic-w';
        span.innerHTML = svg(EMO[i][1]);
        el.insertBefore(span, t);
        if (rest) { t.nodeValue = rest; } else el.removeChild(t);
        el.classList.add('has-udt-ic');
        return;
      }
    }
  }
  function run() { try { document.querySelectorAll(SEL).forEach(fix); } catch (e) {} }

  var css = document.createElement('style');
  css.id = 'udt-icons-css';
  css.textContent = [
    '.udt-ic{width:1.15em;height:1.15em;display:block}',
    '.udt-ic-w{display:inline-flex;align-items:center;justify-content:center;flex:none}',
    '.bottom-nav .nav-icon{display:flex;align-items:center;justify-content:center;height:24px}',
    '.bottom-nav .nav-icon .udt-ic{width:23px;height:23px}',
    '#page-profil .menu-item-label.has-udt-ic{display:inline-flex;align-items:center;gap:10px}',
    '#page-profil .menu-item-label .udt-ic-w{width:30px;height:30px;border-radius:9px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}',
    '#page-profil .menu-item-label .udt-ic{width:17px;height:17px}',
    '#page-profil .pf-fold-head .pf-ic.has-udt-ic,#dsp-card .dsp-head > span.has-udt-ic{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);font-size:16px}',
    '#ob-card-a .ob-ah.has-udt-ic .udt-ic-w{width:28px;height:28px;border-radius:8px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);font-size:16px}'
  ].join('\n');
  document.head.appendChild(css);

  function init() { run(); setInterval(run, 1200); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
