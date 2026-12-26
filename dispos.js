/* ============================================================
   DISPONIBILITÉS D'ENTRAÎNEMENT DES ATHLÈTES EN SUIVI INDIVIDUEL
   Une seule question : combien de temps l'athlète peut s'entraîner ce jour-là ?
   - Athlète (Profil) : carte « Mes disponibilités »
       1. Ma semaine type : durée par jour (Repos · 45 min · 1h · 1h30 · 2h · Autre) + moment + note
       2. Semaine par semaine : ajuster un jour précis (mêmes durées), retour à la semaine type
       3. Je serai absent : du … au … (crée les jours REPOS dans le programme, trigger SQL)
   - Coach (espace perso › 📅 Dispos) : tableau des semaines, durée par jour, total hebdo.
   - Le coach référent reçoit une notification push quand l'athlète modifie ses dispos.
   Tables : athlete_dispo_template (days = { "1": {min, slots, note}, … }) /
            athlete_dispo_days (minutes : 0 = repos) / athlete_absences.
   Compatibilité : ancien format de semaine type (tableau de créneaux) et anciens statuts lus tels quels.
   ============================================================ */
(function () {
  if (window.__dispos) return;
  window.__dispos = true;

  var SLOTS = [['matin', 'Matin'], ['midi', 'Midi'], ['soir', 'Soir']];
  var DUR = [[0, 'Repos'], [45, '45 min'], [60, '1h'], [90, '1h30'], [120, '2h']];
  var JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  var JOURS_L = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOTIFS = [['vacances', 'Vacances'], ['deplacement', 'Déplacement'], ['blessure', 'Blessure'], ['competition', 'Compétition'], ['autre', 'Autre']];
  var WEEKS = 6;

  function cu() { return typeof currentUser !== 'undefined' ? currentUser : null; }
  function cp() { return typeof currentProfile !== 'undefined' ? currentProfile : null; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toastMsg(m) { if (typeof toast === 'function') toast(m); else if (typeof showToast === 'function') showToast(m); }
  function motif(k) { var m = MOTIFS.find(function (x) { return x[0] === k; }); return m ? m[1] : 'Absence'; }

  /* ---------- dates ---------- */
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function monday(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function dow(d) { return ((d.getDay() + 6) % 7) + 1; }            // 1 = lundi … 7 = dimanche
  function fmtD(s) { var d = parse(s); return d.getDate() + ' ' + MOIS[d.getMonth()]; }
  function dur(m) { if (m == null) return ''; if (!m) return 'Repos'; var h = Math.floor(m / 60), r = m % 60; return h ? h + 'h' + (r ? String(r).padStart(2, '0') : '') : r + ' min'; }
  function parseDur(t) {
    t = String(t || '').trim().toLowerCase().replace(',', '.');
    if (!t) return null;
    var m = t.match(/^(\d+(?:\.\d+)?)\s*h\s*(\d{1,2})?$/);
    if (m) return Math.round(parseFloat(m[1]) * 60) + (m[2] ? +m[2] : 0);
    m = t.match(/^(\d+)\s*(min|mn|m)?$/); if (m) return +m[1];
    return null;
  }

  /* ---------- données ---------- */
  function tplDay(v) {                                   // ancien format : tableau de créneaux
    if (Array.isArray(v)) return { min: null, slots: v, note: '' };
    return { min: v && v.min != null ? +v.min : null, slots: (v && v.slots) || [], note: (v && v.note) || '' };
  }
  async function loadAll(athleteId) {
    var from = iso(addDays(monday(new Date()), -7)), to = iso(addDays(monday(new Date()), 7 * 26));
    var r = await Promise.all([
      sb.from('athlete_dispo_template').select('*').eq('athlete_id', athleteId).maybeSingle(),
      sb.from('athlete_dispo_days').select('*').eq('athlete_id', athleteId).gte('day', from).lte('day', to),
      sb.from('athlete_absences').select('*').eq('athlete_id', athleteId).gte('end_date', from).order('start_date'),
      sb.from('athlete_competitions').select('id,date,name,type,note').eq('athlete_id', athleteId).gte('date', from).lte('date', to)
    ]);
    var ev = {}; ((r[3] && r[3].data) || []).forEach(function (e) { (ev[e.date] = ev[e.date] || []).push(e); });
    var days = {}, raw = (r[0].data && r[0].data.days) || {}, tpl = {};
    (r[1].data || []).forEach(function (d) { days[d.day] = d; });
    for (var k = 1; k <= 7; k++) tpl[k] = tplDay(raw[String(k)]);
    return { tpl: tpl, hasTpl: !!r[0].data, note: (r[0].data && r[0].data.note) || '', days: days, abs: r[2].data || [], ev: ev };
  }
  // Minutes d'un réglage du jour (anciens statuts : pas dispo → repos ; dispo/partiel sans durée → inconnue)
  function dayMin(o) { if (o.minutes != null) return +o.minutes; return o.status === 'indispo' ? 0 : null; }
  // État d'un jour : absence > réglage du jour > semaine type
  function resolve(D, ds) {
    var a = D.abs.find(function (x) { return x.start_date <= ds && x.end_date >= ds; });
    if (a) return { kind: 'absent', abs: a, min: 0, slots: [], note: a.note || '' };
    var o = D.days[ds];
    if (o) { var m = dayMin(o); return { kind: m === 0 ? 'repos' : 'dispo', min: m, slots: m === 0 ? [] : (o.slots || []), note: o.note || '', own: true }; }
    var t = D.tpl[dow(parse(ds))];
    var known = t.min != null || t.slots.length;
    return { kind: !known ? 'vide' : t.min === 0 ? 'repos' : 'dispo', min: t.min, slots: t.slots, note: t.note, tpl: true };
  }
  function weekTotal(D, start) { var s = 0, unk = 0; for (var i = 0; i < 7; i++) { var r = resolve(D, iso(addDays(start, i))); if (r.kind === 'dispo') { if (r.min) s += r.min; else unk++; } } return { min: s, unk: unk }; }
  function tplTotal(T) { var s = 0; for (var k = 1; k <= 7; k++) s += T[k].min || 0; return s; }
  function shade(r) {                                     // intensité de la couleur du thème selon la durée
    if (r.kind === 'absent') return 'background:color-mix(in srgb,var(--red) 70%,transparent);color:#fff';
    if (r.kind === 'repos') return 'background:#8a8a8a33;color:var(--muted)';
    if (r.kind === 'vide') return 'background:transparent;color:var(--muted);border:1px dashed var(--border2,var(--border))';
    var p = r.min ? Math.min(100, 30 + Math.round(r.min / 120 * 70)) : 35;
    return 'background:color-mix(in srgb,var(--accent) ' + p + '%,transparent);color:' + (p >= 70 ? '#000' : 'var(--text)');
  }
  function label(r) { return r.kind === 'absent' ? 'Absent' : r.kind === 'vide' ? '–' : r.kind === 'repos' ? 'Repos' : (r.min ? dur(r.min) : 'Dispo'); }

  /* ---------- styles (composants de l'app) ---------- */
  var CSS = [
    '.dsp-card{margin:0 20px 16px;background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden}',
    '.dsp-card.dsp-flash{box-shadow:0 0 0 2px #2dd4bf;transition:box-shadow .3s}',
    '.dsp-head{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;padding:12px 14px;background:none;border:none;color:var(--text);font:700 13px "DM Sans",sans-serif;cursor:pointer;text-align:left}',
    '.dsp-head .t{flex:1}.dsp-head .n{font-weight:600;font-size:12px;color:var(--muted)}',
    '.dsp-head .ch{font-size:12px;color:var(--muted);transition:transform .2s}',
    '.dsp-card.open .dsp-head .ch{transform:rotate(180deg)}',
    '.dsp-body{display:none;padding:0 14px 14px}.dsp-card.open .dsp-body{display:block}',
    '.dsp-tabs{display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap}',
    '.dsp-tab{min-height:36px;padding:0 14px;border-radius:18px;border:1px solid var(--border);background:var(--card2);color:var(--muted);font:600 13px "DM Sans",sans-serif;cursor:pointer}',
    '.dsp-tab.on{background:var(--accent);border-color:var(--accent);color:#000}',
    '.dsp-help{font-size:12.5px;color:var(--muted);margin:0 0 12px;line-height:1.45}',
    '.dsp-row{padding:10px 0;border-top:1px solid var(--border)}',
    '.dsp-row:first-of-type{border-top:none}',
    '.dsp-rt{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px}',
    '.dsp-rt b{font:400 18px "Bebas Neue",sans-serif;letter-spacing:1.5px}',
    '.dsp-rt span{font-size:12px;color:var(--muted)}',
    '.dsp-chips{display:flex;flex-wrap:wrap;gap:4px}',
    '.dsp-chips .dsp-ch:not(.sm){flex:1 1 0;min-width:0;padding:0 2px;white-space:nowrap;font-size:12px}',
    '.dsp-ch{min-height:36px;padding:0 12px;border-radius:18px;border:1px solid var(--border);background:var(--card2);color:var(--text);font:600 13px "DM Sans",sans-serif;cursor:pointer}',
    '.dsp-ch.on{background:var(--accent);border-color:var(--accent);color:#000}',
    '.dsp-ch.rep.on{background:#8a8a8a;border-color:#8a8a8a;color:#000}',
    '.dsp-ch.sm{min-height:30px;padding:0 10px;font-size:12px;font-weight:500}',
    '.dsp-more{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}',
    '.dsp-in{min-height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--border);background:var(--bg,#111);color:var(--text);font:14px "DM Sans",sans-serif;box-sizing:border-box}',
    '.dsp-in.note{flex:1;min-width:150px}',
    '.dsp-in.oth{width:90px}',
    '.dsp-total{margin-top:12px;padding:10px 12px;border-radius:10px;background:var(--card2);font-size:13px;display:flex;justify-content:space-between;gap:10px}',
    '.dsp-total b{color:var(--accent)}',
    '.dsp-wk{margin-bottom:14px}',
    '.dsp-wh{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;color:var(--muted);margin-bottom:6px}',
    '.dsp-wh b{font:400 16px "Bebas Neue",sans-serif;letter-spacing:1.2px;color:var(--text)}',
    '.dsp-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}',
    '.dsp-d{position:relative;min-height:54px;padding:5px 2px;border-radius:9px;border:1px solid transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font:600 11px "DM Sans",sans-serif;cursor:pointer;box-sizing:border-box}',
    '.dsp-d .j{font-size:10px;opacity:.75;font-weight:500}',
    '.dsp-d .v{font-size:12px;font-weight:700;line-height:1.1;text-align:center}',
    '.dsp-d.own::after{content:"";position:absolute;top:4px;right:4px;width:6px;height:6px;border-radius:3px;background:currentColor}',
    '.dsp-d.note::before{content:"✎";position:absolute;bottom:2px;right:4px;font-size:9px;opacity:.8}',
    '.dsp-d.past{opacity:.4}',
    '.dsp-d.ev{border:1.5px solid var(--text)}',
    '.dsp-d .e{max-width:100%;padding:0 3px;box-sizing:border-box;font:12px/1.1 "Bebas Neue",sans-serif;letter-spacing:.8px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.dsp-d.today{outline:2px solid var(--text);outline-offset:1px}',
    '.dsp-d.sel{outline:2px solid var(--accent);outline-offset:1px}',
    '.dsp-edit{margin-top:10px;padding:12px;border-radius:12px;background:var(--card2);border:1px solid var(--border)}',
    '.dsp-edit h5{margin:0 0 8px;font:400 18px "Bebas Neue",sans-serif;letter-spacing:1.5px}',
    '.dsp-edit .src{font-size:12px;color:var(--muted);margin:-4px 0 8px}',
    '.dsp-link{background:none;border:none;color:var(--accent);font:600 13px "DM Sans",sans-serif;cursor:pointer;padding:6px 0;margin-top:6px}',
    '.dsp-leg{display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:var(--muted);margin-top:4px}',
    '.dsp-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}',
    '.dsp-abs{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:var(--card2);margin-bottom:6px;font-size:13px}',
    '.dsp-abs b{color:var(--red)}',
    '.dsp-abs button{width:32px;height:32px;border-radius:16px;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer}',
    '.dsp-form{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}',
    '.dsp-form .full{grid-column:1/-1}',
    '.dsp-form label{display:flex;flex-direction:column;gap:4px;font-size:11px;color:var(--muted)}',
    '.dsp-form .btn-primary{grid-column:1/-1;margin:4px 0 0}',
    '.dsp-empty{font-size:13px;color:var(--muted);padding:8px 0}',
    '.dsp-ov{position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.6);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:20px 12px}',
    '.dsp-sheet{width:100%;max-width:720px;background:var(--dark);border:1px solid var(--border);border-radius:16px;padding:18px}',
    '.dsp-sheet-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px}',
    '.dsp-sheet-h b{font-family:"Bebas Neue",sans-serif;font-size:22px;letter-spacing:2px;font-weight:400;display:block}',
    '.dsp-sheet-h span{font-size:12px;color:var(--muted)}',
    '.dsp-x{width:40px;height:40px;border-radius:20px;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer;flex:none}',
    '.dsp-tpl-ro{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:14px}',
    '.dsp-info{margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--card2);font-size:13px;line-height:1.5}'
  ].join('\n');
  function css() { if (!document.getElementById('dsp-css')) { var s = document.createElement('style'); s.id = 'dsp-css'; s.textContent = CSS; document.head.appendChild(s); } }

  /* Grille des semaines (athlète et coach) */
  function weeksHtml(D, start, n, selDs) {
    var today = iso(new Date()), h = '';
    for (var w = 0; w < n; w++) {
      var ws = addDays(start, w * 7), tot = weekTotal(D, ws), we = addDays(ws, 6);
      h += '<div class="dsp-wk"><div class="dsp-wh"><b>' + (w === 0 && ws <= new Date() ? 'Cette semaine' : 'Sem. du ' + fmtD(iso(ws))) + '</b><span>' +
        (tot.min ? dur(tot.min) + ' dispo' : '') + (tot.unk ? (tot.min ? ' + ' : '') + tot.unk + ' j. sans durée' : '') + (!tot.min && !tot.unk ? 'Pas de dispo' : '') + '</span></div><div class="dsp-days">';
      for (var i = 0; i < 7; i++) {
        var d = addDays(ws, i), ds = iso(d), r = resolve(D, ds);
        var evs = (D.ev && D.ev[ds]) || [];
        var cls = 'dsp-d' + (evs.length ? ' ev' : '') + (r.own ? ' own' : '') + (r.note ? ' note' : '') + (ds < today ? ' past' : '') + (ds === today ? ' today' : '') + (ds === selDs ? ' sel' : '');
        h += '<button type="button" class="' + cls + '" data-ds="' + ds + '" style="' + shade(r) + '" aria-label="' + JOURS_L[i] + ' ' + fmtD(ds) + ' : ' + label(r) + (r.note ? ', note : ' + esc(r.note) : '') + (evs.length ? ', événement : ' + esc(evs.map(function (e) { return e.name; }).join(', ')) : '') + '">' +
          '<span class="j">' + JOURS[i] + ' ' + d.getDate() + '</span><span class="v">' + label(r) + '</span>' +
          (evs.length ? '<span class="e" title="' + esc(evs.map(function (e) { return (e.type ? e.type + ' · ' : '') + e.name; }).join(' · ')) + '">' + esc(evs.map(function (e) { return e.name; }).join(' · ')) + '</span>' : '') + '</button>';
      }
      h += '</div></div>';
    }
    return h;
  }
  function legend(athlete) {
    return '<div class="dsp-leg"><span><i style="background:color-mix(in srgb,var(--accent) 45%,transparent)"></i>Dispo (plus foncé = plus long)</span>' +
      '<span><i style="background:#8a8a8a55"></i>Repos</span><span><i style="background:var(--red)"></i>Absent</span>' +
      '<span>● = modifié' + (athlete ? ' (sinon semaine type)' : '') + '</span><span>✎ = note</span></div>';
  }
  function durChips(min, attr) {
    var custom = min != null && !DUR.some(function (d) { return d[0] === min; });
    return '<div class="dsp-chips">' + DUR.map(function (d) {
      return '<button type="button" class="dsp-ch' + (d[0] === 0 ? ' rep' : '') + (min === d[0] ? ' on' : '') + '" ' + attr + '="' + d[0] + '">' + d[1] + '</button>';
    }).join('') + '<button type="button" class="dsp-ch' + (custom ? ' on' : '') + '" ' + attr + '="autre">' + (custom ? dur(min) : 'Autre') + '</button></div>';
  }
  function slotChips(slots, attr) {
    return SLOTS.map(function (s) { return '<button type="button" class="dsp-ch sm' + (slots.indexOf(s[0]) !== -1 ? ' on' : '') + '" ' + attr + '="' + s[0] + '">' + s[1] + '</button>'; }).join('');
  }
  function askDur(cur) {
    var t = prompt('Durée d’entraînement (ex : 1h15, 50 min, 2h30)', cur ? dur(cur).replace(' ', '') : '');
    if (t == null) return undefined;
    var m = parseDur(t);
    if (m == null || m > 600) { toastMsg('Durée non reconnue (ex : 1h15 ou 50 min)'); return undefined; }
    return m;
  }

  /* ============================================================
     CÔTÉ ATHLÈTE : carte dans le Profil
     ============================================================ */
  var A = { D: null, tab: 'tpl', sel: null, loading: false, absForm: false, open: {} };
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
    try { A.D = await loadAll(cu().id); } catch (e) { console.error('[dispos]', e); }
    A.loading = false; renderA();
  }

  function renderA() {
    var c = document.getElementById('dsp-card'); if (!c) return;
    var open = c.classList.contains('open'), D = A.D;
    var sum = D ? (tplTotal(D.tpl) ? dur(tplTotal(D.tpl)) + ' / sem.' : '') : '';
    var h = '<button type="button" class="dsp-head" aria-expanded="' + open + '"><span>📅</span><span class="t">Mes disponibilités</span><span class="n">' + sum + '</span><span class="ch">▾</span></button><div class="dsp-body">';
    if (open) {
      if (!D) h += '<div class="spinner"></div>';
      else {
        h += '<div class="dsp-tabs" role="tablist">' + [['tpl', 'Ma semaine type'], ['cal', 'Semaine par semaine'], ['abs', 'Je serai absent']].map(function (t) {
          return '<button type="button" role="tab" aria-selected="' + (A.tab === t[0]) + '" class="dsp-tab' + (A.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
        }).join('') + '</div>';
        if (A.tab === 'tpl') h += tplHtml(D);
        else if (A.tab === 'cal') h += calHtml(D);
        else h += absHtml(D);
      }
    }
    c.innerHTML = h + '</div>';
    bindA(c);
  }
  function tplHtml(D) {
    var h = '<p class="dsp-help">Combien de temps peux-tu t’entraîner chaque jour, en temps normal ? Ton coach construit ta semaine avec ça.</p>';
    for (var k = 1; k <= 7; k++) {
      var t = D.tpl[k], more = A.open[k] || t.slots.length || t.note;
      h += '<div class="dsp-row"><div class="dsp-rt"><b>' + JOURS_L[k - 1] + '</b><span>' + (t.min == null ? (t.slots.length ? 'durée à préciser' : 'à renseigner') : '') + '</span></div>' +
        durChips(t.min, 'data-tmin-' + k) +
        (t.min === 0 ? '' : more
          ? '<div class="dsp-more">' + slotChips(t.slots, 'data-tslot-' + k) + '<input class="dsp-in note" data-tnote="' + k + '" value="' + esc(t.note) + '" placeholder="Note (ex : après 18h)" aria-label="Note ' + JOURS_L[k - 1] + '"></div>'
          : '<button type="button" class="dsp-link" data-tmore="' + k + '">+ moment ou note</button>') + '</div>';
    }
    var tot = tplTotal(D.tpl);
    h += '<div class="dsp-total"><span>Total de ta semaine type</span><b>' + (tot ? dur(tot) : '—') + '</b></div>';
    return h;
  }
  function calHtml(D) {
    var h = '<p class="dsp-help">Touche un jour pour changer sa durée cette semaine-là. Les autres jours suivent ta semaine type.</p>';
    h += weeksHtml(D, monday(new Date()), WEEKS, A.sel);
    if (A.sel) {
      var r = resolve(D, A.sel), d = parse(A.sel);
      h += '<div class="dsp-edit"><h5>' + JOURS_L[dow(d) - 1] + ' ' + fmtD(A.sel) + '</h5>';
      if (r.kind === 'absent') h += '<div class="src">Tu es absent ce jour-là (' + esc(motif(r.abs.reason)) + '). Gère-le dans « Je serai absent ».</div>';
      else {
        h += '<div class="src">' + (r.own ? 'Modifié pour ce jour' : 'Semaine type : ' + label(r)) + '</div>' + durChips(r.own ? r.min : null, 'data-dmin') +
          (r.kind !== 'repos' || !r.own ? '<div class="dsp-more">' + slotChips(r.own ? r.slots : [], 'data-dslot') + '</div>' : '') +
          '<div class="dsp-more"><input class="dsp-in note" id="dsp-dnote" value="' + esc(r.own ? r.note : '') + '" placeholder="Note pour ton coach (facultatif)" aria-label="Note du jour"></div>' +
          (r.own ? '<button type="button" class="dsp-link" id="dsp-reset">↺ Revenir à la semaine type</button>' : '');
      }
      h += '</div>';
    }
    return h + legend(true);
  }
  function absHtml(D) {
    var today = iso(new Date()), list = D.abs.filter(function (a) { return a.end_date >= today; });
    var h = '<p class="dsp-help">Vacances, déplacement, blessure… Les jours d’absence passent en REPOS dans ton programme et ton coach est prévenu.</p>';
    h += list.length ? list.map(function (a) {
      return '<div class="dsp-abs"><span><b>' + esc(motif(a.reason)) + '</b> · ' + (a.start_date === a.end_date ? 'le ' + fmtD(a.start_date) : 'du ' + fmtD(a.start_date) + ' au ' + fmtD(a.end_date)) + (a.note ? '<br><small style="color:var(--muted)">' + esc(a.note) + '</small>' : '') + '</span><button type="button" data-del-abs="' + a.id + '" aria-label="Supprimer cette absence">✕</button></div>';
    }).join('') : '<div class="dsp-empty">Aucune absence prévue.</div>';
    if (!A.absForm) return h + '<button type="button" class="btn-primary" id="dsp-a-open" style="margin-top:8px">+ Ajouter une absence</button>';
    return h + '<div class="dsp-form"><label>Du<input class="dsp-in" type="date" id="dsp-a-from" value="' + today + '"></label><label>Au<input class="dsp-in" type="date" id="dsp-a-to" value="' + today + '"></label>' +
      '<label class="full">Motif<select class="dsp-in" id="dsp-a-why">' + MOTIFS.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="full">Note (facultatif)<input class="dsp-in" id="dsp-a-note" placeholder="Ex : pas de matériel sur place"></label>' +
      '<button type="button" class="btn-primary" id="dsp-a-add">Enregistrer l’absence</button></div>';
  }

  var tplTimer = null;
  function saveTpl(line) {
    clearTimeout(tplTimer);
    tplTimer = setTimeout(async function () {
      var days = {};
      for (var k = 1; k <= 7; k++) { var t = A.D.tpl[k]; days[k] = { min: t.min, slots: t.slots, note: t.note || '' }; }
      var r = await sb.from('athlete_dispo_template').upsert({ athlete_id: cu().id, days: days, updated_at: new Date().toISOString() });
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      notifyQueue('semaine type mise à jour (' + dur(tplTotal(A.D.tpl)) + ' / semaine)');
    }, 600);
    if (line) toastMsg(line);
  }
  async function saveDay(ds, patch, msg) {
    var o = A.D.days[ds] || { athlete_id: cu().id, day: ds, slots: [], note: null, hours: [] };
    Object.keys(patch).forEach(function (k) { o[k] = patch[k]; });
    if (o.minutes == null && o.status == null) o.minutes = A.D.tpl[dow(parse(ds))].min;
    o.status = o.minutes === 0 ? 'indispo' : 'dispo';
    o.updated_at = new Date().toISOString();
    var row = { athlete_id: cu().id, day: ds, status: o.status, minutes: o.minutes, slots: o.slots || [], note: o.note || null, hours: o.hours || [], updated_at: o.updated_at };
    var r = await sb.from('athlete_dispo_days').upsert(row);
    if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
    A.D.days[ds] = row;
    if (msg) notifyQueue(fmtD(ds) + ' : ' + msg);
    renderA();
  }

  function bindA(c) {
    var q = function (s) { return c.querySelector(s); }, qa = function (s) { return c.querySelectorAll(s); };
    q('.dsp-head').onclick = function () {
      var o = c.classList.toggle('open');
      try { localStorage.setItem('udt_dispos_open', o ? '1' : '0'); } catch (e) {}
      if (o && !A.D) loadA(); else renderA();
    };
    qa('[data-tab]').forEach(function (b) { b.onclick = function () { A.tab = b.dataset.tab; A.sel = null; A.absForm = false; renderA(); }; });
    // semaine type
    for (var k = 1; k <= 7; k++) (function (k) {
      qa('[data-tmin-' + k + ']').forEach(function (b) {
        b.onclick = function () {
          var v = b.getAttribute('data-tmin-' + k), t = A.D.tpl[k];
          var m = v === 'autre' ? askDur(t.min) : +v; if (m === undefined) return;
          t.min = (t.min === m && v !== 'autre') ? null : m;
          if (t.min === 0) t.slots = [];
          renderA(); saveTpl();
        };
      });
      qa('[data-tslot-' + k + ']').forEach(function (b) {
        b.onclick = function () {
          var s = b.getAttribute('data-tslot-' + k), t = A.D.tpl[k], i = t.slots.indexOf(s);
          if (i === -1) t.slots.push(s); else t.slots.splice(i, 1);
          t.slots = SLOTS.map(function (x) { return x[0]; }).filter(function (x) { return t.slots.indexOf(x) !== -1; });
          renderA(); saveTpl();
        };
      });
    })(k);
    qa('[data-tmore]').forEach(function (b) { b.onclick = function () { A.open[b.dataset.tmore] = true; renderA(); var i = c.querySelector('[data-tnote="' + b.dataset.tmore + '"]'); if (i) i.focus(); }; });
    qa('[data-tnote]').forEach(function (i) { i.onchange = function () { A.D.tpl[i.dataset.tnote].note = i.value.trim(); saveTpl('Note enregistrée'); }; });
    // semaine par semaine
    qa('.dsp-d[data-ds]').forEach(function (b) { b.onclick = function () { A.sel = A.sel === b.dataset.ds ? null : b.dataset.ds; renderA(); }; });
    qa('[data-dmin]').forEach(function (b) {
      b.onclick = function () {
        var ds = A.sel, o = A.D.days[ds], v = b.dataset.dmin;
        var m = v === 'autre' ? askDur(o ? dayMin(o) : null) : +v; if (m === undefined) return;
        saveDay(ds, { minutes: m, slots: m === 0 ? [] : ((o && o.slots) || A.D.tpl[dow(parse(ds))].slots.slice()) }, m === 0 ? 'repos' : dur(m) + ' dispo');
      };
    });
    qa('[data-dslot]').forEach(function (b) {
      b.onclick = function () {
        var ds = A.sel, o = A.D.days[ds], sl = ((o && o.slots) || A.D.tpl[dow(parse(ds))].slots).slice(), s = b.dataset.dslot, i = sl.indexOf(s);
        if (i === -1) sl.push(s); else sl.splice(i, 1);
        sl = SLOTS.map(function (x) { return x[0]; }).filter(function (x) { return sl.indexOf(x) !== -1; });
        saveDay(ds, { slots: sl }, null);
      };
    });
    var dn = q('#dsp-dnote');
    if (dn) dn.onchange = function () { var v = dn.value.trim(); saveDay(A.sel, { note: v || null }, v ? '« ' + v.slice(0, 60) + ' »' : null); };
    var rs = q('#dsp-reset');
    if (rs) rs.onclick = async function () {
      var ds = A.sel;
      var r = await sb.from('athlete_dispo_days').delete().eq('athlete_id', cu().id).eq('day', ds);
      if (r.error) { toastMsg('Erreur : ' + r.error.message); return; }
      delete A.D.days[ds]; notifyQueue(fmtD(ds) + ' : retour à la semaine type'); renderA();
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
  var C = { D: null, ath: null, sel: null };
  window.openDisposAthlete = async function (athleteId, name) {
    var ath = athleteId ? { id: athleteId, full_name: name } : (window.currentPersoAthlete || (typeof currentPersoAthlete !== 'undefined' ? currentPersoAthlete : null));
    if (!ath || !ath.id) return;
    css();
    C.ath = ath; C.sel = null; C.D = null;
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
    var h = '<div class="dsp-sheet"><div class="dsp-sheet-h"><div><b>Disponibilités d’entraînement</b><span>' + esc(C.ath.full_name || 'Athlète') + '</span></div>' +
      '<button type="button" class="dsp-x" id="dsp-close" aria-label="Fermer">✕</button></div>';
    if (!C.D) { ov.innerHTML = h + '<div class="spinner"></div></div>'; ov.querySelector('#dsp-close').onclick = closeC; return; }
    var D = C.D, any = false;
    for (var k = 1; k <= 7; k++) if (D.tpl[k].min != null || D.tpl[k].slots.length) any = true;
    if (!any && !Object.keys(D.days).length && !D.abs.length) h += '<div class="dsp-empty">L’athlète n’a encore rien renseigné. Il peut le faire depuis son Profil › Mes disponibilités.</div>';
    // semaine type (lecture)
    var tot = tplTotal(D.tpl);
    h += '<div class="dsp-wh"><b>Semaine type</b><span>' + (tot ? dur(tot) + ' / semaine' : '') + '</span></div><div class="dsp-tpl-ro">';
    for (var j = 1; j <= 7; j++) {
      var t = D.tpl[j], r = { kind: t.min == null && !t.slots.length ? 'vide' : t.min === 0 ? 'repos' : 'dispo', min: t.min };
      h += '<div class="dsp-d' + (t.note ? ' note' : '') + '" style="' + shade(r) + ';cursor:default" title="' + esc(t.note) + '"><span class="j">' + JOURS[j - 1] + '</span><span class="v">' + label(r) + '</span>' +
        (t.slots.length && t.min !== 0 ? '<span class="j">' + t.slots.map(function (s) { return s[0].toUpperCase() + s.slice(1, 3); }).join('·') + '</span>' : '') + '</div>';
    }
    h += '</div>';
    var notes = [];
    for (var n = 1; n <= 7; n++) if (D.tpl[n].note) notes.push('<b>' + JOURS[n - 1] + '</b> : ' + esc(D.tpl[n].note));
    if (D.note) notes.push(esc(D.note));
    if (notes.length) h += '<div class="dsp-info" style="margin:-6px 0 14px">' + notes.join('<br>') + '</div>';
    // semaines à venir
    h += weeksHtml(D, monday(new Date()), WEEKS, C.sel) + legend(false);
    if (C.sel) {
      var x = resolve(D, C.sel);
      h += '<div class="dsp-info"><b>' + JOURS_L[dow(parse(C.sel)) - 1] + ' ' + fmtD(C.sel) + '</b> — ' + label(x) +
        (x.slots && x.slots.length ? ' · ' + x.slots.join(', ') : '') + (x.own ? ' (modifié par l’athlète)' : x.tpl ? ' (semaine type)' : '') +
        (x.kind === 'absent' ? ' · ' + esc(motif(x.abs.reason)) : '') + (x.note ? '<br>« ' + esc(x.note) + ' »' : '') + '</div>';
    }
    var today = iso(new Date()), abs = D.abs.filter(function (a) { return a.end_date >= today; });
    if (abs.length) h += '<div class="dsp-wh" style="margin-top:14px"><b>Absences prévues</b></div>' + abs.map(function (a) {
      return '<div class="dsp-abs"><span><b>' + esc(motif(a.reason)) + '</b> · ' + (a.start_date === a.end_date ? 'le ' + fmtD(a.start_date) : 'du ' + fmtD(a.start_date) + ' au ' + fmtD(a.end_date)) + (a.note ? ' — ' + esc(a.note) : '') + '</span></div>';
    }).join('');
    ov.innerHTML = h + '</div>';
    ov.querySelector('#dsp-close').onclick = closeC;
    ov.querySelectorAll('.dsp-d[data-ds]').forEach(function (b) { b.onclick = function () { C.sel = C.sel === b.dataset.ds ? null : b.dataset.ds; renderC(); }; });
  }

  // Rappel athlète (/?dispos=me) : ouvre le Profil sur « Mes disponibilités »
  async function openMine() {
    try { if (typeof goPage === 'function') await goPage('profil'); } catch (e) {}
    var n = 0;
    (function find() {
      inject();
      var c = document.getElementById('dsp-card');
      if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); c.classList.add('dsp-flash'); setTimeout(function () { c.classList.remove('dsp-flash'); }, 2200); return; }
      if (++n < 20) setTimeout(find, 400);
    })();
  }
  // Ouverture depuis la notification (/?dispos=<athleteId>)
  window.openDisposFromLink = function (athleteId) {
    var tries = 0;
    (function wait() {
      var p = cp();
      if (p && p.role === 'admin' && athleteId !== 'me') { window.openDisposAthlete(athleteId); return; }
      if (p && (athleteId === 'me' || p.role !== 'admin')) { openMine(); return; }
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
