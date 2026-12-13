/* =========================================================================
   MODE CLAIR — couleur du thème lisible sur fond clair
   La couleur du studio / du thème (ex. teal #2DD4BF) est pensée pour le fond
   sombre : en mode clair on l'assombrit automatiquement jusqu'à un contraste
   suffisant (texte, pastilles, boutons). Retour à la couleur d'origine en
   mode sombre. Chargé tôt (dans <head>), sans dépendance.
   ========================================================================= */
(function () {
  if (window.__udtThemeLight) return;
  window.__udtThemeLight = true;
  var root = document.documentElement, base = null, applied = null, busy = false;

  function rgb(c) {
    c = String(c || '').trim();
    var m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) { var h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&'); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
    m = c.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    return m ? [+m[1], +m[2], +m[3]] : null;
  }
  function lum(c) { return c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (s, v, i) { return s + v * [0.2126, 0.7152, 0.0722][i]; }, 0); }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }
  // Assombrit la couleur jusqu'à un contraste ≥ 4,5 sur le fond clair (#fafaf7), en gardant sa teinte
  function forLight(c) {
    var bg = [250, 250, 247], x = c.slice(), k = 0;
    while (contrast(x, bg) < 4.5 && k++ < 40) x = x.map(function (v) { return v * 0.92; });
    return hex(x);
  }
  function isLight() { return root.getAttribute('data-theme') === 'light'; }
  function sync() {
    if (busy) return;
    var cur = root.style.getPropertyValue('--accent').trim();
    busy = true;
    try {
      if (isLight()) {
        if (cur && cur !== applied) {
          var c = rgb(cur);
          if (c && contrast(c, [250, 250, 247]) < 4.5) { base = cur; applied = forLight(c); root.style.setProperty('--accent', applied); }
          else { base = null; applied = null; }
        }
      } else if (applied && cur === applied && base) {
        root.style.setProperty('--accent', base); applied = null; base = null;
      }
    } finally { busy = false; }
  }
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['style', 'data-theme'] });
  sync();
})();
