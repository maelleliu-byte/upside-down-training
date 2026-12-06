/* ============================================================
   DISPONIBILITÉS DES ATHLÈTES EN SUIVI INDIVIDUEL
   - Athlète (Profil) : carte « Mes disponibilités » : semaine type, calendrier jour par jour, absences.
   - Coach (Admin › Suivi individuel › Espaces perso › athlète) : bouton « Dispos » → vue en lecture.
   - Le coach référent reçoit une notification push quand l'athlète modifie ses dispos.
   Tables : athlete_dispo_template / athlete_dispo_days / athlete_absences.
   ============================================================ */
(function () {
  if (window.__dispos) return;
  window.__dispos = true;

  var SLOTS = [['matin', 'Matin'], ['midi', 'Midi'], ['soir', 'Soir']];
  var JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  var JOURS_L = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOTIFS = [['vacances', 'Vacances'], ['deplacement', 'Déplacement'], ['blessure', 'Blessure'], ['competition', 'Compétition'], ['autre', 'Autre']];
  // Code couleur : dispo = couleur du thème · partiel = orange · pas dispo = gris · absent = rouge · repos (semaine type) = fond sombre
  var COL = { dispo: 'var(--accent)', partiel: 'var(--orange)', indispo: '#8a8a8a', absent: 'var(--red)', repos: 'var(--card2)' };
  var LBL = { dispo: 'Dispo', partiel: 'Partiel', indispo: 'Pas dispo', absent: 'Absent', repos: 'Repos' };

  function cu() { return typeof currentUser !== 'undefined' ? currentUser : null; }
  function cp() { return typeof currentProfile !== 'undefined' ? currentProfile : null; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toastMsg(m) { if (typeof toast === 'function') toast(m); }

  /* ---------- dates ---------- */
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function monday(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function dow(d) { return ((d.getDay() + 6) % 7) + 1; }            // 1 = lundi … 7 = dimanche
  function hh(t) { var p = String(t).split(':'); return (+p[0]) + 'h' + (p[1] && p[1] !== '00' ? p[1] : ''); }
  function hRange(x) { return hh(x[0]) + '–' + hh(x[1]); }
  function slotOf(t) { var m = +t.split(':')[0] * 60 + +t.split(':')[1]; return m < 690 ? 'matin' : m < 870 ? 'midi' : 'soir'; }
  function fmtD(s) { var d = parse(s); return d.getDate() + ' ' + MOIS[d.getMonth()]; }

  /* ---------- données ---------- */
  async function loadAll(athleteId) {
    var from = iso(addDays(monday(new Date()), -7)), to = iso(addDays(monday(new Date()), 7 * 26));
    var r = await Promise.all([
      sb.from('athlete_dispo_template').select('*').eq('athlete_id', athleteId).maybeSingle(),
      sb.from('athlete_dispo_days').select('*').eq('athlete_id', athleteId).gte('day', from).lte('day', to),
      sb.from('athlete_absences').select('*').eq('athlete_id', athleteId).gte('end_date', from).order('start_date')
    ]);
    var days = {};
    (r[1].data || []).forEach(function (d) { days[d.day] = d; });
    return { tpl: (r[0].data && r[0].data.days) || {}, note: (r[0].data && r[0].data.note) || '', days: days, abs: r[2].data || [] };
  }
  // État d'un jour : absence > réglage du jour > semaine type
  function resolve(D, ds) {
    var a = D.abs.find(function (x) { return x.start_date <= ds && x.end_date >= ds; });
    if (a) return { st: 'absent', abs: a, slots: [], note: a.note || '' };
    var o = D.days[ds];
    if (o) return { st: o.status, slots: o.slots || [], hours: o.hours || [], note: o.note || '', own: true };
    var t = D.tpl[String(dow(parse(ds)))] || [];
    return { st: t.length ? 'dispo' : 'repos', slots: t, note: '', tpl: true };
  }

  /* ---------- styles (composants de l'app) ---------- */
  var CSS = [
    '.dsp-card{margin:0 20px 16px;padding:14px;background:var(--card);border:1px solid var(--border);border-radius:12px}',
    '.dsp-h{display:flex;align-items:center;justify-content:space-between;width:100%;padding:0;border:none;background:none;color:var(--text);cursor:pointer;text-align:left;min-height:32px}',
    '.dsp-h b{font-family:"Bebas Neue",sans-serif;font-size:18px;letter-spacing:2px;font-weight:400}',
    '.dsp-h span{font-size:14px;color:var(--muted);transition:transform .2s}',
    '.dsp-card.open .dsp-h span{transform:rotate(180deg)}',
    '.dsp-card:not(.open) .dsp-body{display:none}',
    '.dsp-sub{font-size:12px;color:var(--muted);margin:2px 0 12px;line-height:1.5}',
    '.dsp-tabs{display:flex;gap:6px;margin-bottom:12px;overflow-x:auto;scrollbar-width:none}',
    '.dsp-row{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border)}',
    '.dsp-row:last-child{border-bottom:none}',
    '.dsp-day{width:42px;font-family:"Bebas Neue",sans-serif;font-size:16px;letter-spacing:1px}',
    '.dsp-slot{min-height:36px;padding:0 12px;border-radius:18px;border:1px solid var(--border2);background:var(--card2);color:var(--muted);font:600 12px "DM Sans",sans-serif;cursor:pointer}',
    '.dsp-slot.on{background:var(--accent);border-color:var(--accent);color:#000}',
    '.dsp-rest{font-size:11px;color:var(--muted);margin-left:auto}',
    '.dsp-ta,.dsp-in,.dsp-sel{width:100%;box-sizing:border-box;min-height:42px;border-radius:10px;border:1px solid var(--border2);background:var(--card2);color:var(--text);padding:8px 12px;font:14px "DM Sans",sans-serif}',
    '.dsp-ta{min-height:60px;resize:vertical;margin-top:10px}',
    '.dsp-lbl{display:block;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:1px;margin:10px 0 4px}',
    '.dsp-btn{margin-top:12px}',
    '.dsp-nav{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}',
    '.dsp-nav span{font-family:"Bebas Neue",sans-serif;font-size:15px;letter-spacing:1.5px;color:var(--muted)}',
    '.dsp-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}',
    '.dsp-gh{text-align:center;font-size:10px;color:var(--muted);letter-spacing:1px;text-transform:uppercase;padding-bottom:2px}',
    '.dsp-c{position:relative;min-height:44px;border-radius:9px;border:2px solid transparent;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 13px "DM Sans",sans-serif;color:#000;padding:0}',
    '.dsp-c small{font-size:8.5px;font-weight:600;opacity:.8;line-height:1}',
    '.dsp-c.repos{color:var(--muted)}',
    '.dsp-c.tpl{opacity:.55}',
    '.dsp-c.past{opacity:.3}',
    '.dsp-c.today{box-shadow:0 0 0 2px var(--text) inset}',
    '.dsp-c.sel{border-color:var(--text)}',
    '.dsp-leg{display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:var(--muted);margin:10px 0 0}',
    '.dsp-leg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px;vertical-align:-1px}',
    '.dsp-ed{margin-top:12px;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--card2)}',
    '.dsp-ed-t{font-family:"Bebas Neue",sans-serif;font-size:16px;letter-spacing:1.5px;margin-bottom:8px}',
    '.dsp-st{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}',
    '.dsp-stb{min-height:38px;padding:0 12px;border-radius:18px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:600 12px "DM Sans",sans-serif;cursor:pointer}',
    '.dsp-stb.on{color:#000;border-color:transparent}',
    '.dsp-abs{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px;background:var(--card2)}',
    '.dsp-abs b{display:block;font-size:14px}',
    '.dsp-abs em{font-style:normal;font-size:12px;color:var(--muted)}',
    '.dsp-tag{flex-shrink:0;font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;padding:4px 8px;border-radius:10px;background:var(--red);color:#000}',
    '.dsp-x{margin-left:auto;flex-shrink:0;width:36px;height:36px;border-radius:9px;border:1px solid var(--border2);background:var(--card);color:var(--text);cursor:pointer}',
    '.dsp-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
    '.dsp-2 label,.dsp-2 input{min-width:0;display:block}',
    '.dsp-hrs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}',
    '.dsp-hr{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 6px 0 12px;border-radius:17px;background:var(--accent);color:#000;font:700 13px "DM Sans",sans-serif}',
    '.dsp-hr button{width:24px;height:24px;border-radius:12px;border:none;background:rgba(0,0,0,.18);color:#000;cursor:pointer;font-size:11px}',
    '.dsp-hadd{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:6px;align-items:center}',
    '.dsp-hadd input{min-width:0;text-align:center}',
    '.dsp-hadd span{color:var(--muted)}',
    '.dsp-hadd .btn-primary{grid-column:1/-1;min-height:42px;margin:0;width:100%}',
    '.dsp-empty{font-size:13px;color:var(--muted);padding:6px 0}',
    /* vue coach */
    '.dsp-ov{position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.6);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:20px 12px}',
    '.dsp-sheet{width:100%;max-width:720px;background:var(--dark);border:1px solid var(--border);border-radius:16px;padding:18px}',
    '.dsp-sheet-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px}',
    '.dsp-sheet-h b{font-family:"Bebas Neue",sans-serif;font-size:22px;letter-spacing:2px;font-weight:400;display:block}',
    '.dsp-sheet-h span{font-size:12px;color:var(--muted)}',
    '.dsp-sec{font-family:"Bebas Neue",sans-serif;font-size:15px;letter-spacing:1.7px;color:var(--text2);margin:16px 0 8px}',
    '.dsp-tplr{display:flex;gap:8px;align-items:center;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border)}',
    '.dsp-tplr:last-child{border-bottom:none}',
    '.dsp-tplr b{width:80px;font-weight:600}'
  ].join('\n');
  function css() { if (!document.getElementById('dsp-css')) { var s = document.createElement('style'); s.id = 'dsp-css'; s.textContent = CSS; document.head.appendChild(s); } }

  function grid(D, start, weeks, selDs, readOnly) {
    var today = iso(new Date()), h = '<div class="dsp-grid">' + JOURS.map(function (j) { return '<div class="dsp-gh">' + j + '</div>'; }).join('');
    for (var i = 0; i < weeks * 7; i++) {
      var d = addDays(start, i), ds = iso(d), r = resolve(D, ds);
      var cls = 'dsp-c ' + r.st + (r.tpl ? ' tpl' : '') + (ds < today ? ' past' : '') + (ds === today ? ' today' : '') + (ds === selDs ? ' sel' : '');
      var sm = r.st === 'absent' ? 'abs.' : (r.hours && r.hours.length && r.st !== 'indispo') ? hh(r.hours[0][0]) + (r.hours.length > 1 ? '+' : '') : (r.slots && r.slots.length && r.st !== 'indispo' ? r.slots.map(function (s) { return s[0].toUpperCase(); }).join('·') : '');
      h += '<button type="button" class="' + cls + '" data-ds="' + ds + '" style="background:' + COL[r.st] + '" aria-label="' + JOURS_L[dow(d) - 1] + ' ' + fmtD(ds) + ' : ' + LBL[r.st] + '">' + d.getDate() + (sm ? '<small>' + sm + '</small>' : '') + '</button>';
    }
    h += '</div><div class="dsp-leg">' + ['dispo', 'partiel', 'indispo', 'absent', 'repos'].map(function (k) {
      return '<span><i style="background:' + COL[k] + ';' + (k === 'repos' ? 'border:1px solid var(--border2)' : '') + '"></i>' + LBL[k] + '</span>';
    }).join('') + '<span>M · Mi · S = matin, midi, soir · 18h = horaire précis</span>' + (readOnly ? '' : '<span>Pâle = semaine type</span>') + '</div>';
    return h;
  }

  /* ============================================================
     CÔTÉ ATHLÈTE : carte dans le Profil
     ============================================================ */
  var A = { D: null, tab: 'tpl', start: null, sel: null, loading: false, tplDraft: null, absForm: false };
  var pending = [], pendTimer = null;

  function eligible() { var p = cp(); return !!(p && p.coach_id && cu()); }
  function notifyQueue(line) {
    pending.push(line);
    clearTimeout(pendTimer);
    pendTimer = setTimeout(flushNotify, 20000);
  }
  async function flushNotify(beacon) {
    clearTimeout(pendTimer); pendTimer = null;
    if (!pending.length) return;
    var lines = pending.slice(); pending = [];
    try {
      var s = await sb.auth.getSession(), tok = s && s.data && s.data.session && s.data.session.access_token;
      if (!tok) return;
      fetch('/.netlify/functions/notify-dispos', {
        method: 'POST', keepalive: !!beacon,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
        body: JSON.stringify({ lines: lines.slice(-5) })
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flushNotify(true); });

  function host() { return document.getElementById('pf-top') || document.getElementById('page-profil'); }
  function inject() {
    var h = host(), cur = document.getElementById('dsp-card');
    if (!eligible() || !h) { if (cur) cur.remove(); return; }
    if (cur && h.contains(cur)) return;
    if (cur) cur.remove();
    css();
    var c = document.createElement('div');
    c.id = 'dsp-card'; c.className = 'dsp-card';
    try { if (localStorage.getItem('udt_dispos_open') === '1') c.classList.add('open'); } catch (e) {}
    h.appendChild(c);
    renderA();
    if (c.classList.contains('open')) loadA();
  }
  async function loadA() {
    if (A.loading) return;
    A.loading = true; renderA();
    try { A.D = await loadAll(cu().id); A.tplDraft = JSON.parse(JSON.stringify(A.D.tpl)); } catch (e) { console.error('[dispos]', e); }
    A.loading = false; renderA();
  }

  function renderA() {
    var c = document.getElementById('dsp-card'); if (!c) return;
    var open = c.classList.contains('open');
    var h = '<button type="button" class="dsp-h" id="dsp-toggle" aria-expanded="' + open + '"><b>MES DISPONIBILITÉS</b><span aria-hidden="true">▾</span></button>';
    h += '<div class="dsp-body"><div class="dsp-sub">Indique quand tu peux t’entraîner pour que ton coach programme au mieux. Il est prévenu quand tu modifies.</div>';
    if (A.loading || !A.D) { h += '<div class="spinner"></div></div>'; c.innerHTML = h; bindA(c); return; }
    h += '<div class="dsp-tabs perso-chips">' + [['tpl', 'Semaine type'], ['cal', 'Calendrier'], ['abs', 'Absences']].map(function (t) {
      return '<span class="perso-chip' + (A.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '" role="button" tabindex="0">' + t[1] + (t[0] === 'abs' && A.D.abs.length ? ' <span class="n">' + A.D.abs.length + '</span>' : '') + '</span>';
    }).join('') + '</div>';

    if (A.tab === 'tpl') {
      h += JOURS_L.map(function (j, k) {
        var sl = A.tplDraft[String(k + 1)] || [];
        return '<div class="dsp-row"><span class="dsp-day">' + JOURS[k] + '</span>' + SLOTS.map(function (s) {
          return '<button type="button" class="dsp-slot' + (sl.indexOf(s[0]) !== -1 ? ' on' : '') + '" data-d="' + (k + 1) + '" data-s="' + s[0] + '" aria-pressed="' + (sl.indexOf(s[0]) !== -1) + '">' + s[1] + '</button>';
        }).join('') + (sl.length ? '' : '<span class="dsp-rest">Repos</span>') + '</div>';
      }).join('');
      h += '<textarea class="dsp-ta" id="dsp-note" placeholder="Remarque pour ton coach (ex : pas avant 18 h le mardi, 45 min max le midi…)">' + esc(A.D.note) + '</textarea>';
      h += '<button type="button" class="btn-primary dsp-btn" id="dsp-save-tpl">Enregistrer ma semaine type</button>';
    }

    if (A.tab === 'cal') {
      if (!A.start) A.start = monday(new Date());
      var end = addDays(A.start, 27);
      h += '<div class="dsp-nav"><button type="button" class="arrow-btn" id="dsp-prev" aria-label="Semaines précédentes">‹</button><span>' + fmtD(iso(A.start)) + ' → ' + fmtD(iso(end)) + '</span><button type="button" class="arrow-btn" id="dsp-next" aria-label="Semaines suivantes">›</button></div>';
      h += grid(A.D, A.start, 4, A.sel, false);
      if (A.sel) {
        var r = resolve(A.D, A.sel), d = parse(A.sel);
        h += '<div class="dsp-ed"><div class="dsp-ed-t">' + JOURS_L[dow(d) - 1] + ' ' + fmtD(A.sel) + '</div>';
        if (r.st === 'absent') {
          h += '<div class="dsp-empty">Tu es noté absent ce jour-là (' + esc(motif(r.abs.reason)) + '). Modifie-le dans l’onglet Absences.</div>';
        } else {
          var cur = r.tpl ? 'tpl' : r.st;
          h += '<div class="dsp-st">' + [['dispo', 'Dispo'], ['partiel', 'Partiel'], ['indispo', 'Pas dispo'], ['tpl', 'Comme d’habitude']].map(function (o) {
            var on = cur === o[0];
            return '<button type="button" class="dsp-stb' + (on ? ' on' : '') + '" data-st="' + o[0] + '" style="' + (on ? 'background:' + (o[0] === 'tpl' ? 'var(--accent)' : COL[o[0]]) : '') + '">' + o[1] + '</button>';
          }).join('') + '</div>';
          if (!r.tpl && r.st !== 'indispo') {
            h += '<div style="display:flex;gap:6px;flex-wrap:wrap">' + SLOTS.map(function (s) {
              return '<button type="button" class="dsp-slot' + (r.slots.indexOf(s[0]) !== -1 ? ' on' : '') + '" data-ds-slot="' + s[0] + '">' + s[1] + '</button>';
            }).join('') + '</div>';
          }
          if (r.st !== 'indispo') {
            var hs = r.hours || [];
            h += '<span class="dsp-lbl">Horaires précis (facultatif)</span>' +
              (hs.length ? '<div class="dsp-hrs">' + hs.map(function (x, k) { return '<span class="dsp-hr">' + hRange(x) + '<button type="button" data-hdel="' + k + '" aria-label="Retirer ' + hRange(x) + '">✕</button></span>'; }).join('') + '</div>' : '') +
              '<div class="dsp-hadd"><input type="time" class="dsp-in" id="dsp-h-from" step="900" value="18:00" aria-label="De"><span>→</span><input type="time" class="dsp-in" id="dsp-h-to" step="900" value="19:30" aria-label="À"><button type="button" class="btn-primary" id="dsp-h-add">+ Ajouter cet horaire</button></div>';
          }
          if (!r.tpl) h += '<input class="dsp-in" style="margin-top:8px" id="dsp-day-note" placeholder="Note (ex : dispo seulement 30 min)" value="' + esc(r.note) + '">';
          else h += '<div class="dsp-empty">Semaine type : ' + (r.slots.length ? r.slots.join(', ') : 'repos') + '.</div>';
        }
        h += '</div>';
      } else {
        h += '<div class="dsp-sub" style="margin-top:10px">Touche un jour pour le changer.</div>';
      }
    }

    if (A.tab === 'abs') {
      var today = iso(new Date());
      var list = A.D.abs.filter(function (a) { return a.end_date >= today; });
      h += list.length ? list.map(function (a) {
        return '<div class="dsp-abs"><span class="dsp-tag">' + esc(motif(a.reason)) + '</span><div><b>' + (a.start_date === a.end_date ? 'Le ' + fmtD(a.start_date) : 'Du ' + fmtD(a.start_date) + ' au ' + fmtD(a.end_date)) + '</b>' + (a.note ? '<em>' + esc(a.note) + '</em>' : '') + '</div>' +
          '<button type="button" class="dsp-x" data-del-abs="' + a.id + '" aria-label="Supprimer cette absence">✕</button></div>';
      }).join('') : '<div class="dsp-empty">Aucune absence à venir.</div>';
      if (A.absForm) {
        var t0 = iso(new Date());
        h += '<div class="dsp-ed"><div class="dsp-ed-t">Nouvelle absence</div><div class="dsp-2">' +
          '<label><span class="dsp-lbl">Du</span><input type="date" class="dsp-in" id="dsp-a-from" value="' + t0 + '" min="' + t0 + '"></label>' +
          '<label><span class="dsp-lbl">Au</span><input type="date" class="dsp-in" id="dsp-a-to" value="' + t0 + '" min="' + t0 + '"></label></div>' +
          '<label><span class="dsp-lbl">Motif</span><select class="dsp-sel" id="dsp-a-why">' + MOTIFS.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('') + '</select></label>' +
          '<label><span class="dsp-lbl">Note (facultatif)</span><input class="dsp-in" id="dsp-a-note" placeholder="Ex : salle d’hôtel dispo, pas de barre"></label>' +
          '<button type="button" class="btn-primary dsp-btn" id="dsp-a-add">Ajouter l’absence</button></div>';
      } else {
        h += '<button type="button" class="btn-primary dsp-btn" id="dsp-a-open">+ Ajouter une absence</button>';
      }
    }
    h += '</div>';
    c.innerHTML = h;
    bindA(c);
  }
  function motif(k) { var m = MOTIFS.find(function (x) { return x[0] === k; }); return m ? m[1] : 'Autre'; }

  function bindA(c) {
    var q = function (s) { return c.querySelector(s); }, qa = function (s) { return c.querySelectorAll(s); };
    q('#dsp-toggle').onclick = function () {
      c.classList.toggle('open');
      try { localStorage.setItem('udt_dispos_open', c.classList.contains('open') ? '1' : '0'); } catch (e) {}
      if (c.classList.contains('open') && !A.D) loadA(); else renderA();
    };
    qa('[data-tab]').forEach(function (b) { b.onclick = function () { A.tab = b.dataset.tab; A.sel = null; A.absForm = false; renderA(); }; });
    // semaine type
    qa('.dsp-slot[data-d]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.d, s = b.dataset.s, cur = (A.tplDraft[k] || []).slice(), i = cur.indexOf(s);
        if (i === -1) cur.push(s); else cur.splice(i, 1);
        A.tplDraft[k] = SLOTS.map(function (x) { return x[0]; }).filter(function (x) { return cur.indexOf(x) !== -1; });
        var n = q('#dsp-note'); if (n) A.D.note = n.value;
        renderA();
      };
    });
    var st = q('#dsp-save-tpl');
    if (st) st.onclick = async function () {
      var note = (q('#dsp-note').value || '').trim();
      var r = await sb.from('athlete_dispo_template').upsert({ athlete_id: cu().id, days: A.tplDraft, note: note || null, updated_at: new Date().toISOString() });
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      A.D.tpl = JSON.parse(JSON.stringify(A.tplDraft)); A.D.note = note;
      toastMsg('Semaine type enregistrée'); notifyQueue('a mis à jour sa semaine type');
      renderA();
    };
    // calendrier
    var pv = q('#dsp-prev'), nx = q('#dsp-next');
    if (pv) pv.onclick = function () { A.start = addDays(A.start, -28); A.sel = null; renderA(); };
    if (nx) nx.onclick = function () { A.start = addDays(A.start, 28); A.sel = null; renderA(); };
    qa('.dsp-c[data-ds]').forEach(function (b) { b.onclick = function () { A.sel = A.sel === b.dataset.ds ? null : b.dataset.ds; renderA(); }; });
    qa('[data-st]').forEach(function (b) {
      b.onclick = async function () {
        var ds = A.sel, v = b.dataset.st;
        if (v === 'tpl') {
          await sb.from('athlete_dispo_days').delete().eq('athlete_id', cu().id).eq('day', ds);
          delete A.D.days[ds];
        } else {
          var prev = A.D.days[ds], tplS = A.D.tpl[String(dow(parse(ds)))] || [];
          var row = { athlete_id: cu().id, day: ds, status: v, slots: v === 'indispo' ? [] : (prev && prev.slots && prev.slots.length ? prev.slots : tplS), hours: v === 'indispo' ? [] : ((prev && prev.hours) || []), note: prev ? prev.note : null, updated_at: new Date().toISOString() };
          var r = await sb.from('athlete_dispo_days').upsert(row);
          if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
          A.D.days[ds] = row;
        }
        notifyQueue(fmtD(ds) + ' : ' + (v === 'tpl' ? 'comme d’habitude' : LBL[v].toLowerCase()));
        renderA();
      };
    });
    qa('[data-ds-slot]').forEach(function (b) {
      b.onclick = async function () {
        var ds = A.sel, o = A.D.days[ds]; if (!o) return;
        var cur = (o.slots || []).slice(), s = b.dataset.dsSlot, i = cur.indexOf(s);
        if (i === -1) cur.push(s); else cur.splice(i, 1);
        o.slots = SLOTS.map(function (x) { return x[0]; }).filter(function (x) { return cur.indexOf(x) !== -1; });
        await sb.from('athlete_dispo_days').update({ slots: o.slots, updated_at: new Date().toISOString() }).eq('athlete_id', cu().id).eq('day', ds);
        notifyQueue(fmtD(ds) + ' : ' + (o.slots.join(', ') || 'aucun créneau'));
        renderA();
      };
    });
    async function saveHours(ds, hours, msg) {
      var o = A.D.days[ds];
      if (!o) {
        var tplS = A.D.tpl[String(dow(parse(ds)))] || [];
        o = { athlete_id: cu().id, day: ds, status: 'dispo', slots: tplS.slice(), note: null };
      }
      o.hours = hours;
      var sl = (o.slots || []).slice();
      hours.forEach(function (x) { var k = slotOf(x[0]); if (sl.indexOf(k) === -1) sl.push(k); });
      o.slots = SLOTS.map(function (x) { return x[0]; }).filter(function (x) { return sl.indexOf(x) !== -1; });
      o.updated_at = new Date().toISOString();
      var r = await sb.from('athlete_dispo_days').upsert(o);
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      A.D.days[ds] = o;
      notifyQueue(fmtD(ds) + ' : ' + msg);
      renderA();
    }
    var ha = q('#dsp-h-add');
    if (ha) ha.onclick = function () {
      var f = q('#dsp-h-from').value, t = q('#dsp-h-to').value;
      if (!f || !t) { toastMsg('Choisis un horaire'); return; }
      if (t <= f) { toastMsg('L’heure de fin doit être après le début'); return; }
      var ds = A.sel, cur = ((A.D.days[ds] && A.D.days[ds].hours) || []).slice();
      cur.push([f, t]); cur.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
      saveHours(ds, cur, 'dispo ' + hRange([f, t]));
    };
    qa('[data-hdel]').forEach(function (b) {
      b.onclick = function () {
        var ds = A.sel, cur = ((A.D.days[ds] && A.D.days[ds].hours) || []).slice(), x = cur.splice(+b.dataset.hdel, 1)[0];
        saveHours(ds, cur, 'horaire ' + hRange(x) + ' retiré');
      };
    });
    var dn = q('#dsp-day-note');
    if (dn) dn.onchange = async function () {
      var ds = A.sel, o = A.D.days[ds]; if (!o) return;
      o.note = dn.value.trim() || null;
      await sb.from('athlete_dispo_days').update({ note: o.note }).eq('athlete_id', cu().id).eq('day', ds);
      if (o.note) notifyQueue(fmtD(ds) + ' : « ' + o.note.slice(0, 60) + ' »');
      toastMsg('Note enregistrée');
    };
    // absences
    var ao = q('#dsp-a-open'); if (ao) ao.onclick = function () { A.absForm = true; renderA(); };
    var aa = q('#dsp-a-add');
    if (aa) aa.onclick = async function () {
      var f = q('#dsp-a-from').value, t = q('#dsp-a-to').value, w = q('#dsp-a-why').value, n = (q('#dsp-a-note').value || '').trim();
      if (!f || !t) { toastMsg('Choisis les dates'); return; }
      if (t < f) { var x = f; f = t; t = x; }
      var r = await sb.from('athlete_absences').insert({ athlete_id: cu().id, start_date: f, end_date: t, reason: w, note: n || null }).select().single();
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      A.D.abs.push(r.data); A.D.abs.sort(function (a, b) { return a.start_date < b.start_date ? -1 : 1; });
      A.absForm = false; toastMsg('Absence ajoutée');
      notifyQueue('absence ' + (f === t ? 'le ' + fmtD(f) : 'du ' + fmtD(f) + ' au ' + fmtD(t)) + ' (' + motif(w).toLowerCase() + ')');
      flushNotify();
      renderA();
    };
    qa('[data-del-abs]').forEach(function (b) {
      b.onclick = async function () {
        var a = A.D.abs.find(function (x) { return x.id === b.dataset.delAbs; }); if (!a) return;
        if (!confirm('Supprimer cette absence ?')) return;
        await sb.from('athlete_absences').delete().eq('id', a.id);
        A.D.abs = A.D.abs.filter(function (x) { return x.id !== a.id; });
        notifyQueue('a supprimé son absence ' + (a.start_date === a.end_date ? 'du ' + fmtD(a.start_date) : 'du ' + fmtD(a.start_date) + ' au ' + fmtD(a.end_date)));
        renderA();
      };
    });
  }

  /* ============================================================
     CÔTÉ COACH : bouton « Dispos » dans l'espace perso de l'athlète
     ============================================================ */
  var C = { D: null, ath: null, start: null, sel: null };
  window.openDisposAthlete = async function (athleteId, name) {
    var ath = athleteId ? { id: athleteId, full_name: name } : (window.currentPersoAthlete || (typeof currentPersoAthlete !== 'undefined' ? currentPersoAthlete : null));
    if (!ath || !ath.id) return;
    css();
    C.ath = ath; C.start = monday(new Date()); C.sel = null; C.D = null;
    var ov = document.getElementById('dsp-ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'dsp-ov'; ov.className = 'dsp-ov';
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Disponibilités de l’athlète');
      ov.addEventListener('click', function (e) { if (e.target === ov) closeC(); });
      document.body.appendChild(ov);
    }
    renderC();
    try {
      C.D = await loadAll(ath.id);
      if (!ath.full_name) { var p = await sb.from('profiles').select('full_name').eq('id', ath.id).maybeSingle(); C.ath.full_name = p.data && p.data.full_name; }
    } catch (e) { console.error('[dispos]', e); }
    renderC();
  };
  function closeC() { var ov = document.getElementById('dsp-ov'); if (ov) ov.remove(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.getElementById('dsp-ov')) closeC(); });

  function renderC() {
    var ov = document.getElementById('dsp-ov'); if (!ov) return;
    var h = '<div class="dsp-sheet"><div class="dsp-sheet-h"><div><b>Disponibilités</b><span>' + esc(C.ath.full_name || 'Athlète') + '</span></div>' +
      '<button type="button" class="dsp-x" id="dsp-close" aria-label="Fermer">✕</button></div>';
    if (!C.D) { ov.innerHTML = h + '<div class="spinner"></div></div>'; ov.querySelector('#dsp-close').onclick = closeC; return; }
    var D = C.D, today = iso(new Date());
    var hasAny = Object.keys(D.tpl).some(function (k) { return (D.tpl[k] || []).length; }) || Object.keys(D.days).length || D.abs.length;
    if (!hasAny) h += '<div class="dsp-empty">L’athlète n’a encore rien renseigné. Il peut le faire depuis son Profil › Mes disponibilités.</div>';

    var abs = D.abs.filter(function (a) { return a.end_date >= today; });
    h += '<div class="dsp-sec">Absences à venir</div>' + (abs.length ? abs.map(function (a) {
      return '<div class="dsp-abs"><span class="dsp-tag">' + esc(motif(a.reason)) + '</span><div><b>' + (a.start_date === a.end_date ? 'Le ' + fmtD(a.start_date) : 'Du ' + fmtD(a.start_date) + ' au ' + fmtD(a.end_date)) + '</b>' + (a.note ? '<em>' + esc(a.note) + '</em>' : '') + '</div></div>';
    }).join('') : '<div class="dsp-empty">Aucune.</div>');

    var end = addDays(C.start, 41);
    h += '<div class="dsp-sec">Calendrier</div><div class="dsp-nav"><button type="button" class="arrow-btn" id="dsp-cprev" aria-label="Semaines précédentes">‹</button><span>' + fmtD(iso(C.start)) + ' → ' + fmtD(iso(end)) + '</span><button type="button" class="arrow-btn" id="dsp-cnext" aria-label="Semaines suivantes">›</button></div>';
    h += grid(D, C.start, 6, C.sel, true);
    if (C.sel) {
      var r = resolve(D, C.sel), d = parse(C.sel);
      h += '<div class="dsp-ed"><div class="dsp-ed-t">' + JOURS_L[dow(d) - 1] + ' ' + fmtD(C.sel) + ' · ' + LBL[r.st] + '</div>' +
        (r.st === 'absent' ? '<div class="dsp-empty">' + esc(motif(r.abs.reason)) + (r.abs.note ? ' : ' + esc(r.abs.note) : '') + '</div>' :
          '<div class="dsp-empty">' + (r.hours && r.hours.length ? '<div class="dsp-hrs" style="margin:2px 0 6px">' + r.hours.map(function (x) { return '<span class="dsp-hr" style="padding-right:12px">' + hRange(x) + '</span>'; }).join('') + '</div>' : '') + (r.slots.length ? 'Créneaux : ' + r.slots.join(', ') : 'Aucun créneau') + (r.tpl ? ' (semaine type)' : '') + (r.note ? '<br>Note : ' + esc(r.note) : '') + '</div>') + '</div>';
    }

    h += '<div class="dsp-sec">Semaine type</div>' + JOURS_L.map(function (j, k) {
      var sl = D.tpl[String(k + 1)] || [];
      return '<div class="dsp-tplr"><b>' + j + '</b><span style="color:' + (sl.length ? 'var(--text)' : 'var(--muted)') + '">' + (sl.length ? sl.map(function (s) { return s[0].toUpperCase() + s.slice(1); }).join(' · ') : 'Repos') + '</span></div>';
    }).join('');
    if (D.note) h += '<div class="dsp-ed" style="margin-top:10px"><div class="dsp-ed-t">Remarque</div><div style="font-size:13px;line-height:1.5">' + esc(D.note) + '</div></div>';
    h += '</div>';
    ov.innerHTML = h;
    ov.querySelector('#dsp-close').onclick = closeC;
    ov.querySelector('#dsp-cprev').onclick = function () { C.start = addDays(C.start, -42); C.sel = null; renderC(); };
    ov.querySelector('#dsp-cnext').onclick = function () { C.start = addDays(C.start, 42); C.sel = null; renderC(); };
    ov.querySelectorAll('.dsp-c[data-ds]').forEach(function (b) { b.onclick = function () { C.sel = C.sel === b.dataset.ds ? null : b.dataset.ds; renderC(); }; });
  }

  // Ouverture depuis la notification (/?dispos=<athleteId>)
  window.openDisposFromLink = function (athleteId) {
    var tries = 0;
    (function wait() {
      var p = cp();
      if (p && p.role === 'admin') { window.openDisposAthlete(athleteId); return; }
      if (++tries < 40) setTimeout(wait, 500);
    })();
  };

  function init() {
    setInterval(inject, 1500);
    inject();
    try {
      var q = new URLSearchParams(location.search), id = q.get('dispos');
      if (id) {
        q.delete('dispos'); var s = q.toString();
        history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        window.openDisposFromLink(id);
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
