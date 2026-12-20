/* =========================================================================
   CENTRE DE NOTIFICATIONS — cloche (accueil + admin) et Profil › Notifications
   - Activité : likes, commentaires, messages du coach, planning modifié, rappels,
     et pour les coachs : forme du matin, oublis de charge/score, récap du jour,
     dispos des athlètes, avancement de la programmation.
   - Réglages : activer le push sur cet appareil + choisir les types reçus.
   Données : table notifications (une ligne par notif) et notification_prefs.
   Les push sont envoyés par la fonction push-outbox selon ces réglages.
   ========================================================================= */
(function () {
  if (window.openNotifications) return;

  var KINDS = {
    like: ['Likes sur mes scores', 'heart', 'athlete'],
    comment: ['Commentaires sur mes scores', 'chat', 'athlete'],
    coach_message: ['Messages de mon coach', 'chat', 'athlete'],
    planning: ['Modifications de mon planning', 'calendar', 'athlete'],
    reminder: ['Rappels : charge d’entraînement et score à compléter', 'bell', 'athlete'],
    followup: ['Rendez-vous de suivi (bilans, appels)', 'calendar', 'athlete'],
    recap_week: ['Récap de ma semaine (dimanche 19 h)', 'chart', 'athlete'],
    recap_morning: ['État de forme du matin (9 h)', 'sun', 'coach'],
    missing: ['Charge / scores non renseignés (21 h)', 'warn', 'coach'],
    recap_day: ['Récap du jour (21 h)', 'chart', 'coach'],
    dispos: ['Disponibilités des athlètes', 'calendar', 'coach'],
    avancement: ['Avancement de la programmation (dimanche)', 'clip', 'coach'],
    followup_coach: ['Rappels de mes rendez-vous de suivi', 'calendar', 'coach'],
    video: ['Retours vidéo de mes athlètes', 'chat', 'coach']
  };
  var LOCKED = { coach_message: 1, planning: 1, reminder: 1, followup: 1, recap_week: 1 };
  var S = { items: null, unread: 0, tab: 'list', prefs: null, open: false };

  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function isAdm() { return typeof currentProfile !== 'undefined' && currentProfile && currentProfile.role === 'admin'; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(name) { return window.udtIcon ? window.udtIcon(name) : ''; }
  var BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
  function ago(t) {
    var s = (Date.now() - new Date(t).getTime()) / 1000;
    if (s < 60) return 'à l’instant'; if (s < 3600) return 'il y a ' + Math.floor(s / 60) + ' min';
    if (s < 86400) return 'il y a ' + Math.floor(s / 3600) + ' h';
    var d = new Date(t); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function bucket(t) {
    var d = new Date(t), n = new Date(); n.setHours(0, 0, 0, 0);
    var y = new Date(n); y.setDate(y.getDate() - 1);
    return d >= n ? 'Aujourd’hui' : d >= y ? 'Hier' : 'Plus tôt';
  }

  var CSS = [
    '.nt-bell{position:relative;width:40px;height:40px;border-radius:12px;border:1px solid var(--border);background:var(--card);color:var(--text);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}',
    '.nt-bell svg{width:20px;height:20px}',
    '.nt-bell .nt-n{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--red);color:#fff;font:700 10.5px/18px "DM Sans",sans-serif;text-align:center}',
    '.nt-bell .nt-n:empty{display:none}',
    '.nt-ov{position:fixed;inset:0;z-index:420;background:rgba(0,0,0,.55);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:14px 10px 40px}',
    '.nt{width:100%;max-width:560px;background:var(--dark);border:1px solid var(--border2);border-radius:18px;padding:16px 14px 18px;color:var(--text);font:14px/1.5 "DM Sans",sans-serif}',
    '.nt-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}',
    '.nt-top h2{margin:0;font:400 28px/1 "Bebas Neue",sans-serif;letter-spacing:2px}',
    '.nt-x{width:40px;height:40px;border-radius:20px;border:1px solid var(--border2);background:var(--card);color:var(--text);cursor:pointer}',
    '.nt-tabs{display:flex;gap:6px;margin-bottom:12px;align-items:center}',
    '.nt-tabs .sp{flex:1}',
    '.nt-link{background:none;border:0;color:var(--accent);font:600 12.5px "DM Sans",sans-serif;cursor:pointer;padding:6px 0}',
    '.nt-g{font:700 11px "DM Sans",sans-serif;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);margin:14px 2px 6px}',
    '.nt-it{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:11px 12px;margin-bottom:6px;color:var(--text);font:inherit;cursor:pointer}',
    '.nt-it.unread{border-color:color-mix(in srgb,var(--accent) 45%,var(--border));background:color-mix(in srgb,var(--accent) 6%,var(--card))}',
    '.nt-ic{flex:none;width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}',
    '.nt-ic.k-missing{background:color-mix(in srgb,var(--red) 12%,transparent);color:var(--red)}',
    '.nt-ic.k-like{background:color-mix(in srgb,var(--red) 12%,transparent);color:var(--red)}',
    '.nt-ic svg{width:18px;height:18px}',
    '.nt-tx{flex:1;min-width:0}',
    '.nt-tx b{display:block;font-weight:700;font-size:13.5px}',
    '.nt-tx p{margin:2px 0 0;color:var(--text2,var(--text));opacity:.85;font-size:13px;overflow-wrap:anywhere}',
    '.nt-tx small{display:block;color:var(--muted);font-size:11px;margin-top:4px}',
    '.nt-dot{flex:none;width:8px;height:8px;border-radius:4px;background:var(--accent);margin-top:6px}',
    '.nt-empty{color:var(--muted);text-align:center;padding:30px 10px}',
    '.nt-push{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px 14px;margin-bottom:14px;display:flex;align-items:center;gap:12px}',
    '.nt-push .nt-tx b{font-size:14px}',
    '.nt-push button{flex:none;min-height:40px;padding:0 14px;border-radius:10px;border:0;background:var(--accent);color:var(--on-accent,#000);font:700 13px "DM Sans",sans-serif;cursor:pointer}',
    '.nt-sw{display:flex;align-items:center;gap:12px;padding:10px 4px;border-bottom:1px solid var(--border);cursor:pointer}',
    '.nt-sw:last-child{border-bottom:0}',
    '.nt-sw span{flex:1;font-size:14px}',
    '.nt-sw input{appearance:none;-webkit-appearance:none;width:44px;height:26px;border-radius:13px;background:var(--card2);border:1px solid var(--border2);position:relative;cursor:pointer;flex:none;transition:background .15s}',
    '.nt-sw input::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:10px;background:var(--muted);transition:transform .15s,background .15s}',
    '.nt-sw input:checked{background:var(--accent);border-color:var(--accent)}',
    '.nt-sw input:checked::after{transform:translateX(18px);background:var(--on-accent,#000)}',
    '.nt-sw input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '.nt-lock{cursor:default}.nt-lock em{flex:none;font-style:normal;font:700 11px "DM Sans",sans-serif;color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent);padding:4px 9px;border-radius:8px}',
    '.nt-box{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:4px 12px;margin-bottom:10px}',
    '#push-notif-menu-item{display:none!important}'
  ].join('\n');
  function css() { if (!document.getElementById('nt-css')) { var s = document.createElement('style'); s.id = 'nt-css'; s.textContent = CSS; document.head.appendChild(s); } }

  /* ---------- données ---------- */
  async function loadItems() {
    if (!uid() || typeof sb === 'undefined') return;
    var r = await sb.from('notifications').select('id,kind,title,body,url,created_at,read_at').eq('user_id', uid()).order('created_at', { ascending: false }).limit(60);
    S.items = r.data || [];
    S.unread = S.items.filter(function (n) { return !n.read_at; }).length;
    paintBadges();
  }
  async function loadPrefs() {
    var r = await sb.from('notification_prefs').select('prefs').eq('user_id', uid()).maybeSingle();
    S.prefs = (r.data && r.data.prefs) || {};
  }
  async function savePrefs() {
    await sb.from('notification_prefs').upsert({ user_id: uid(), prefs: S.prefs, updated_at: new Date().toISOString() });
  }
  async function markRead(ids) {
    if (!ids.length) return;
    var t = new Date().toISOString();
    S.items.forEach(function (n) { if (ids.indexOf(n.id) !== -1) n.read_at = t; });
    S.unread = S.items.filter(function (n) { return !n.read_at; }).length;
    paintBadges();
    await sb.from('notifications').update({ read_at: t }).in('id', ids);
  }

  /* ---------- cloches ---------- */
  function paintBadges() {
    document.querySelectorAll('.nt-bell .nt-n').forEach(function (e) { var v = S.unread ? (S.unread > 9 ? '9+' : String(S.unread)) : ''; if (e.textContent !== v) e.textContent = v; });
    document.querySelectorAll('.nt-bell').forEach(function (b) { b.setAttribute('aria-label', 'Notifications' + (S.unread ? ' (' + S.unread + ' non lues)' : '')); });
    var mi = document.getElementById('nt-menu-n'); if (mi) mi.textContent = S.unread ? S.unread + ' non lue' + (S.unread > 1 ? 's' : '') : '';
  }
  function bellBtn(id) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'nt-bell'; b.id = id; b.innerHTML = BELL + '<span class="nt-n"></span>';
    b.onclick = function () { window.openNotifications(); };
    return b;
  }
  function ensureBells() {
    if (!uid()) return;
    css();
    var av = document.getElementById('avatar-btn');
    if (av && !document.getElementById('nt-bell-prog')) av.insertAdjacentElement('beforebegin', bellBtn('nt-bell-prog'));
    var prm = document.getElementById('anv-param');
    if (prm && !document.getElementById('nt-bell-admin')) prm.insertAdjacentElement('beforebegin', bellBtn('nt-bell-admin'));
    // Profil › Réglages et compte : ligne « Notifications »
    var theme = document.getElementById('theme-label');
    var menu = theme && theme.closest('.menu-item');
    if (menu && !document.getElementById('nt-menu')) {
      var it = document.createElement('div');
      it.className = 'menu-item'; it.id = 'nt-menu'; it.style.cursor = 'pointer'; it.setAttribute('role', 'button'); it.tabIndex = 0;
      it.innerHTML = '<span class="menu-item-label">🔔 Notifications</span><span style="display:flex;align-items:center;gap:8px"><small id="nt-menu-n" style="color:var(--accent);font-weight:700"></small>›</span>';
      it.onclick = function () { window.openNotifications(); };
      it.onkeydown = function (e) { if (e.key === 'Enter') window.openNotifications(); };
      menu.insertAdjacentElement('beforebegin', it);
    }
    paintBadges();
  }

  /* ---------- panneau ---------- */
  window.openNotifications = async function (tab) {
    css(); S.tab = tab || 'list'; S.open = true;
    var ov = document.getElementById('nt-ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'nt-ov'; ov.className = 'nt-ov';
      ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
      document.body.appendChild(ov);
    }
    render();
    await Promise.all([loadItems(), S.prefs ? null : loadPrefs()]);
    render();
  };
  function close() { S.open = false; var ov = document.getElementById('nt-ov'); if (ov) ov.remove(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open) close(); });

  function pushState() {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
    return Notification.permission; // granted | denied | default
  }
  function render() {
    var ov = document.getElementById('nt-ov'); if (!ov) return;
    var h = '<div class="nt" role="dialog" aria-modal="true" aria-labelledby="nt-t"><div class="nt-top"><h2 id="nt-t">Notifications</h2><button type="button" class="nt-x" aria-label="Fermer">✕</button></div>' +
      '<div class="nt-tabs">' + [['list', 'Activité'], ['prefs', 'Réglages']].map(function (t) {
        return '<button type="button" class="perso-chip' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '<span class="sp"></span>' + (S.tab === 'list' && S.unread ? '<button type="button" class="nt-link" id="nt-all">Tout marquer comme lu</button>' : '') + '</div>';
    if (S.tab === 'list') {
      if (!S.items) h += '<div class="spinner"></div>';
      else if (!S.items.length) h += '<div class="nt-empty">Aucune notification pour l’instant.<br>Likes, commentaires, messages du coach et changements de planning arriveront ici.</div>';
      else {
        var last = '';
        S.items.forEach(function (n) {
          var g = bucket(n.created_at); if (g !== last) { h += '<div class="nt-g">' + g + '</div>'; last = g; }
          var k = KINDS[n.kind] || ['', 'bell'];
          h += '<button type="button" class="nt-it' + (n.read_at ? '' : ' unread') + '" data-id="' + n.id + '"><span class="nt-ic k-' + esc(n.kind) + '">' + ic(k[1]) + '</span>' +
            '<span class="nt-tx"><b>' + esc(n.title) + '</b>' + (n.body ? '<p>' + esc(n.body) + '</p>' : '') + '<small>' + ago(n.created_at) + '</small></span>' + (n.read_at ? '' : '<span class="nt-dot" aria-label="Non lue"></span>') + '</button>';
        });
      }
    } else {
      var ps = pushState();
      h += '<div class="nt-push"><span class="nt-ic">' + BELL + '</span><span class="nt-tx"><b>Notifications sur ce téléphone</b><p>' +
        (ps === 'granted' ? 'Activées sur cet appareil.' : ps === 'denied' ? 'Bloquées dans les réglages du téléphone ou du navigateur : autorise-les pour cette app.' : ps === 'unsupported' ? 'Ce navigateur ne gère pas les notifications. Installe l’app sur l’écran d’accueil.' : 'Pas encore activées sur cet appareil.') + '</p></span>' +
        (ps === 'default' ? '<button type="button" id="nt-enable">Activer</button>' : '') + '</div>';
      var P = S.prefs || {};
      var grp = function (role, title) {
        var keys = Object.keys(KINDS).filter(function (k) { return KINDS[k][2] === role; });
        return '<div class="nt-g">' + title + '</div><div class="nt-box">' + keys.map(function (k) {
          if (LOCKED[k]) return '<div class="nt-sw nt-lock"><span>' + KINDS[k][0] + '</span><em>Toujours activé</em></div>';
          return '<label class="nt-sw"><span>' + KINDS[k][0] + '</span><input type="checkbox" data-pref="' + k + '"' + (P[k] === false ? '' : ' checked') + '></label>';
        }).join('') + '</div>';
      };
      h += grp('athlete', 'Mon activité');
      if (isAdm()) h += grp('coach', 'Coach');
      h += '<p style="color:var(--muted);font-size:12px;margin:8px 2px 0">Les rappels de charge, les rendez-vous de suivi, les messages du coach et les modifications de planning sont toujours envoyés. Un type désactivé ne t’envoie plus de notification sur le téléphone ; il reste visible dans Activité.</p>';
    }
    ov.innerHTML = h + '</div>';
    ov.querySelector('.nt-x').onclick = close;
    ov.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { S.tab = b.dataset.tab; render(); }; });
    var all = ov.querySelector('#nt-all');
    if (all) all.onclick = function () { markRead(S.items.filter(function (n) { return !n.read_at; }).map(function (n) { return n.id; })); render(); };
    ov.querySelectorAll('.nt-it').forEach(function (b) {
      b.onclick = function () {
        var n = S.items.find(function (x) { return x.id === b.dataset.id; }); if (!n) return;
        if (!n.read_at) markRead([n.id]);
        close();
        if (n.url && n.url !== '/' && !(typeof _udtOpenDeepLink === 'function' && _udtOpenDeepLink(n.url))) {
          try { var u = new URL(n.url, location.origin); if (u.origin === location.origin) location.href = u.href; } catch (e) {}
        } else if (n.url === '/' && typeof goPage === 'function') goPage('prog');
      };
    });
    ov.querySelectorAll('[data-pref]').forEach(function (i) {
      i.onchange = function () { S.prefs = S.prefs || {}; if (i.checked) delete S.prefs[i.dataset.pref]; else S.prefs[i.dataset.pref] = false; savePrefs(); };
    });
    var en = ov.querySelector('#nt-enable');
    if (en) en.onclick = async function () {
      try {
        var perm = await Notification.requestPermission();
        if (perm === 'granted' && typeof _initPushNotifications === 'function') await _initPushNotifications();
      } catch (e) {}
      render();
    };
  }

  /* ---------- démarrage ---------- */
  function tick() { ensureBells(); }
  function init() {
    tick(); setInterval(tick, 1500);
    var poll = function () { if (uid() && document.visibilityState !== 'hidden') loadItems(); };
    setTimeout(poll, 2500); setInterval(poll, 60000);
    document.addEventListener('visibilitychange', poll);
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('notifs')) {
        q.delete('notifs'); var s = q.toString();
        history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        var tries = 0; (function w() { if (uid()) window.openNotifications(); else if (++tries < 40) setTimeout(w, 500); })();
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
