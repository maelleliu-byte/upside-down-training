/* =========================================================================
   RÉCAP DU JOUR — Admin › Suivi individuel › Récap du jour
   Une ligne par athlète suivi (coach référent) : état de forme du matin,
   séances du jour, charge (RPE × min) et scores renseignés ou manquants.
   Données : fonction SQL coach_day_recap(coach, jour).
   Ouvert aussi par les notifications du matin (9 h) et du soir (21 h) :
   /?admin=recap&d=AAAA-MM-JJ
   ========================================================================= */
(function () {
  if (window.openRecapDay) return;
  var BTN_ID = 'anv-recap-btn', PANEL_ID = 'admin-anv-recap';
  var S = { day: null, data: null, loading: false, filter: 'all', coach: null };

  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function isAdm() { return typeof currentProfile !== 'undefined' && currentProfile && currentProfile.role === 'admin'; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function initials(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join(''); }
  function panel() { return document.getElementById(PANEL_ID); }
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function fmtDay(s) { var d = parse(s); return JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()]; }

  /* ---------- règles (mêmes que la notification du soir) ---------- */
  var NO_LOAD = { warmup: 1, separator: 1 };
  function isInfo(s) { return /^\s*infos?(rmations?)?\b/i.test(s.title || ''); }
  function needsLoad(s) { return !NO_LOAD[s.type] && !isInfo(s); }
  function needsScore(s) { return !!s.score_type && !NO_LOAD[s.type] && s.type !== 'mobility' && !isInfo(s); }
  function formeOf(a) {
    var w = a.wellness, m = w && w.metrics || {}, sc = (w && w.scale) || 5, low = [], txt = [];
    var lab = { energie: 'Énergie', sommeil: 'Sommeil', moral: 'Moral', courbatures: 'Courbatures', hydratation: 'Hydratation', fatigue: 'Fatigue', stress: 'Stress' };
    Object.keys(m).forEach(function (k) {
      var v = +m[k]; if (!v) return;
      var bad = (k === 'courbatures' || k === 'fatigue' || k === 'stress') ? v >= sc - 1 : v <= Math.ceil(sc * 0.4);
      txt.push({ k: lab[k] || k, v: v, sc: sc, bad: bad });
      if (bad) low.push((lab[k] || k) + ' ' + v + '/' + sc);
    });
    if (a.wake === 'Fatigue' || a.wake === 'PLS') low.unshift(a.wake === 'PLS' ? 'Réveil : PLS' : 'Réveil : fatigué');
    return { filled: !!(w || a.wake), wake: a.wake, items: txt, alert: low };
  }
  function status(a) {
    var ses = (a.sessions || []);
    var missLoad = ses.filter(function (s) { return needsLoad(s) && !s.has_load; });
    var missScore = ses.filter(function (s) { return needsScore(s) && !s.has_score; });
    return { ses: ses, missLoad: missLoad, missScore: missScore, rest: a.absent || a.off, planned: ses.some(needsLoad) };
  }

  /* ---------- styles (composants de l'app) ---------- */
  var X = '#' + PANEL_ID;
  var CSS = [
    X + ' .rc{padding:0 20px 40px;max-width:1100px}',
    X + ' .rc-h{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:6px 0 12px}',
    X + ' .rc-h h2{margin:0;font:400 28px/1 "Bebas Neue",sans-serif;letter-spacing:2px}',
    X + ' .rc-h small{display:block;color:var(--muted);font-size:13px;margin-top:4px}',
    X + ' .rc-nav{display:flex;gap:6px;align-items:center}',
    X + ' .rc-nav button{min-width:40px;min-height:40px;border-radius:12px;border:1px solid var(--border);background:var(--card);color:var(--text);font:600 14px "DM Sans",sans-serif;cursor:pointer;padding:0 12px}',
    X + ' .rc-kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}',
    X + ' .rc-kpi div{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px 12px}',
    X + ' .rc-kpi b{display:block;font:400 30px/1 "Bebas Neue",sans-serif;letter-spacing:1px}',
    X + ' .rc-kpi span{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:1px}',
    X + ' .rc-kpi .ok b{color:var(--accent)}' + X + ' .rc-kpi .wa b{color:var(--orange)}' + X + ' .rc-kpi .ko b{color:var(--red)}',
    X + ' .rc-f{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}',
    X + ' .rc-row{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:12px 14px;margin-bottom:8px}',
    X + ' .rc-row.alert{border-color:color-mix(in srgb,var(--orange) 55%,var(--border))}',
    X + ' .rc-top{display:flex;align-items:center;gap:12px}',
    X + ' .rc-av{flex:none;width:40px;height:40px;border-radius:20px;background:var(--card2);display:flex;align-items:center;justify-content:center;font:700 13px "DM Sans",sans-serif;overflow:hidden}',
    X + ' .rc-av img{width:100%;height:100%;object-fit:cover}',
    X + ' .rc-nm{flex:1;min-width:0}',
    X + ' .rc-nm b{display:block;font:400 19px/1.1 "Bebas Neue",sans-serif;letter-spacing:1.2px}',
    X + ' .rc-nm span{font-size:12px;color:var(--muted)}',
    X + ' .rc-ua{text-align:right;font:400 22px/1 "Bebas Neue",sans-serif;color:var(--accent)}',
    X + ' .rc-ua small{display:block;font:600 10px "DM Sans",sans-serif;color:var(--muted);letter-spacing:1px}',
    X + ' .rc-go{background:none;border:0;color:inherit;text-align:left;padding:0;cursor:pointer;display:flex;align-items:center;gap:12px;flex:1;min-width:0;font:inherit}',
    X + ' .rc-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}',
    X + ' .rc-c{display:inline-flex;align-items:center;gap:4px;min-height:24px;padding:0 9px;border-radius:12px;border:1px solid var(--border);font:600 11px "DM Sans",sans-serif;color:var(--muted)}',
    X + ' .rc-c.ok{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 45%,transparent)}',
    X + ' .rc-c.wa{color:var(--orange);border-color:color-mix(in srgb,var(--orange) 45%,transparent)}',
    X + ' .rc-c.ko{color:var(--red);border-color:color-mix(in srgb,var(--red) 45%,transparent)}',
    X + ' .rc-ses{margin-top:10px;display:grid;gap:5px}',
    X + ' .rc-s{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:7px 10px;border-radius:10px;background:var(--card2);font-size:13px}',
    X + ' .rc-s .t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    X + ' .rc-s .sc{display:block;font-size:11px;color:var(--muted);font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    X + ' .rc-quiet{margin-top:14px}',
    X + ' .rc-quiet summary{cursor:pointer;color:var(--muted);font-size:13px;padding:8px 0}',
    X + ' .rc-quiet .rc-row{padding:9px 12px}',
    X + ' .rc-empty{color:var(--muted);font-size:14px;padding:20px 0}',
    '@media (min-width:900px),(orientation:landscape) and (min-width:640px) and (max-height:600px){' + X + ' .rc-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' + X + ' .rc-list .rc-row{margin:0}}',
    '@media (max-width:520px){' + X + ' .rc-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('\n');
  function css() { if (!document.getElementById('rc-css')) { var s = document.createElement('style'); s.id = 'rc-css'; s.textContent = CSS; document.head.appendChild(s); } }

  async function load() {
    S.loading = true; render();
    try {
      var r = await sb.rpc('coach_day_recap', { p_coach: S.coach || uid(), p_day: S.day });
      S.data = r.error ? [] : (r.data || []);
      if (r.error) console.error('[recap]', r.error);
    } catch (e) { console.error('[recap]', e); S.data = []; }
    S.loading = false; render();
  }

  function chip(cls, txt) { return '<span class="rc-c ' + (cls || '') + '">' + txt + '</span>'; }
  function row(a) {
    var f = formeOf(a), st = status(a), alert = f.alert.length > 0;
    var sub = a.absent ? 'Absent' : a.off ? 'Jour off' : st.planned ? st.ses.filter(needsLoad).length + ' bloc' + (st.ses.filter(needsLoad).length > 1 ? 's' : '') + ' au programme' : 'Pas de séance';
    var chips = [];
    if (f.filled) {
      if (f.wake) chips.push(chip(f.wake === 'Fatigue' || f.wake === 'PLS' ? 'wa' : 'ok', 'Réveil : ' + esc({ Forme: 'en forme', RAS: 'RAS', Fatigue: 'fatigué', PLS: 'PLS' }[f.wake] || f.wake)));
      f.items.forEach(function (i) { chips.push(chip(i.bad ? 'wa' : '', esc(i.k) + ' ' + i.v + '/' + i.sc)); });
    } else if (st.planned && !st.rest) chips.push(chip('', 'Forme non renseignée'));
    if (st.missLoad.length) chips.push(chip('ko', st.missLoad.length + ' charge' + (st.missLoad.length > 1 ? 's' : '') + ' manquante' + (st.missLoad.length > 1 ? 's' : '')));
    if (st.missScore.length) chips.push(chip('ko', st.missScore.length + ' score' + (st.missScore.length > 1 ? 's' : '') + ' manquant' + (st.missScore.length > 1 ? 's' : '')));
    if (st.planned && !st.missLoad.length && !st.missScore.length) chips.push(chip('ok', 'Tout est renseigné'));
    var ses = st.ses.filter(function (s) { return !isInfo(s); }).map(function (s) {
      var L = needsLoad(s) ? (s.has_load ? chip('ok', (s.load || 0) + ' UA') : chip('ko', 'Charge')) : chip('', 'Hors charge');
      var Sc = needsScore(s) ? (s.has_score ? chip('ok', 'Score') : chip('ko', 'Score')) : '';
      return '<div class="rc-s"><span class="t">' + esc(s.title || 'Séance') + (s.score ? '<span class="sc">' + esc(s.score) + '</span>' : '') + '</span>' + L + (Sc || '<span></span>') + '</div>';
    }).join('');
    return '<div class="rc-row' + (alert ? ' alert' : '') + '"><div class="rc-top"><button type="button" class="rc-go" data-ath="' + a.id + '" aria-label="Ouvrir l’espace perso de ' + esc(a.name) + '">' +
      '<span class="rc-av">' + (a.avatar ? '<img src="' + esc(a.avatar) + '" alt="">' : esc(initials(a.name))) + '</span>' +
      '<span class="rc-nm"><b>' + esc(a.name) + '</b><span>' + sub + '</span></span></button>' +
      '<div class="rc-ua">' + (a.ua || 0) + '<small>UA</small></div></div>' +
      (chips.length ? '<div class="rc-chips">' + chips.join('') + '</div>' : '') +
      (ses ? '<div class="rc-ses">' + ses + '</div>' : '') +
      (a.wellness && a.wellness.notes ? '<div class="rc-chips">' + chip('', '« ' + esc(a.wellness.notes) + ' »') + '</div>' : '') + '</div>';
  }

  function render() {
    var p = panel(); if (!p) return;
    css();
    var h = '<div class="rc"><div class="rc-h"><div><h2>Récap du jour</h2><small>' + esc(fmtDay(S.day)) + '</small></div>' +
      '<div class="rc-nav"><button type="button" data-d="-1" aria-label="Jour précédent">‹</button><button type="button" data-d="0">Aujourd’hui</button><button type="button" data-d="1" aria-label="Jour suivant">›</button></div></div>';
    if (S.loading || !S.data) { p.innerHTML = h + '<div class="spinner"></div></div>'; bind(); return; }
    var all = S.data, active = all.filter(function (a) { var st = status(a); return st.planned || formeOf(a).filled || a.ua > 0; });
    var quiet = all.filter(function (a) { return active.indexOf(a) === -1; });
    var expect = active.filter(function (a) { var st = status(a); return st.planned && !st.rest; });
    var filled = expect.filter(function (a) { return formeOf(a).filled; }).length;
    var watch = active.filter(function (a) { return formeOf(a).alert.length; });
    var miss = active.filter(function (a) { var st = status(a); return st.missLoad.length || st.missScore.length; });
    var tot = active.reduce(function (s, a) { return s + (a.ua || 0); }, 0);
    h += '<div class="rc-kpi"><div class="ok"><b>' + filled + '/' + expect.length + '</b><span>Forme renseignée</span></div><div class="' + (watch.length ? 'wa' : 'ok') + '"><b>' + watch.length + '</b><span>À surveiller</span></div>' +
      '<div class="' + (miss.length ? 'ko' : 'ok') + '"><b>' + miss.length + '</b><span>À compléter</span></div><div class="ok"><b>' + tot + '</b><span>UA au total</span></div></div>';
    h += '<div class="rc-f">' + [['all', 'Tous (' + active.length + ')'], ['watch', 'À surveiller (' + watch.length + ')'], ['miss', 'À compléter (' + miss.length + ')']].map(function (f) {
      return '<button type="button" class="perso-chip' + (S.filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '</div>';
    var list = S.filter === 'watch' ? watch : S.filter === 'miss' ? miss : active;
    h += list.length ? '<div class="rc-list">' + list.map(row).join('') + '</div>' : '<div class="rc-empty">Rien à signaler pour ce filtre.</div>';
    if (quiet.length && S.filter === 'all') h += '<details class="rc-quiet"><summary>Sans séance ni saisie ce jour-là (' + quiet.length + ')</summary>' + quiet.map(row).join('') + '</details>';
    p.innerHTML = h + '</div>';
    bind();
  }
  function bind() {
    var p = panel();
    p.querySelectorAll('[data-d]').forEach(function (b) {
      b.onclick = function () { var n = +b.dataset.d, d = n ? parse(S.day) : new Date(); if (n) d.setDate(d.getDate() + n); S.day = iso(d); load(); };
    });
    p.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { S.filter = b.dataset.f; render(); }; });
    p.querySelectorAll('[data-ath]').forEach(function (b) {
      b.onclick = function () {
        var pb = Array.prototype.find.call(document.querySelectorAll('.admin-tab-btn'), function (x) { return (x.getAttribute('onclick') || '').indexOf("adminTab('perso'") !== -1; });
        if (pb) pb.click();
        var id = b.dataset.ath, d = S.day;
        setTimeout(function () { if (typeof openPersoFiche === 'function') openPersoFiche(id, d); }, 450);
      };
    });
  }

  function open() { if (!S.day) S.day = iso(new Date()); load(); }

  function ensureTab() {
    var page = document.getElementById('page-admin'), bar = page && page.querySelector('.admin-tabs');
    if (!bar) return;
    var b = document.getElementById(BTN_ID);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.className = 'admin-tab-btn'; b.id = BTN_ID; b.textContent = 'Récap du jour';
      b.addEventListener('click', function () {
        document.querySelectorAll('.admin-tab-btn').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('#page-admin .admin-panel').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active'); panel().classList.add('active');
        open();
      });
      bar.appendChild(b);
    }
    var show = isAdm();
    if ((b.style.display === 'none') === show) b.style.display = show ? '' : 'none';
    if (!panel()) { var p = document.createElement('div'); p.className = 'admin-panel'; p.id = PANEL_ID; page.appendChild(p); }
  }

  // Ouverture depuis une notification : /?admin=recap&d=AAAA-MM-JJ
  window.openRecapDay = function (day) {
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) S.day = day;
    var tries = 0;
    (function wait() {
      if (isAdm() && document.getElementById(BTN_ID)) {
        if (typeof goPage === 'function') goPage('admin');
        setTimeout(function () { var b = document.getElementById(BTN_ID); if (b) b.click(); }, 300);
        return;
      }
      if (++tries < 40) setTimeout(wait, 500);
    })();
  };
  function init() {
    ensureTab(); setInterval(ensureTab, 1500);
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('admin') === 'recap') {
        var d = q.get('d'); q.delete('admin'); q.delete('d');
        var s = q.toString(); history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        window.openRecapDay(d);
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
