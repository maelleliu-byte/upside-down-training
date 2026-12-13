/* =========================================================================
   ICÔNES DE L'APP — un seul jeu d'icônes au trait (couleur du thème)
   Remplace les émojis utilisés comme icônes dans l'interface (barre du bas,
   menus, boutons, onglets, titres, en-têtes de cartes, messages) par des
   icônes au trait, pour un rendu d'appli homogène comme le menu Admin.
   Ne touche pas aux contenus (séances, notes, messages, champs de saisie),
   ni aux médailles, étoiles, symboles ♀/♂ et visages de ressenti.
   ========================================================================= */
(function () {
  if (window.__udtIcons) return;
  window.__udtIcons = true;

  // Tracés 24×24, trait 1,8 px (couleur = currentColor)
  var P = {
    prog: '<path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12"/>',
    pr: '<path d="M4 19h16"/><path d="M6 16l4-5 3 3 5-7"/><path d="M15 7h3v3"/>',
    down: '<path d="M4 19h16"/><path d="M6 8l4 5 3-3 5 6"/><path d="M15 16h3v-3"/>',
    videos: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/>',
    profil: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    users: '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.7-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><circle cx="16.5" cy="8" r="2.5"/><path d="M16 13.5c2.4 0 4 1.4 4.5 4"/>',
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
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    warn: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".9" fill="currentColor"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7L16.2 9.5"/>',
    err: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
    clip: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3.5h6v1M8.5 10h7M8.5 14h7M8.5 18h4"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    note: '<path d="M6 3.5h9l4 4V20.5H6z"/><path d="M15 3.5v4h4M9 12h7M9 16h5"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.9-8.3.4 2 1.6 3.3 2.9 3.8C12.8 7.5 13.5 5 15.5 3c.2 3.4 3 5.8 3 10.8C18.5 18.4 15.9 21 12 21z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.1a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    pulse: '<path d="M3 12h4l2-4 4 9 2.5-5H21"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    hourglass: '<path d="M6.5 3.5h11M6.5 20.5h11M7.5 3.5c0 4.5 4.5 5.5 4.5 8.5s-4.5 4-4.5 8.5M16.5 3.5c0 4.5-4.5 5.5-4.5 8.5s4.5 4 4.5 8.5"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 2.5h4M18.5 6.5l1.5-1.5"/>',
    save: '<path d="M5 3.5h11.5l3 3V20.5H5z"/><path d="M8 3.5v5h7v-5M8 20.5v-6h8v6"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    bulb: '<path d="M9 17.5h6M10 20.5h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17.5h5.2V15.8c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    tools: '<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M9 8V5.5h6V8M3 13h18M10.5 13v2h3v-2"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5"/>',
    refresh: '<path d="M20 6v5h-5M4 18v-5h5"/><path d="M18.5 11A7 7 0 0 0 6.3 7.3L4 9.5M5.5 13a7 7 0 0 0 12.2 3.7L20 14.5"/>',
    book: '<path d="M4 4.5h6a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H4zM20 4.5h-6a2 2 0 0 0-2 2V20a2 2 0 0 1 2-2h6z"/>',
    camera: '<path d="M4 7.5h3.5L9 5h6l1.5 2.5H20v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
    run: '<circle cx="14.5" cy="4.5" r="1.8"/><path d="M8 21l3-6 3 2.5V21M6 11l3.5-3.5 4 1 2 3 3 .5M10.5 15l-1.5-4"/>',
    bike: '<circle cx="6" cy="16" r="3.8"/><circle cx="18" cy="16" r="3.8"/><path d="M6 16l3.5-7h5l3.5 7M9.5 9L12 16h-6M14.5 9l-1-3h-2"/>',
    row: '<path d="M3 17.5h18M6 17.5l3-7 5 2 3-4"/><circle cx="16.5" cy="6" r="1.8"/>',
    yoga: '<circle cx="12" cy="4.8" r="1.8"/><path d="M12 7.5v6M5 10.5l7 2 7-2M8 20.5l4-7 4 7"/>',
    bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8M12 8.5v12M12 8.5C10.5 4 7 4 7 6.5S12 8.5 12 8.5zM12 8.5C13.5 4 17 4 17 6.5S12 8.5 12 8.5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M3 17l5-4.5 4 3.5 3-2.5 6 5"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    next: '<path d="M6 5.5l9 6.5-9 6.5zM18 5v14"/>',
    sound: '<path d="M4 9.5h4l5-4v13l-5-4H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h4l5-4v13l-5-4H4z"/><path d="M17 9.5l4 5M21 9.5l-4 5"/>',
    sleep: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/><path d="M15 3.5h3.5L15 7h3.5"/>',
    drop: '<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z"/>',
    leg: '<path d="M9 3v8.5l-1.5 6.5c-.3 1.4.7 2.5 2 2.5H16"/><path d="M13 3v8l1.5 4"/>',
    hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4.5a1.5 1.5 0 0 1 3 0v6M14 10.5V6a1.5 1.5 0 0 1 3 0v7c0 4.2-2.5 7.5-6.5 7.5-2.4 0-4-1.2-5.2-3.2L3.8 14a1.5 1.5 0 0 1 2.5-1.6L8 14.5"/>',
    kid: '<circle cx="12" cy="6" r="2.5"/><path d="M8 21v-5.5L6 12M16 21v-5.5l2-3.5M8.5 10.5h7v5h-7z"/>',
    shirt: '<path d="M8 3.5L3.5 7l2.5 3.5 2-1V20.5h8V9.5l2 1L20.5 7 16 3.5c-.5 1.6-2 2.5-4 2.5s-3.5-.9-4-2.5z"/>',
    gem: '<path d="M7 4h10l4 5-9 11L3 9z"/><path d="M3 9h18M9.5 4L8 9l4 11 4-11-1.5-5"/>',
    broom: '<path d="M14 3l-4 9M7 13h8l2 8H5z"/><path d="M9 17v4M13 17v4"/>',
    ghost: '<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.5-2-2.3 2-2.2-2-2.2 2-2.3-2z"/><circle cx="9.5" cy="11" r="1" fill="currentColor"/><circle cx="14.5" cy="11" r="1" fill="currentColor"/>',
    wave: '<path d="M7 13V7.5a1.5 1.5 0 0 1 3 0V12M10 11V5a1.5 1.5 0 0 1 3 0v6M13 11V6a1.5 1.5 0 0 1 3 0v7c0 4.2-2.5 7.5-6.5 7.5-2.4 0-4-1.2-5.2-3.2L3 14a1.5 1.5 0 0 1 2.5-1.6L7 14.5"/>'
  };
  // émoji → [icône, teinte] (teinte : a = couleur du thème, r = rouge, o = orange, '' = couleur du texte)
  var E = {
    '🏋️': ['prog', 'a'], '🏋': ['prog', 'a'], '💪': ['prog', 'a'], '📈': ['pr', 'a'], '📉': ['down', 'o'], '🎬': ['videos', 'a'],
    '👤': ['profil', 'a'], '👥': ['users', 'a'], '⚙️': ['admin', 'a'], '⚙': ['admin', 'a'], '🛍️': ['shop', 'a'], '🛍': ['shop', 'a'],
    '🌙': ['moon', 'a'], '☀️': ['sun', 'a'], '☀': ['sun', 'a'], '📊': ['chart', 'a'], '💳': ['card', 'a'], '🪪': ['idcard', 'a'],
    '🎨': ['palette', 'a'], '🏟️': ['studio', 'a'], '🏟': ['studio', 'a'], '🏆': ['trophy', 'a'], '🏅': ['medal', 'a'], '🎖️': ['medal', 'a'],
    '🧪': ['gauge', 'a'], '🎯': ['target', 'a'], '📅': ['calendar', 'a'], '🗓️': ['calendar', 'a'], '🗓': ['calendar', 'a'],
    '💬': ['chat', 'a'], '📲': ['phone', 'a'], '⚡': ['bolt', 'a'], '⚠️': ['warn', 'o'], '⚠': ['warn', 'o'], '🚨': ['warn', 'r'],
    '✅': ['ok', 'a'], '❌': ['err', 'r'], '🚫': ['ban', 'r'], '⛔': ['ban', 'r'], '📋': ['clip', 'a'], '🗑️': ['trash', 'r'], '🗑': ['trash', 'r'],
    '✏️': ['edit', 'a'], '✏': ['edit', 'a'], '📝': ['note', 'a'], '🔥': ['flame', 'o'], '🫀': ['pulse', 'r'], '❤️': ['heart', 'r'],
    '🩺': ['pulse', 'r'], '🫁': ['pulse', 'a'], '✨': ['sparkle', 'a'], '🎉': ['sparkle', 'a'], '🚀': ['sparkle', 'a'], '💯': ['sparkle', 'a'],
    '⏳': ['hourglass', ''], '⏱️': ['timer', 'a'], '⏱': ['timer', 'a'], '💾': ['save', 'a'], '👁️': ['eye', ''], '👁': ['eye', ''],
    '🔒': ['lock', ''], '💡': ['bulb', 'a'], '🧰': ['tools', 'a'], '🔗': ['link', 'a'], '🔍': ['search', ''], '🔎': ['search', ''],
    '🔄': ['refresh', 'a'], '🔁': ['refresh', 'a'], '🔀': ['refresh', 'a'], '📚': ['book', 'a'], '📸': ['camera', 'a'], '📷': ['camera', 'a'],
    '🏃': ['run', 'a'], '🚴': ['bike', 'a'], '🚣': ['row', 'a'], '🧘': ['yoga', 'a'], '🤸': ['yoga', 'a'], '🔔': ['bell', 'a'],
    '🎁': ['gift', 'a'], '➕': ['plus', 'a'], '🖼️': ['image', 'a'], '🖼': ['image', 'a'], '⏸️': ['pause', ''], '⏭': ['next', ''], '⏭️': ['next', ''],
    '🔊': ['sound', ''], '🔇': ['mute', ''], '😴': ['sleep', 'a'], '💤': ['sleep', 'a'], '🩸': ['drop', 'r'], '🦵': ['leg', 'a'],
    '👈': ['hand', ''], '🧒': ['kid', 'a'], '🎽': ['shirt', 'a'], '💎': ['gem', 'a'], '🧹': ['broom', ''], '👻': ['ghost', ''], '👋': ['wave', 'a'],
    '🌀': ['refresh', 'a'], '🙈': ['eye', '']
  };
  var KEYS = Object.keys(E).sort(function (a, b) { return b.length - a.length; });
  var RE = new RegExp('(' + KEYS.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')️?', 'g');
  var TEST = new RegExp(RE.source);

  function svg(name) {
    return '<svg class="udt-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + P[name] + '</svg>';
  }
  function iconEl(emo) {
    var d = E[emo] || E[emo.replace(/️$/, '')];
    var s = document.createElement('span');
    s.className = 'udt-ic-w' + (d[1] ? ' t-' + d[1] : '');
    s.innerHTML = svg(d[0]);
    return s;
  }

  // Interface (pas les contenus) : où un émoji est une icône
  var CHROME = 'button,a,label,summary,h1,h2,h3,h4,h5,h6,#toast,.toast,.menu-item-label,.nav-icon,.pf-ic,.ot-card-ic,.info-block-title,' +
    '[class*="title"],[class*="-ti"],[class*="head"],[class*="tab"],[class*="chip"],[class*="pill"],[class*="btn"],[class*="label"],[class*="lbl"],' +
    '[class*="sec-"],[class*="-hd"],[class*="-h "],[class*="empty"],[class*="hint"],[class*="ic"]';
  var SKIP = 'textarea,input,select,option,script,style,svg,canvas,[contenteditable],[contenteditable] *,.session-content,.rich-content,.cal-rich-full,' +
    '.info-block-text,.scaling-text,.wcsi-snippet,#profil-badges-section,.comment-text,.udt-ic-w,.podium,[data-no-icons]';

  function fixText(t) {
    var v = t.nodeValue;
    if (!v || !TEST.test(v)) return;
    var p = t.parentElement;
    if (!p || p.closest(SKIP)) return;
    var whole = v.trim();
    var only = new RegExp('^' + RE.source + '$').test(whole);
    if (!only && !p.closest(CHROME)) return;          // texte courant d'un contenu : on laisse
    RE.lastIndex = 0;
    var frag = document.createDocumentFragment(), last = 0, m;
    while ((m = RE.exec(v))) {
      if (m.index > last) frag.appendChild(document.createTextNode(v.slice(last, m.index)));
      frag.appendChild(iconEl(m[1]));
      last = m.index + m[0].length;
      if (v.charAt(last) === ' ' && !only) { frag.appendChild(document.createTextNode(' ')); last++; }
    }
    if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)));
    p.classList.add('has-udt-ic');
    if (only) p.classList.add('udt-ic-only');
    t.parentNode.replaceChild(frag, t);
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1 || root.closest && root.closest('.udt-ic-w')) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), list = [], n;
    while ((n = w.nextNode())) if (TEST.test(n.nodeValue)) list.push(n);
    list.forEach(fixText);
  }

  var queue = new Set(), timer = null;
  function flush() { timer = null; var q = Array.from(queue); queue.clear(); q.forEach(scan); }
  var mo = new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === 'characterData') queue.add(m.target);
      else m.addedNodes.forEach(function (n) { queue.add(n); });
    });
    if (!timer) timer = setTimeout(flush, 40);
  });

  var css = document.createElement('style');
  css.id = 'udt-icons-css';
  css.textContent = [
    '.udt-ic{width:1.15em;height:1.15em;display:block}',
    '.udt-ic-w{display:inline-flex;align-items:center;justify-content:center;flex:none;vertical-align:-.18em;line-height:1}',
    '.udt-ic-w.t-a{color:var(--accent)}.udt-ic-w.t-r{color:var(--red)}.udt-ic-w.t-o{color:var(--orange)}',
    'button .udt-ic-w,a .udt-ic-w,[class*="btn"] .udt-ic-w{color:inherit}',
    '.udt-ic-only .udt-ic-w{color:var(--accent)}',
    '#toast .udt-ic-w,#toast .udt-ic-w.t-a,#toast .udt-ic-w.t-r,#toast .udt-ic-w.t-o{color:inherit}',
    /* barre du bas */
    '.bottom-nav .nav-icon{display:flex;align-items:center;justify-content:center;height:24px}',
    '.bottom-nav .nav-icon .udt-ic-w{color:inherit}',
    '.bottom-nav .nav-icon .udt-ic{width:23px;height:23px}',
    /* menu du Profil + en-têtes de cartes : pastille teintée du thème */
    '#page-profil .menu-item-label.has-udt-ic{display:inline-flex;align-items:center;gap:10px}',
    '#page-profil .menu-item-label>.udt-ic-w:first-child,.pf-fold-head .pf-ic.has-udt-ic,.dsp-head>span.has-udt-ic,.ot-card-ic.has-udt-ic,.chg-head>span.udt-ic-only{width:30px;height:30px;border-radius:9px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}',
    '#page-profil .menu-item-label>.udt-ic-w:first-child{flex:none}',
    '#page-profil .menu-item-label .udt-ic{width:17px;height:17px}',
    '.pf-fold-head .pf-ic.has-udt-ic,.dsp-head>span.has-udt-ic{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;font-size:16px}',
    '.pf-fold-head .pf-ic .udt-ic-w,.dsp-head>span .udt-ic-w,.chg-head>span.udt-ic-only .udt-ic-w{color:var(--accent)}',
    '.chg-head>span.udt-ic-only{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;font-size:15px!important}',
    '.ot-card-ic.has-udt-ic{font-size:22px!important}',
    '.ot-card-ic.has-udt-ic .udt-ic-w{color:var(--accent)}'
  ].join('\n');
  document.head.appendChild(css);

  function init() {
    scan(document.body);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.udtIcon = function (name) { return P[name] ? svg(name) : ''; };
})();
