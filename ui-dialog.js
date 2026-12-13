/* =========================================================================
   FENÊTRES DE L'APP — remplacent confirm() / alert() du navigateur
   udtConfirm(message, {ok, cancel, danger}) → Promise<boolean>
   udtAlert(message)                         → Promise<void>
   udtPrompt(message, valeur)                → Promise<string|null>
   Style de l'app : fond sombre, titre Bebas, bouton thème (ou rouge pour
   une suppression), fonctionne au clavier (Entrée / Échap) et en mode clair.
   ========================================================================= */
(function () {
  if (window.udtConfirm) return;

  var CSS = [
    '.udt-dlg-ov{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:20px;animation:udtDlgIn .14s ease-out}',
    '.udt-dlg{width:100%;max-width:400px;background:var(--dark);border:1px solid var(--border2);border-radius:18px;padding:20px 18px 16px;box-shadow:0 20px 60px rgba(0,0,0,.5)}',
    '.udt-dlg-ic{width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;margin-bottom:12px;background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent)}',
    '.udt-dlg.danger .udt-dlg-ic{background:color-mix(in srgb,var(--red) 14%,transparent);color:var(--red)}',
    '.udt-dlg-ic svg{width:22px;height:22px}',
    '.udt-dlg-t{font:400 22px/1.15 "Bebas Neue",sans-serif;letter-spacing:1.5px;color:var(--text);margin:0 0 6px}',
    '.udt-dlg-m{font:14px/1.55 "DM Sans",sans-serif;color:var(--text2,var(--text));white-space:pre-line;max-height:50vh;overflow:auto}',
    '.udt-dlg-in{width:100%;box-sizing:border-box;min-height:46px;margin-top:12px;padding:0 14px;border-radius:12px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:15px "DM Sans",sans-serif}',
    '.udt-dlg-in:focus{outline:none;border-color:var(--accent)}',
    '.udt-dlg-b{display:flex;gap:8px;margin-top:18px}',
    '.udt-dlg-b button{flex:1;min-height:46px;border-radius:12px;font:700 14px "DM Sans",sans-serif;cursor:pointer;border:1px solid var(--border2)}',
    '.udt-dlg-b .no{background:transparent;color:var(--text)}',
    '.udt-dlg-b .yes{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '.udt-dlg.danger .udt-dlg-b .yes{background:var(--red);border-color:var(--red);color:#fff}',
    ':root[data-theme="light"] .udt-dlg-ov{background:rgba(20,20,20,.35)}',
    ':root[data-theme="light"] .udt-dlg{box-shadow:0 20px 50px rgba(0,0,0,.18)}',
    '@keyframes udtDlgIn{from{opacity:0}to{opacity:1}}'
  ].join('\n');
  var IC = {
    ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.6"/><circle cx="12" cy="16.8" r=".9" fill="currentColor"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".9" fill="currentColor"/></svg>'
  };
  function css() { if (!document.getElementById('udt-dlg-css')) { var s = document.createElement('style'); s.id = 'udt-dlg-css'; s.textContent = CSS; document.head.appendChild(s); } }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // Titre = 1re ligne (si le message en a plusieurs), corps = le reste ; émojis d'alerte retirés
  function split(msg) {
    var m = String(msg == null ? '' : msg).replace(/^[\s⚠️⛔❌✅🗑️ℹ️]+/u, '').trim();
    var parts = m.split(/\n\s*\n/);
    if (parts.length > 1 && parts[0].length <= 90) return { t: parts[0].trim(), b: parts.slice(1).join('\n\n').trim() };
    if (m.length <= 70) return { t: m, b: '' };
    return { t: '', b: m };
  }
  var DANGER = /(supprim|effac|révoqu|retir|déconnect|irréversible|définitivement)/i;

  function open(kind, msg, opts) {
    opts = opts || {};
    css();
    return new Promise(function (resolve) {
      var p = split(msg), danger = kind === 'confirm' && (opts.danger != null ? opts.danger : DANGER.test(String(msg)));
      var okLbl = opts.ok || (kind === 'alert' ? 'OK' : kind === 'prompt' ? 'Valider' : danger ? (/(révoqu)/i.test(msg) ? 'Révoquer' : /(retir)/i.test(msg) ? 'Retirer' : /(déconnect)/i.test(msg) ? 'Déconnecter' : 'Supprimer') : 'Confirmer');
      var ov = document.createElement('div');
      ov.className = 'udt-dlg-ov';
      var prev = document.activeElement;
      ov.innerHTML = '<div class="udt-dlg' + (danger ? ' danger' : '') + '" role="' + (kind === 'alert' ? 'alertdialog' : 'dialog') + '" aria-modal="true" aria-labelledby="udt-dlg-t">' +
        '<div class="udt-dlg-ic">' + (kind === 'prompt' ? IC.edit : kind === 'alert' ? (/(erreur|impossible|échec)/i.test(msg) ? IC.warn : IC.info) : danger ? IC.del : IC.ask) + '</div>' +
        (p.t ? '<div class="udt-dlg-t" id="udt-dlg-t">' + esc(p.t) + '</div>' : '') +
        (p.b ? '<div class="udt-dlg-m">' + esc(p.b) + '</div>' : '') +
        (kind === 'prompt' ? '<input class="udt-dlg-in" type="text" autocomplete="off" value="' + esc(opts.value == null ? '' : opts.value) + '" aria-label="' + esc(p.t || p.b) + '">' : '') +
        '<div class="udt-dlg-b">' + (kind !== 'alert' ? '<button type="button" class="no">' + esc(opts.cancel || 'Annuler') + '</button>' : '') +
        '<button type="button" class="yes">' + esc(okLbl) + '</button></div></div>';
      function done(v) {
        document.removeEventListener('keydown', key, true);
        ov.remove();
        try { if (prev && prev.focus) prev.focus(); } catch (e) {}
        var inp = ov.querySelector('.udt-dlg-in');
        resolve(kind === 'alert' ? undefined : kind === 'prompt' ? (v ? inp.value : null) : v);
      }
      function key(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
      }
      ov.addEventListener('click', function (e) { if (e.target === ov) done(false); });
      ov.querySelector('.yes').onclick = function () { done(true); };
      var no = ov.querySelector('.no'); if (no) no.onclick = function () { done(false); };
      document.addEventListener('keydown', key, true);
      document.body.appendChild(ov);
      setTimeout(function () { var inp = ov.querySelector('.udt-dlg-in'); if (inp) { inp.focus(); inp.select(); } else (no || ov.querySelector('.yes')).focus(); }, 30);
    });
  }
  window.udtConfirm = function (msg, opts) { return open('confirm', msg, opts); };
  window.udtAlert = function (msg) { return open('alert', msg); };
  window.udtPrompt = function (msg, value) { return open('prompt', msg, { value: value }); };
  // Les alert() restants (messages d'info) passent par la fenêtre de l'app
  try { window.alert = function (msg) { window.udtAlert(msg); }; } catch (e) {}
})();
