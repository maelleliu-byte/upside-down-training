/* =========================================================================
   NAVIGATION DE L'ESPACE PERSO — rangée de périodes à toucher
   Remplace « ‹ SEM. 52 — DÉC › + icônes » par une rangée de pastilles
   (semaines, jours ou mois selon la vue) : la période affichée est surlignée,
   un appui saute directement à une période, ‹ › font défiler d'un cran.
   Dupliquer / aller à une date / vider passent dans le menu « ⋯ Semaine ».
   ========================================================================= */
(function () {
  if (window.__persoNavChips) return;
  window.__persoNavChips = true;
  var MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOU = ['JANV.', 'FÉVR.', 'MARS', 'AVR.', 'MAI', 'JUIN', 'JUIL.', 'AOÛT', 'SEPT.', 'OCT.', 'NOV.', 'DÉC.'];
  var JR = ['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'];
  function view() { try { return persoView || 'week'; } catch (e) { return 'week'; } }
  function off() { try { return persoOffset || 0; } catch (e) { return 0; } }
  function isoWeek(d) { var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); var n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); var y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); }
  function chip(o) {
    var v = view(), now = new Date();
    if (v === 'month') { var m = new Date(now.getFullYear(), now.getMonth() + o, 1); return { t: MOU[m.getMonth()], s: String(m.getFullYear()) }; }
    if (v === 'day') { var d = new Date(now); d.setDate(now.getDate() + o); return { t: JR[d.getDay()] + ' ' + d.getDate(), s: MO[d.getMonth()] }; }
    var w = getWeekDates(o)[0]; return { t: 'S' + isoWeek(w), s: w.getDate() + ' ' + MO[w.getMonth()] };
  }
  var CSS = [
    '.pnv{display:flex;align-items:center;gap:6px;width:100%;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:8px 10px;box-sizing:border-box;margin-top:8px}',
    '.pnv-ar{flex:none;width:44px;height:44px;border-radius:12px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font:700 20px "DM Sans",sans-serif;cursor:pointer}',
    '.pnv-row{flex:1;min-width:0;display:flex;gap:6px;justify-content:center;overflow:hidden}',
    '.pnv-c{flex:0 1 74px;min-width:52px;height:46px;border-radius:12px;border:1px solid var(--border2);background:var(--card2);color:var(--text);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer;padding:0 4px;position:relative}',
    '.pnv-c b{font:400 17px/1 "Bebas Neue",sans-serif;letter-spacing:1px}',
    '.pnv-c small{font:500 10px "DM Sans",sans-serif;opacity:.8;white-space:nowrap}',
    '.pnv-c.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '.pnv-c.now::after{content:"";position:absolute;top:5px;right:6px;width:6px;height:6px;border-radius:3px;background:var(--accent)}',
    '.pnv-c.on.now::after{background:var(--on-accent,#000)}',
    '.pnv-m{position:relative;flex:none}',
    '.pnv-mb{height:44px;padding:0 12px;border-radius:12px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font:700 12px "DM Sans",sans-serif;cursor:pointer;display:flex;align-items:center;gap:6px}',
    '.pnv-menu{position:absolute;right:0;top:50px;z-index:60;min-width:230px;background:var(--dark);border:1px solid var(--border2);border-radius:14px;padding:6px;box-shadow:0 14px 40px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:2px}',
    '.pnv-menu button{min-height:44px;padding:0 12px;border:0;border-radius:10px;background:transparent;color:var(--text);font:600 14px "DM Sans",sans-serif;text-align:left;cursor:pointer}',
    '.pnv-menu button:hover{background:var(--card)}',
    '.pnv-menu .red{color:var(--red)}',
    '.perso-toolbar .perso-week-nav{display:none!important}',
    '@media(max-width:640px){.pnv{gap:4px;padding:6px}.pnv-ar{width:36px}.pnv-c{min-width:0;flex:1 1 0;padding:0 2px}.pnv-c b{font-size:16px}.pnv-c small{font-size:9.5px;letter-spacing:-.1px}.pnv-mb{padding:0 10px}.pnv-mb span{display:none}}'
  ].join('\n');
  function css() { if (!document.getElementById('pnv-css')) { var s = document.createElement('style'); s.id = 'pnv-css'; s.textContent = CSS; document.head.appendChild(s); } }
  var DOTS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

  function render() {
    var tb = document.querySelector('#perso-fiche-view .perso-toolbar') || document.querySelector('.perso-toolbar');
    if (!tb || typeof getWeekDates !== 'function') return;
    css();
    var box = document.getElementById('pnv');
    if (!box) { box = document.createElement('div'); box.id = 'pnv'; box.className = 'pnv'; tb.insertAdjacentElement('afterend', box); }
    var o = off(), v = view(), n = window.innerWidth < 640 ? 2 : 3, h = '';
    var unit = v === 'month' ? 'Mois' : v === 'day' ? 'Jour' : 'Semaine';
    for (var k = o - (n - 1); k <= o + n; k++) {
      var c = chip(k);
      h += '<button type="button" class="pnv-c' + (k === o ? ' on' : '') + (k === 0 ? ' now' : '') + '" data-o="' + k + '" aria-pressed="' + (k === o) + '" aria-label="' + unit + ' ' + c.t + ' ' + c.s + (k === 0 ? ' (en cours)' : '') + '"><b>' + c.t + '</b><small>' + c.s + '</small></button>';
    }
    var menuOpen = box.dataset.menu === '1';
    box.innerHTML = '<button type="button" class="pnv-ar" data-d="-1" aria-label="' + unit + ' précédente">‹</button>' +
      '<div class="pnv-row" role="group" aria-label="Choisir la période">' + h + '</div>' +
      '<button type="button" class="pnv-ar" data-d="1" aria-label="' + unit + ' suivante">›</button>' +
      '<div class="pnv-m"><button type="button" class="pnv-mb" aria-haspopup="menu" aria-expanded="' + menuOpen + '">' + DOTS + '<span>' + unit + '</span></button>' +
      (menuOpen ? '<div class="pnv-menu" role="menu">' +
        (o !== 0 ? '<button type="button" role="menuitem" data-a="now">Revenir à aujourd’hui</button>' : '') +
        '<button type="button" role="menuitem" data-a="date">Aller à une date…</button>' +
        (v === 'week' ? '<button type="button" role="menuitem" data-a="dup">Dupliquer la semaine</button><button type="button" role="menuitem" class="red" data-a="del">Supprimer les séances de la semaine</button>' : '') +
        '</div>' : '') + '</div>';
    box.querySelectorAll('[data-o]').forEach(function (b) { b.onclick = function () { persoOffset = +b.dataset.o; renderPersoCalendar(); }; });
    box.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { persoNav(+b.dataset.d); }; });
    box.querySelector('.pnv-mb').onclick = function (e) { e.stopPropagation(); box.dataset.menu = menuOpen ? '' : '1'; render(); };
    box.querySelectorAll('[data-a]').forEach(function (b) {
      b.onclick = function () {
        box.dataset.menu = ''; var a = b.dataset.a;
        if (a === 'now') { persoOffset = 0; renderPersoCalendar(); }
        else if (a === 'date' && typeof openPersoDatePicker === 'function') openPersoDatePicker();
        else if (a === 'dup' && typeof openDupPersoWeekModal === 'function') openDupPersoWeekModal();
        else if (a === 'del' && typeof deletePersoWeek === 'function') deletePersoWeek();
        render();
      };
    });
  }
  document.addEventListener('click', function (e) { var b = document.getElementById('pnv'); if (b && b.dataset.menu === '1' && !e.target.closest('.pnv-m')) { b.dataset.menu = ''; render(); } });
  document.addEventListener('keydown', function (e) { var b = document.getElementById('pnv'); if (e.key === 'Escape' && b && b.dataset.menu === '1') { b.dataset.menu = ''; render(); } });

  function hook() {
    if (typeof window.renderPersoCalendar !== 'function' || window.renderPersoCalendar.__pnv) return false;
    var orig = window.renderPersoCalendar;
    var wrapped = async function () { var r = await orig.apply(this, arguments); try { render(); } catch (e) { console.error('[perso-nav]', e); } return r; };
    wrapped.__pnv = true;
    window.renderPersoCalendar = wrapped;
    return true;
  }
  if (!hook()) { var t = setInterval(function () { if (hook()) clearInterval(t); }, 300); }
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (document.getElementById('pnv')) render(); }, 200); });
})();
