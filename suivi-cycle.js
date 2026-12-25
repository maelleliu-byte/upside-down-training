/* =========================================================================
   SUIVI DE CYCLE — Admin › Espaces perso › fiche athlète (sous la frise des cycles)
   Déroulant « Suivi du cycle » :
     - annotations du cycle
     - template de suivi : bilan hebdo, appel mensuel, bilan de fin de cycle
       (+ rendez-vous ponctuels) → génère les rendez-vous (followup_events)
     - frise des rendez-vous (à venir / fait / en retard)
     - règlements par mois (athlete_payments)
   + Admin › Suivi individuel › « Rendez-vous » : vue globale (retards, 14 jours,
     retours vidéo à voir, règlements du mois).
   Option par coach : coach_options.suivi_cycle.
   Rappels : fonction planifiée rappels-suivi (coach et athlète).
   ========================================================================= */
(function () {
  if (window.__suiviCycle) return;
  window.__suiviCycle = true;

  var S = { open: false, cycleId: null, rows: null, fu: {}, ev: {}, pay: {}, ath: null, opt: null };
  var JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  var JC = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOISL = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  var KIND = { weekly: 'Bilan hebdo', monthly: 'Appel mensuel', end: 'Bilan de fin de cycle', custom: 'Rendez-vous' };
  var FORMATS = ['Vidéo', 'Message', 'Visio', 'Appel'];

  function uid() { return typeof currentUser !== 'undefined' && currentUser ? currentUser.id : null; }
  function isAdm() { return typeof currentProfile !== 'undefined' && currentProfile && currentProfile.role === 'admin'; }
  function ath() { try { return currentPersoAthlete; } catch (e) { return null; } }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function dow(d) { var n = d.getDay(); return n === 0 ? 7 : n; }
  function today() { return iso(new Date()); }
  function fmt(s, t) { var d = parse(s); return JC[dow(d) - 1] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()] + (t ? ' · ' + String(t).slice(0, 5).replace(':', 'h') : ''); }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function first(n) { return String(n || '').split(/\s+/)[0]; }

  /* ---------- option par coach ---------- */
  var OPT = {};
  async function opt(coach) {
    if (!coach) return {};
    if (OPT[coach]) return OPT[coach];
    var r = await sb.from('coach_options').select('*').eq('coach_id', coach).maybeSingle();
    OPT[coach] = r.data || {};
    return OPT[coach];
  }
  window.udtCoachOption = opt;

  /* ---------- génération des rendez-vous depuis le template ---------- */
  function generate(cycle, tpl) {
    var out = [], start = parse(cycle.start_date), end = parse(cycle.end_date), now = parse(today());
    var from = start > now ? start : now;
    var w = tpl.weekly || {}, m = tpl.monthly || {}, e = tpl.end || {};
    if (w.on) {
      var d = new Date(from); while (dow(d) !== +(w.dow || 7)) d.setDate(d.getDate() + 1);
      for (; d <= end; d.setDate(d.getDate() + 7)) out.push({ kind: 'weekly', title: 'Bilan hebdo', format: w.format || 'Vidéo', due_date: iso(d), due_time: w.time || null, link: null });
    }
    if (m.on) {
      var y = from.getFullYear(), mo = from.getMonth();
      while (new Date(y, mo, 1, 12) <= end) {
        var dd;
        if (+m.nth === -1) { dd = new Date(y, mo + 1, 0, 12); while (dow(dd) !== +(m.dow || 1)) dd.setDate(dd.getDate() - 1); }
        else { dd = new Date(y, mo, 1, 12); while (dow(dd) !== +(m.dow || 1)) dd.setDate(dd.getDate() + 1); dd.setDate(dd.getDate() + 7 * ((+m.nth || 1) - 1)); }
        if (dd.getMonth() === mo && dd >= from && dd <= end) out.push({ kind: 'monthly', title: 'Appel mensuel', format: m.format || 'Visio', due_date: iso(dd), due_time: m.time || null, link: m.link || null });
        mo++; if (mo > 11) { mo = 0; y++; }
      }
    }
    if (e.on && end >= now) out.push({ kind: 'end', title: 'Bilan de fin de cycle', format: e.format || 'Appel', due_date: cycle.end_date, due_time: e.time || null, link: e.link || null });
    return out;
  }

  async function saveTemplate(cycle, tpl) {
    var a = ath(); if (!a) return;
    var r1 = await sb.from('cycle_followups').upsert({ cycle_id: cycle.id, athlete_id: a.id, template: tpl, notes: (S.fu[cycle.id] || {}).notes || null, updated_at: new Date().toISOString() });
    if (r1.error) { toast('❌ ' + r1.error.message); return; }
    S.fu[cycle.id] = Object.assign({}, S.fu[cycle.id], { template: tpl });
    // on remplace les rendez-vous automatiques à venir non faits
    await sb.from('followup_events').delete().eq('cycle_id', cycle.id).in('kind', ['weekly', 'monthly', 'end']).is('done_at', null).gte('due_date', today());
    var done = (S.ev[cycle.id] || []).filter(function (e) { return e.done_at; });
    var rows = generate(cycle, tpl).filter(function (g) { return !done.some(function (d) { return d.kind === g.kind && d.due_date === g.due_date; }); })
      .map(function (g) { return Object.assign(g, { athlete_id: a.id, coach_id: a.coach_id || uid(), cycle_id: cycle.id, notify_athlete: tpl.notify_athlete !== false }); });
    if (rows.length) { var r2 = await sb.from('followup_events').insert(rows); if (r2.error) { toast('❌ ' + r2.error.message); return; } }
    await sb.from('followup_events').update({ notify_athlete: tpl.notify_athlete !== false }).eq('cycle_id', cycle.id).eq('kind', 'custom').is('done_at', null);
    toast('✅ Suivi enregistré · ' + rows.length + ' rendez-vous');
    await loadCycle(cycle.id, true); paint();
  }

  /* ---------- données ---------- */
  async function loadRows(force) {
    var a = ath(); if (!a) return [];
    if (!force && S.ath === a.id && S.rows) return S.rows;
    var r = await sb.from('personal_cycles').select('id,name,start_date,end_date,color,goals').eq('athlete_id', a.id).order('start_date', { ascending: false });
    if (S.ath !== a.id) { S.fu = {}; S.ev = {}; S.pay = {}; S.cycleId = null; }
    S.ath = a.id; S.rows = r.data || [];
    return S.rows;
  }
  async function loadCycle(id, force) {
    if (!id || (!force && S.ev[id])) return;
    var a = ath();
    var r = await Promise.all([
      sb.from('cycle_followups').select('*').eq('cycle_id', id).maybeSingle(),
      sb.from('followup_events').select('*').eq('cycle_id', id).order('due_date').order('due_time', { nullsFirst: true }),
      sb.from('athlete_payments').select('*').eq('athlete_id', a.id)
    ]);
    S.fu[id] = r[0].data || { template: {}, notes: '' };
    S.ev[id] = r[1].data || [];
    S.pay = {}; (r[2].data || []).forEach(function (p) { S.pay[p.month] = p; });
  }
  function cycle() { return (S.rows || []).find(function (c) { return c.id === S.cycleId; }) || null; }
  function pickDefault(rows) {
    if (S.cycleId && rows.some(function (c) { return c.id === S.cycleId; })) return;
    var t = today();
    var cur = rows.find(function (c) { return c.start_date <= t && t <= c.end_date; })
      || rows.filter(function (c) { return c.start_date > t; }).sort(function (a, b) { return a.start_date.localeCompare(b.start_date); })[0]
      || rows[0];
    S.cycleId = cur ? cur.id : null;
  }

  /* ---------- styles ---------- */
  var CSS = [
    '.scy-tg{display:flex;align-items:center;gap:10px;width:100%;margin-top:8px;padding:10px 12px;border-radius:12px;border:1px solid var(--border2);background:var(--card2);color:var(--text);font:600 13px "DM Sans",sans-serif;cursor:pointer;text-align:left}',
    '.scy-tg b{font:400 17px/1 "Bebas Neue",sans-serif;letter-spacing:1.4px}',
    '.scy-tg .sp{flex:1;min-width:0;color:var(--muted);font-weight:500;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.scy-tg .ch{transition:transform .2s;color:var(--muted)}',
    '.scy-tg[aria-expanded="true"] .ch{transform:rotate(180deg)}',
    '.scy-late{color:var(--red)!important;font-weight:700!important}',
    '.scy{margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px}',
    '.scy-c{background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:12px}',
    '.scy-c h4{margin:0 0 8px;font:400 17px/1 "Bebas Neue",sans-serif;letter-spacing:1.4px;color:var(--text)}',
    '.scy-cy{display:flex;gap:6px;flex-wrap:wrap;grid-column:1/-1}',
    '.scy-cy button{display:flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border-radius:17px;border:1px solid var(--border2);background:var(--card2);color:var(--muted);font:600 12px "DM Sans",sans-serif;cursor:pointer}',
    '.scy-cy button i{width:9px;height:9px;border-radius:5px;display:inline-block}',
    '.scy-cy button.on{color:var(--text);border-color:var(--accent);background:color-mix(in srgb,var(--accent) 10%,var(--card2))}',
    '.scy textarea,.scy input[type=text],.scy input[type=url],.scy input[type=time],.scy input[type=date],.scy select{width:100%;box-sizing:border-box;background:var(--card);border:1px solid var(--border2);color:var(--text);border-radius:9px;padding:8px 10px;font:14px "DM Sans",sans-serif}',
    '.scy textarea{min-height:110px;resize:vertical;line-height:1.5}',
    '.scy-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:9px 0;border-bottom:1px solid var(--border)}',
    '.scy-row:last-child{border-bottom:0}',
    '.scy-row .t{flex:1;min-width:120px;font-weight:700;font-size:14px}',
    '.scy-sub{display:grid;grid-template-columns:1fr 1fr;gap:6px;width:100%}',
    '.scy-sub.three{grid-template-columns:1fr 1fr 1fr}',
    '.scy-sub label{font-size:11px;color:var(--muted);display:flex;flex-direction:column;gap:3px}',
    '.scy-sw{appearance:none;-webkit-appearance:none;width:44px;height:26px;border-radius:13px;background:var(--card);border:1px solid var(--border2);position:relative;cursor:pointer;flex:none}',
    '.scy-sw::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:10px;background:var(--muted);transition:transform .15s}',
    '.scy-sw:checked{background:var(--accent);border-color:var(--accent)}',
    '.scy-sw:checked::after{transform:translateX(18px);background:var(--on-accent,#000)}',
    '.scy-btn{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:700 13px "DM Sans",sans-serif;cursor:pointer}',
    '.scy-btn.pri{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#000)}',
    '.scy-ev{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)}',
    '.scy-ev:last-child{border-bottom:0}',
    '.scy-ev .ck{flex:none;width:30px;height:30px;border-radius:9px;border:1.5px solid var(--border2);background:transparent;color:var(--on-accent,#000);cursor:pointer;font-weight:800}',
    '.scy-ev.done .ck{background:var(--accent);border-color:var(--accent)}',
    '.scy-ev .tx{flex:1;min-width:0}',
    '.scy-ev .tx b{display:block;font-size:13.5px}',
    '.scy-ev .tx small{color:var(--muted);font-size:12px}',
    '.scy-ev.done .tx b{color:var(--muted);text-decoration:line-through}',
    '.scy-ev.late .tx small{color:var(--red);font-weight:700}',
    '.scy-ev a{color:var(--accent);font-size:12px;font-weight:700}',
    '.scy-ev .x{background:none;border:0;color:var(--muted);cursor:pointer;font-size:15px;padding:6px}',
    '.scy-pay{display:flex;gap:6px;flex-wrap:wrap;max-height:230px;overflow-y:auto}',
    '.scy-pay button.cy{box-shadow:inset 0 0 0 1px var(--text)}',
    '.scy-pay button{min-height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--muted);font:600 13px "DM Sans",sans-serif;cursor:pointer}',
    '.scy-pay button.ok{background:color-mix(in srgb,var(--accent) 14%,var(--card));border-color:var(--accent);color:var(--text)}',
    '.scy-hint{color:var(--muted);font-size:12px;margin:6px 0 0}',
    '#scy-goals{display:flex;flex-wrap:wrap;gap:6px}',
    '.scy-auto{background:var(--card);border:1px dashed var(--border2);border-radius:10px;padding:8px 10px;margin-bottom:10px}',
    '.scy-auto ul{margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.55}',
    '.scy-tag{display:inline-block;font:700 10.5px "DM Sans",sans-serif;letter-spacing:.6px;color:var(--muted);text-transform:uppercase}',
    '.scy-lbl{display:block;font:700 13px "DM Sans",sans-serif;margin-bottom:6px}',
    '.scy-lbl small{font-weight:500;color:var(--muted)}',
    '.scy-skip{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted);margin-top:8px;min-height:32px}',
    '.scy-goal{display:flex;gap:4px;align-items:flex-start;flex:1 1 100%;max-width:100%;background:var(--card);border:1px solid var(--border2);border-radius:10px;padding:2px 2px 2px 4px}',
    '.scy .scy-goal select{width:auto!important;flex:none;border:0;background:transparent;padding:6px 2px;font-weight:700;color:var(--accent)}',
    '.scy .scy-goal textarea{flex:1;min-width:0;border:0;background:transparent;padding:8px 4px;resize:none;overflow:hidden;font:inherit;color:inherit;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere;min-height:0;height:auto}',
    '.scy-goal .x{background:none;border:0;color:var(--muted);cursor:pointer;font-size:15px;min-width:36px;min-height:36px}',
    '.scy-tpl summary{display:flex;align-items:center;gap:10px;cursor:pointer;list-style:none;min-height:36px}',
    '.scy-tpl summary::-webkit-details-marker{display:none}',
    '.scy-sum{flex:1;min-width:0;color:var(--text);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.scy-ed{color:var(--accent);font-weight:700;font-size:12.5px}',
    '.scy-tpl[open] .scy-ed{display:none}',
    '.scy-row:has(> .scy-sw:not(:checked)) .scy-sub,.scy-row:has(> .scy-sw:not(:checked)) small{display:none}',
    '.scy-empty{color:var(--muted);font-size:13px;padding:6px 0}'
  ].join('\n');
  function css() { if (!document.getElementById('scy-css')) { var s = document.createElement('style'); s.id = 'scy-css'; s.textContent = CSS; document.head.appendChild(s); } }

  /* ---------- rendu dans la frise ---------- */
  function nextInfo() {
    var c = cycle(); if (!c) return '';
    var ev = (S.ev[c.id] || []).filter(function (e) { return !e.done_at; });
    var t = today(), late = ev.filter(function (e) { return e.due_date < t; });
    if (late.length) return '<span class="sp scy-late">' + late.length + ' en retard · ' + esc(late[0].title) + ' du ' + fmt(late[0].due_date) + '</span>';
    var n = ev.find(function (e) { return e.due_date >= t; });
    return '<span class="sp">' + (n ? 'Prochain : ' + esc(n.title) + ' · ' + fmt(n.due_date, n.due_time) : esc(c.name)) + '</span>';
  }
  async function mount() {
    var box = document.getElementById('pc-frise'); var a = ath();
    if (!box || !a || !isAdm()) return;
    var o = await opt(uid()); if (!o.suivi_cycle) return;
    if (box.querySelector('.scy-tg')) return;
    css();
    var rows = await loadRows();
    if (!document.getElementById('pc-frise') || box.querySelector('.scy-tg')) return;
    pickDefault(rows);
    if (S.cycleId) await loadCycle(S.cycleId);
    if (box.querySelector('.scy-tg')) return;
    var tg = document.createElement('button');
    tg.type = 'button'; tg.className = 'scy-tg'; tg.setAttribute('aria-expanded', S.open ? 'true' : 'false');
    tg.onclick = function () { S.open = !S.open; tg.setAttribute('aria-expanded', S.open ? 'true' : 'false'); paint(); };
    box.appendChild(tg);
    var p = document.createElement('div'); p.id = 'scy-panel'; box.appendChild(p);
    paint();
  }
  function paint() {
    var box = document.getElementById('pc-frise'); if (!box) return;
    var tg = box.querySelector('.scy-tg'), p = document.getElementById('scy-panel'); if (!tg || !p) return;
    tg.innerHTML = '<b>Suivi du cycle</b>' + (S.rows && S.rows.length ? nextInfo() : '<span class="sp">Programme d’abord un cycle</span>') + '<span class="ch">▾</span>';
    if (!S.open) { p.innerHTML = ''; return; }
    var c = cycle();
    if (!c) { p.innerHTML = '<div class="scy"><div class="scy-c scy-empty">Aucun cycle pour cet athlète. Crée un cycle dans la frise pour y attacher annotations et rendez-vous.</div></div>'; return; }
    var fu = S.fu[c.id] || { template: {} }, tpl = fu.template || {}, w = tpl.weekly || {}, m = tpl.monthly || {}, e = tpl.end || {};
    var sel = function (name, opts, v) { return '<select data-k="' + name + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
    var days = JOURS.map(function (j, i) { return [i + 1, j]; }), fmts = FORMATS.map(function (f) { return [f, f]; });
    var h = '<div class="scy">';
    h += '<div class="scy-cy">' + S.rows.slice().sort(function (a, b) { return a.start_date.localeCompare(b.start_date); }).map(function (x) {
      return '<button type="button" data-cy="' + x.id + '" class="' + (x.id === c.id ? 'on' : '') + '"><i style="background:' + esc(x.color || 'var(--accent)') + '"></i>' + esc(x.name) + '</button>';
    }).join('') + '</div>';
    // annotations
    h += '<div class="scy-c"><h4>Annotations · ' + esc(c.name) + '</h4><textarea id="scy-notes" placeholder="Objectif du cycle, ressentis, ajustements, points à revoir…">' + esc(fu.notes || '') + '</textarea><p class="scy-hint" id="scy-notes-st">Enregistré automatiquement.</p></div>';
    // objectifs du cycle (visibles par l'athlète)
    var goals = (Array.isArray(c.goals) ? c.goals : []).slice();
    h += '<div class="scy-c"><h4>Objectifs du cycle</h4><div id="scy-goals">' + goals.map(function (g, i) {
      return '<div class="scy-goal"><select data-gp="' + i + '" aria-label="Priorité">' + [1, 2, 3].map(function (n) { return '<option value="' + n + '"' + ((g.p || 1) === n ? ' selected' : '') + '>P' + n + '</option>'; }).join('') + '</select>' +
        '<textarea rows="1" data-gt="' + i + '" placeholder="Ex. Back squat 110 kg, 5 km sous 24:00…">' + esc(g.t || '') + '</textarea><button type="button" class="x" data-gx="' + i + '" aria-label="Retirer l’objectif">✕</button></div>';
    }).join('') + '</div><button type="button" class="scy-btn" id="scy-goal-add" style="margin-top:8px">+ Objectif</button><p class="scy-hint" id="scy-goals-st">L’athlète les voit dans son espace perso, et la priorité 1 est rappelée dans son récap du dimanche.</p></div>';
    // récap du dimanche 18 h : bilan auto + mot du coach préparé à l'avance
    if (tpl.weekly_recap) h += '<div class="scy-c" id="scy-recap"><h4>Point hebdo · dimanche 18 h</h4><div class="scy-empty">Chargement…</div></div>';
    // suivi & rappels : repliable, seuls les éléments activés affichent leurs réglages
    var actifs = [w.on ? 'Bilan hebdo ' + (JC[(w.dow || 7) - 1] || '') : '', m.on ? 'Appel mensuel' : '', e.on ? 'Fin de cycle' : '', tpl.weekly_recap ? 'Récap dimanche' : ''].filter(Boolean);
    h += '<details class="scy-c scy-tpl"' + (S.tplOpen ? ' open' : '') + '><summary><h4 style="margin:0">Suivi & rappels</h4><span class="scy-sum">' + (actifs.length ? esc(actifs.join(' · ')) : 'Rien d’activé') + '</span><span class="scy-ed">Modifier</span></summary>' +
      '<div class="scy-row"><span class="t">Bilan hebdo</span><input type="checkbox" class="scy-sw" data-k="w.on"' + (w.on ? ' checked' : '') + ' aria-label="Bilan hebdo">' +
      '<div class="scy-sub three"><label>Jour' + sel('w.dow', days, w.dow || 7) + '</label><label>Heure<input type="time" data-k="w.time" value="' + esc(w.time || '') + '"></label><label>Format' + sel('w.format', fmts, w.format || 'Vidéo') + '</label></div></div>' +
      '<div class="scy-row"><span class="t">Appel mensuel</span><input type="checkbox" class="scy-sw" data-k="m.on"' + (m.on ? ' checked' : '') + ' aria-label="Appel mensuel">' +
      '<div class="scy-sub three"><label>Semaine' + sel('m.nth', [[1, '1er'], [2, '2e'], [3, '3e'], [4, '4e'], [-1, 'Dernier']], m.nth || 1) + '</label><label>Jour' + sel('m.dow', days, m.dow || 1) + '</label><label>Heure<input type="time" data-k="m.time" value="' + esc(m.time || '') + '"></label></div>' +
      '<div class="scy-sub"><label>Format' + sel('m.format', fmts, m.format || 'Visio') + '</label><label>Lien visio<input type="url" data-k="m.link" placeholder="https://meet…" value="' + esc(m.link || '') + '"></label></div></div>' +
      '<div class="scy-row"><span class="t">Bilan de fin de cycle</span><input type="checkbox" class="scy-sw" data-k="e.on"' + (e.on ? ' checked' : '') + ' aria-label="Bilan de fin de cycle">' +
      '<div class="scy-sub three"><label>Le ' + fmt(c.end_date) + '<span></span></label><label>Heure<input type="time" data-k="e.time" value="' + esc(e.time || '') + '"></label><label>Format' + sel('e.format', fmts, e.format || 'Appel') + '</label></div></div>' +
      '<div class="scy-row"><span class="t">Point hebdo du dimanche (18 h)</span><input type="checkbox" class="scy-sw" data-k="weekly_recap"' + (tpl.weekly_recap ? ' checked' : '') + ' aria-label="Récap du dimanche"><small style="color:var(--muted);width:100%">Chaque dimanche à 18 h : jours faits, charge, semaine à venir et priorité 1 du cycle.</small></div>' +
      '<div class="scy-row"><span class="t">Prévenir l’athlète</span><input type="checkbox" class="scy-sw" data-k="notify_athlete"' + (tpl.notify_athlete !== false ? ' checked' : '') + ' aria-label="Prévenir l’athlète"><small style="color:var(--muted);width:100%">Il reçoit un rappel la veille et le matin, et voit ses rendez-vous.</small></div>' +
      '<p class="scy-hint">Échange quotidien : WhatsApp, au fil de l’eau.</p><div style="display:flex;justify-content:flex-end;margin-top:8px"><button type="button" class="scy-btn pri" id="scy-save">Enregistrer le suivi</button></div></details>';
    // rendez-vous
    var t = today(), ev = S.ev[c.id] || [];
    h += '<div class="scy-c"><h4>Rendez-vous du cycle</h4>' + (ev.length ? ev.map(function (x) {
      var late = !x.done_at && x.due_date < t;
      return '<div class="scy-ev' + (x.done_at ? ' done' : '') + (late ? ' late' : '') + '"><button type="button" class="ck" data-done="' + x.id + '" aria-label="' + (x.done_at ? 'Marquer à faire' : 'Marquer fait') + '">' + (x.done_at ? '✓' : '') + '</button>' +
        '<div class="tx"><b>' + esc(x.title) + (x.format ? ' · ' + esc(x.format) : '') + '</b><small>' + (late ? 'En retard · ' : '') + fmt(x.due_date, x.due_time) + (x.note ? ' · ' + esc(x.note) : '') + '</small></div>' +
        (x.link ? '<a href="' + esc(x.link) + '" target="_blank" rel="noopener">Lien</a>' : '') +
        '<button type="button" class="x" data-del="' + x.id + '" aria-label="Supprimer">✕</button></div>';
    }).join('') : '<div class="scy-empty">Active un bilan dans le template, ou ajoute un rendez-vous ponctuel.</div>') +
      '<details style="margin-top:8px"><summary style="cursor:pointer;color:var(--accent);font-weight:700;font-size:13px">+ Rendez-vous ponctuel</summary>' +
      '<div class="scy-sub" style="margin-top:8px"><label>Titre<input type="text" id="scy-n-t" placeholder="Visio technique, point blessure…"></label><label>Date<input type="date" id="scy-n-d" value="' + t + '"></label>' +
      '<label>Heure<input type="time" id="scy-n-h"></label><label>Lien<input type="url" id="scy-n-l" placeholder="https://…"></label></div>' +
      '<div style="display:flex;justify-content:flex-end;margin-top:8px"><button type="button" class="scy-btn" id="scy-n-add">Ajouter</button></div></details></div>';
    // règlements
    // historique depuis le début du suivi (1er cycle ou 1er règlement) jusqu'à la fin du cycle affiché
    var mk = function (dt) { return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0'); };
    var starts = (S.rows || []).map(function (x) { return x.start_date; }).filter(Boolean).concat(Object.keys(S.pay).map(function (k) { return k + '-01'; })).sort();
    var d0 = parse(starts[0] || c.start_date), d1 = parse(c.end_date), nowM = new Date(); if (nowM > d1) d1 = nowM;
    var cyIn = {}, cs = parse(c.start_date), ce = parse(c.end_date), cm = new Date(cs.getFullYear(), cs.getMonth(), 1, 12);
    while (cm <= ce) { cyIn[mk(cm)] = 1; cm.setMonth(cm.getMonth() + 1); }
    var months = [], md = new Date(d0.getFullYear(), d0.getMonth(), 1, 12);
    while (md <= d1 && months.length < 60) { months.push(mk(md)); md.setMonth(md.getMonth() + 1); }
    months.reverse(); // le plus récent en premier
    var dus = months.filter(function (k) { return !(S.pay[k] && S.pay[k].paid_at); }).length;
    h += '<div class="scy-c"><h4>Règlement <small style="font:600 11.5px \'DM Sans\',sans-serif;letter-spacing:0;color:var(--muted)">· depuis le début du suivi' + (dus ? ' · ' + dus + ' à régler' : ' · tout est réglé') + '</small></h4><div class="scy-pay">' + months.map(function (k) {
      var p = S.pay[k], ok = p && p.paid_at, mm = +k.slice(5) - 1;
      return '<button type="button" data-pay="' + k + '" class="' + (ok ? 'ok' : '') + (cyIn[k] ? ' cy' : '') + '" aria-pressed="' + (ok ? 'true' : 'false') + '">' + (ok ? '✓ ' : '') + MOISL[mm] + ' ' + k.slice(2, 4) + (ok ? ' · réglé' : ' · à régler') + '</button>';
    }).join('') + '</div><p class="scy-hint">Touche un mois pour le marquer réglé. Bord blanc : mois du cycle affiché.</p></div>';
    p.innerHTML = h + '</div>';
    bind(p, c);
    fillRecap(c).catch(function (e) { console.error('[recap]', e); });
  }
  /* ---------- récap du dimanche ---------- */
  // règle : le point hebdo ne part que si le bilan ET le cap sont écrits
  function recapState(rev, cap, pending) {
    var r = !!String(rev || '').trim(), c = !!String(cap || '').trim();
    if (r && c) return pending ? 'Complet : part dans les 15 prochaines minutes.' : 'Complet : part dimanche à 18 h.';
    var miss = !r && !c ? 'le bilan et le cap' : !r ? 'le bilan de la semaine' : 'le cap sur la semaine à venir';
    return 'Il manque ' + miss + ' : le point hebdo ne part pas sans les deux. ' + (pending ? 'Il partira dès qu’ils sont écrits (jusqu’à lundi 20 h).' : 'Rappels à 12 h et 18 h.');
  }
  function recapWeek() {
    // semaine concernée : lundi → dimanche en cours ; le dimanche après 18 h, la suivante
    var n = new Date(), d = new Date(n); d.setHours(12, 0, 0, 0);
    var wd = dow(d); d.setDate(d.getDate() - (wd - 1));
    if (wd === 7 && n.getHours() >= 18) d.setDate(d.getDate() + 7);
    var sun = new Date(d); sun.setDate(d.getDate() + 6);
    return { mon: iso(d), sun: iso(sun) };
  }
  async function fillRecap(c) {
    var box = document.getElementById('scy-recap'); if (!box) return;
    var a = ath(); if (!a) return;
    var wk = recapWeek();
    // un point hebdo en attente (dimanche après 18 h ou lundi avant 20 h, pas encore parti) reste modifiable
    var nw = new Date(), wdn = dow(nw), pend = null;
    if (wdn === 7 && nw.getHours() >= 18) { var m0 = new Date(nw); m0.setHours(12, 0, 0, 0); m0.setDate(m0.getDate() - 6); pend = iso(m0); }
    if (wdn === 1 && nw.getHours() < 20) { var m1 = new Date(nw); m1.setHours(12, 0, 0, 0); m1.setDate(m1.getDate() - 7); pend = iso(m1); }
    if (pend) {
      var pr = (await sb.from('weekly_recaps').select('sent_at,skip').eq('athlete_id', a.id).eq('week_start', pend).maybeSingle()).data;
      if (!pr || (!pr.sent_at && !pr.skip)) { var ps = new Date(pend + 'T12:00:00'); ps.setDate(ps.getDate() + 6); wk = { mon: pend, sun: iso(ps), pending: true }; }
    }
    var r = await Promise.all([
      sb.rpc('coach_week_recap_preview', { p_ath: a.id, p_mon: wk.mon }),
      sb.from('weekly_recaps').select('*').eq('athlete_id', a.id).eq('week_start', wk.mon).maybeSingle(),
      sb.from('weekly_recaps').select('week_start,sent_at').eq('athlete_id', a.id).not('sent_at', 'is', null).order('week_start', { ascending: false }).limit(1)
    ]);
    if (!document.getElementById('scy-recap')) return;
    var v = r[0].data || {}, row = r[1].data || {}, last = (r[2].data || [])[0];
    var cy = v.cycle || null, goal = cy && Array.isArray(cy.goals) ? cy.goals.filter(function (g) { return g && g.t; }).sort(function (x, y) { return (x.p || 9) - (y.p || 9); })[0] : null;
    var auto = [];
    auto.push((v.days ? v.days_done + '/' + v.days + ' jours faits' : 'aucune séance prévue') + (v.ua ? ' · ' + v.ua + ' UA' : '') + ' (au moment où tu regardes)');
    if (v.next_days) auto.push('Semaine suivante' + (cy ? ' (' + Math.min(cy.week, cy.weeks) + '/' + cy.weeks + ')' : '') + ' : ' + v.next_days + ' jour' + (v.next_days > 1 ? 's' : '') + ' programmé' + (v.next_days > 1 ? 's' : ''));
    else auto.push('Semaine suivante : rien de programmé pour l’instant');
    if (goal) auto.push('Priorité rappelée : ' + goal.t);
    if (v.events && v.events[0]) auto.push(v.events[0].title + ' ' + fmt(v.events[0].date, v.events[0].time));
    var sent = !!row.sent_at;
    box.innerHTML = '<h4>Point hebdo · ' + fmt(wk.sun) + (wk.pending ? ' · en attente' : ' 18 h') + '</h4>' +
      '<div class="scy-auto"><span class="scy-tag">Calculé par l’app</span><ul>' + auto.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' +
      '<label class="scy-lbl" for="scy-rev">Bilan de la semaine <small>· ton mot, envoyé tel quel</small></label>' +
      '<textarea id="scy-rev" placeholder="Comment s’est passée sa semaine…"' + (sent ? ' disabled' : '') + '>' + esc(row.coach_note_review || '') + '</textarea>' +
      '<label class="scy-lbl" for="scy-note" style="margin-top:10px">Cap sur la semaine à venir <small>· ton mot, envoyé tel quel</small></label>' +
      '<textarea id="scy-note" placeholder="Ce qu’on travaille, les priorités…"' + (sent ? ' disabled' : '') + '>' + esc(row.coach_note || '') + '</textarea>' +
      '<label class="scy-skip"><input type="checkbox" id="scy-skip"' + (row.skip ? ' checked' : '') + (sent ? ' disabled' : '') + '> Ne pas envoyer cette semaine</label>' +
      '<p class="scy-hint" id="scy-recap-st">' + (sent ? 'Envoyé ✓' : row.skip ? 'Pas d’envoi cette semaine.' : recapState(row.coach_note_review, row.coach_note, wk.pending)) +
      (last && !sent ? ' · Dernier envoi : ' + fmt(last.week_start) : '') + '</p>';
    if (sent) return;
    var st = box.querySelector('#scy-recap-st'), ta = box.querySelector('#scy-note'), tr = box.querySelector('#scy-rev'), sk = box.querySelector('#scy-skip'), tm;
    var save = async function () {
      var up = await sb.from('weekly_recaps').upsert({ athlete_id: a.id, week_start: wk.mon, coach_note: ta.value.trim() || null, coach_note_review: tr.value.trim() || null, skip: sk.checked, updated_by: uid(), updated_at: new Date().toISOString() }, { onConflict: 'athlete_id,week_start' });
      st.textContent = up.error ? 'Erreur : ' + up.error.message : sk.checked ? 'Pas d’envoi cette semaine.' : 'Enregistré · ' + recapState(tr.value, ta.value, wk.pending);
    };
    ta.oninput = tr.oninput = function () { st.textContent = 'Enregistrement…'; clearTimeout(tm); tm = setTimeout(save, 700); };
    sk.onchange = save;
  }

  function readTpl(p) {
    var tpl = { weekly: {}, monthly: {}, end: {} };
    p.querySelectorAll('[data-k]').forEach(function (el) {
      var k = el.dataset.k, v = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'notify_athlete' || k === 'weekly_recap') { tpl[k] = v; return; }
      var g = { w: 'weekly', m: 'monthly', e: 'end' }[k[0]], f = k.slice(2);
      if (f === 'dow' || f === 'nth') v = +v;
      tpl[g][f] = v === '' ? null : v;
    });
    return tpl;
  }
  var noteT;
  function bind(p, c) {
    p.querySelectorAll('[data-cy]').forEach(function (b) { b.onclick = async function () { S.cycleId = b.dataset.cy; await loadCycle(S.cycleId); paint(); }; });
    var ta = p.querySelector('#scy-notes');
    // hauteur automatique : annotations en entier ; point hebdo jusqu'à 260 px puis défilement
    var grow = function (el, max) { if (!el) return; el.style.height = 'auto'; var h = el.scrollHeight + 2; el.style.height = (max ? Math.min(h, max) : h) + 'px'; el.style.overflowY = max && h > max ? 'auto' : 'hidden'; };
    var growAll = function () { grow(ta, 0); ['#scy-rev', '#scy-note'].forEach(function (q) { grow(p.querySelector(q), 260); }); };
    p.addEventListener('input', function (e) { if (e.target === ta) grow(ta, 0); else if (e.target.id === 'scy-rev' || e.target.id === 'scy-note') grow(e.target, 260); });
    growAll(); requestAnimationFrame(growAll); setTimeout(growAll, 400); setTimeout(growAll, 1500);
    ta.oninput = function () {
      var st = p.querySelector('#scy-notes-st'); st.textContent = 'Enregistrement…';
      clearTimeout(noteT);
      noteT = setTimeout(async function () {
        S.fu[c.id] = Object.assign({ template: {} }, S.fu[c.id], { notes: ta.value });
        var r = await sb.from('cycle_followups').upsert({ cycle_id: c.id, athlete_id: ath().id, notes: ta.value, template: S.fu[c.id].template || {}, updated_at: new Date().toISOString() });
        st.textContent = r.error ? 'Erreur : ' + r.error.message : 'Enregistré.';
      }, 700);
    };
    p.querySelector('#scy-save').onclick = function () { saveTemplate(c, readTpl(p)); };
    var det = p.querySelector('.scy-tpl'); if (det) det.addEventListener('toggle', function () { S.tplOpen = det.open; });
    var saveGoals = async function (list) {
      var st = p.querySelector('#scy-goals-st');
      var clean = list.filter(function (g) { return g && (g.t || '').trim(); }).map(function (g) { return { p: +g.p || 1, t: g.t.trim() }; });
      var r = await sb.from('personal_cycles').update({ goals: clean }).eq('id', c.id);
      if (r.error) { if (st) st.textContent = 'Erreur : ' + r.error.message; return; }
      c.goals = clean; if (st) st.textContent = 'Enregistré · visible par l’athlète.';
    };
    var readGoals = function () {
      return Array.prototype.map.call(p.querySelectorAll('.scy-goal'), function (row) { return { p: row.querySelector('select').value, t: row.querySelector('textarea').value }; });
    };
    var gT;
    var fit = function (ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    var tas = p.querySelectorAll('textarea[data-gt]');
    var fitAll = function () { tas.forEach(fit); };
    tas.forEach(function (ta) { ta.addEventListener('input', function () { fit(ta); }); });
    fitAll(); requestAnimationFrame(fitAll); setTimeout(fitAll, 250);
    if (window.ResizeObserver && tas.length) new ResizeObserver(function () { fitAll(); }).observe(p.querySelector('#scy-goals'));
    p.querySelectorAll('[data-gt],[data-gp]').forEach(function (el) {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () { clearTimeout(gT); gT = setTimeout(function () { saveGoals(readGoals()); }, 600); });
    });
    p.querySelectorAll('[data-gx]').forEach(function (b) {
      b.onclick = async function () { var l = readGoals(); l.splice(+b.dataset.gx, 1); await saveGoals(l); c.goals = l.filter(function (g) { return (g.t || '').trim(); }); paint(); };
    });
    p.querySelector('#scy-goal-add').onclick = function () {
      var l = readGoals(); var used = l.map(function (g) { return +g.p; });
      c.goals = l.concat([{ p: [1, 2, 3].find(function (n) { return used.indexOf(n) < 0; }) || 3, t: '' }]);
      paint(); var ins = p.querySelectorAll('[data-gt]'); if (ins.length) ins[ins.length - 1].focus();
    };
    p.querySelectorAll('[data-done]').forEach(function (b) {
      b.onclick = async function () {
        var x = (S.ev[c.id] || []).find(function (e) { return e.id === b.dataset.done; }); if (!x) return;
        var v = x.done_at ? null : new Date().toISOString();
        var r = await sb.from('followup_events').update({ done_at: v }).eq('id', x.id);
        if (r.error) return toast('❌ ' + r.error.message);
        x.done_at = v; paint();
      };
    });
    p.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = async function () {
        var ok = window.udtConfirm ? await window.udtConfirm('Supprimer ce rendez-vous ?') : confirm('Supprimer ce rendez-vous ?');
        if (!ok) return;
        await sb.from('followup_events').delete().eq('id', b.dataset.del);
        S.ev[c.id] = (S.ev[c.id] || []).filter(function (e) { return e.id !== b.dataset.del; }); paint();
      };
    });
    p.querySelector('#scy-n-add').onclick = async function () {
      var t = p.querySelector('#scy-n-t').value.trim() || 'Rendez-vous', d = p.querySelector('#scy-n-d').value;
      if (!d) return toast('Choisis une date');
      var a = ath(), tpl = (S.fu[c.id] || {}).template || {};
      var r = await sb.from('followup_events').insert({ athlete_id: a.id, coach_id: a.coach_id || uid(), cycle_id: c.id, kind: 'custom', title: t, due_date: d, due_time: p.querySelector('#scy-n-h').value || null, link: p.querySelector('#scy-n-l').value || null, notify_athlete: tpl.notify_athlete !== false });
      if (r.error) return toast('❌ ' + r.error.message);
      await loadCycle(c.id, true); paint();
    };
    p.querySelectorAll('[data-od]').forEach(function (b) {
      b.onclick = async function () {
        var v = b.dataset.od.split('|');
        var r = await sb.from('athlete_payments').upsert({ athlete_id: v[0], month: v[1], paid_at: new Date().toISOString(), updated_by: uid() });
        if (r.error) return toast('❌ ' + r.error.message);
        D.overdue = D.overdue.filter(function (x) { return !(x.athlete_id === v[0] && x.month === v[1]); }); gPaint();
      };
    });
    p.querySelectorAll('[data-pay]').forEach(function (b) {
      b.onclick = async function () {
        var k = b.dataset.pay, cur = S.pay[k], v = cur && cur.paid_at ? null : new Date().toISOString();
        var r = await sb.from('athlete_payments').upsert({ athlete_id: ath().id, month: k, paid_at: v, updated_by: uid() });
        if (r.error) return toast('❌ ' + r.error.message);
        S.pay[k] = { month: k, paid_at: v }; paint();
      };
    });
  }

  // La frise est réécrite à chaque rendu du calendrier : on se ré-accroche.
  var mo = new MutationObserver(function () { var b = document.getElementById('pc-frise'); if (b && !b.querySelector('.scy-tg')) mount(); });
  function watch() { mo.observe(document.body, { childList: true, subtree: true }); }

  /* =====================================================================
     VUE GLOBALE — Admin › Suivi individuel › Rendez-vous
     ===================================================================== */
  var BTN_ID = 'anv-rdv-btn', PANEL_ID = 'admin-anv-rdv';
  var G = { data: null };
  var X = ':is(#' + PANEL_ID + ',#rv-cfg-opts)';
  var GCSS = [
    X + ' .rv{padding:0 20px 40px;max-width:1100px}',
    X + ' .rv-h{margin:6px 0 12px}',
    X + ' .rv-h h2{margin:0;font:400 28px/1 "Bebas Neue",sans-serif;letter-spacing:2px}',
    X + ' .rv-h small{display:block;color:var(--muted);font-size:13px;margin-top:4px}',
    X + ' .rv-kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}',
    X + ' .rv-kpi div{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px 12px}',
    X + ' .rv-kpi b{display:block;font:400 30px/1 "Bebas Neue",sans-serif;letter-spacing:1px}',
    X + ' .rv-kpi b.red{color:var(--red)}',
    X + ' .rv-kpi span{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:1px}',
    X + ' .rv-g{font:700 11px "DM Sans",sans-serif;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);margin:16px 2px 6px}',
    X + ' .rv-g.red{color:var(--red)}',
    X + ' .rv-it{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:6px}',
    X + ' .rv-it .ck{flex:none;width:32px;height:32px;border-radius:9px;border:1.5px solid var(--border2);background:transparent;cursor:pointer;color:var(--on-accent,#000);font-weight:800}',
    X + ' .rv-it .tx{flex:1;min-width:0}',
    X + ' .rv-it .tx b{display:block;font-size:14px}',
    X + ' .rv-it .tx small{color:var(--muted);font-size:12px}',
    X + ' .rv-it .nm{background:none;border:0;color:var(--accent);font:700 13px "DM Sans",sans-serif;cursor:pointer;padding:6px 0}',
    X + ' .rv-it a{color:var(--accent);font-size:12px;font-weight:700}',
    X + ' .rv-it.late{border-color:color-mix(in srgb,var(--red) 45%,var(--border))}',
    X + ' .rv-pay{display:flex;gap:6px;flex-wrap:wrap}',
    X + ' .rv-pay button{min-height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--border2);background:var(--card);color:var(--text);font:600 13px "DM Sans",sans-serif;cursor:pointer}',
    X + ' .rv-pay button.ok{border-color:var(--accent);color:var(--muted)}',
    X + ' .rv-pay button.late{border-color:var(--red);color:var(--red);background:color-mix(in srgb,var(--red) 10%,var(--card))}',
    X + ' .rv-empty{color:var(--muted);font-size:13px;padding:4px 2px}',
    X + ' .rv-cal{padding:12px}',
    X + ' .rv-cal p{margin:0 0 10px}',
    X + ' .rv-cal p b{display:block;font-size:14px}',
    X + ' .rv-cal p small,' + X + ' .rv-cal-hint{display:block;color:var(--muted);font-size:12px;margin-top:3px}',
    X + ' .rv-cal-act{display:flex;gap:8px;flex-wrap:wrap}',
    X + ' .rv-opts{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:2px 12px}',
    X + ' .rv-opt{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border);cursor:pointer}',
    X + ' .rv-opt:last-child{border-bottom:0}',
    X + ' .rv-opt span{flex:1;min-width:0}',
    X + ' .rv-opt b{display:block;font-size:14px}',
    X + ' .rv-opt small{display:block;color:var(--muted);font-size:12px;margin-top:2px}',
    '@media(max-width:640px){' + X + ' .rv{padding:0 12px 40px}' + X + ' .rv-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('\n');
  function panel() { return document.getElementById(PANEL_ID); }

  async function gLoad() {
    var p = panel(); if (!p) return;
    if (!G.data) p.innerHTML = '<div class="rv"><div class="spinner"></div></div>';
    var me = uid(), t = today(), lim = new Date(); lim.setDate(lim.getDate() + 14);
    var mk = t.slice(0, 7);
    var athR = await sb.from('profiles').select('id,full_name').eq('coach_id', me);
    var ids = (athR.data || []).map(function (a) { return a.id; });
    var names = {}; (athR.data || []).forEach(function (a) { names[a.id] = a.full_name; });
    if (!ids.length) { G.data = { ev: [], pay: [], vid: [], names: names, ids: [] }; return gPaint(); }
    var r = await Promise.all([
      sb.from('followup_events').select('*').in('athlete_id', ids).is('done_at', null).lte('due_date', iso(lim)).order('due_date').order('due_time', { nullsFirst: true }),
      sb.from('athlete_payments').select('*').in('athlete_id', ids).lte('month', mk),
      sb.from('session_videos').select('id,athlete_id,date,session_title,created_at,coach_seen_at,coach_reply').in('athlete_id', ids).is('coach_seen_at', null).is('coach_reply', null).order('created_at', { ascending: false }).limit(30), // vidéos pas encore ouvertes par le coach (ouverte n'importe où = retirée de la liste)
      sb.from('personal_cycles').select('athlete_id,start_date,end_date').in('athlete_id', ids).lte('start_date', t)
    ]);
    var active = {}, cyM = {}; // cyM[athlete] = mois couverts par un cycle (jusqu'au mois en cours)
    (r[3].data || []).forEach(function (c) {
      if (c.end_date >= t) active[c.athlete_id] = 1;
      var d = new Date(c.start_date + 'T12:00:00'), e = new Date((c.end_date < t ? c.end_date : t) + 'T12:00:00'); d.setDate(1);
      while (d <= e) { var k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); (cyM[c.athlete_id] = cyM[c.athlete_id] || {})[k] = 1; d.setMonth(d.getMonth() + 1); }
    });
    var allPay = r[1].data || [], paidK = {}; allPay.forEach(function (x) { if (x.paid_at) paidK[x.athlete_id + ':' + x.month] = 1; });
    // suivi des règlements compté à partir du 1er mois enregistré dans l'app (pas d'historique antérieur en rouge)
    var from = allPay.reduce(function (m, x) { return !m || x.month < m ? x.month : m; }, null) || mk;
    var overdue = []; // mois passés (avant le mois en cours) en cycle et non réglés
    ids.forEach(function (i) { Object.keys(cyM[i] || {}).forEach(function (k) { if (k >= from && k < mk && !paidK[i + ':' + k]) overdue.push({ athlete_id: i, month: k }); }); });
    overdue.sort(function (a, b) { return a.month < b.month ? -1 : a.month > b.month ? 1 : 0; });
    G.data = { ev: r[0].data || [], pay: allPay.filter(function (x) { return x.month === mk; }), overdue: overdue.slice(-40), vid: r[2].data || [], names: names, ids: ids.filter(function (i) { return active[i]; }), mk: mk };
    gPaint();
  }
  function gPaint() {
    var p = panel(); if (!p || !G.data) return;
    var D = G.data, t = today();
    var late = D.ev.filter(function (e) { return e.due_date < t; }), todayE = D.ev.filter(function (e) { return e.due_date === t; }), next = D.ev.filter(function (e) { return e.due_date > t; });
    var paid = {}; D.pay.forEach(function (x) { if (x.paid_at) paid[x.athlete_id] = 1; });
    var unpaid = D.ids.filter(function (i) { return !paid[i]; });
    var item = function (e) {
      return '<div class="rv-it' + (e.due_date < t ? ' late' : '') + '"><button type="button" class="ck" data-done="' + e.id + '" aria-label="Marquer fait"></button>' +
        '<div class="tx"><b>' + esc(e.title) + (e.format ? ' · ' + esc(e.format) : '') + '</b><small>' + fmt(e.due_date, e.due_time) + '</small></div>' +
        (e.link ? '<a href="' + esc(e.link) + '" target="_blank" rel="noopener">Lien</a>' : '') +
        '<button type="button" class="nm" data-ath="' + e.athlete_id + '">' + esc(first(D.names[e.athlete_id])) + ' ›</button></div>';
    };
    var sec = function (title, arr, red) { return '<div class="rv-g' + (red ? ' red' : '') + '">' + title + '</div>' + (arr.length ? arr.map(item).join('') : '<div class="rv-empty">Rien de prévu.</div>'); };
    var mm = MOISL[+D.mk.slice(5) - 1] || '';
    var h = '<div class="rv"><div class="rv-h"><h2>RDV & règlements</h2><small>Bilans, appels, retours vidéo et règlements de tes athlètes</small></div>' +
      '<div class="rv-kpi"><div><b class="' + (late.length ? 'red' : '') + '">' + late.length + '</b><span>En retard</span></div><div><b>' + todayE.length + '</b><span>Aujourd’hui</span></div><div><b>' + D.vid.length + '</b><span>Vidéos à voir</span></div><div><b class="' + (unpaid.length ? 'red' : '') + '">' + unpaid.length + '</b><span>À régler · ' + esc(mm) + '</span></div></div>';
    if (late.length) h += sec('En retard', late, true);
    h += sec('Aujourd’hui', todayE) + sec('14 prochains jours', next);
    h += '<div class="rv-g">Retours vidéo à voir</div>' + (D.vid.length ? D.vid.map(function (v) {
      return '<div class="rv-it"><span class="ck" style="display:flex;align-items:center;justify-content:center;border-color:var(--accent);color:var(--accent)">▶</span><div class="tx"><b>' + esc(first(D.names[v.athlete_id])) + (v.session_title ? ' · ' + esc(v.session_title) : '') + '</b><small>' + fmt(v.date) + ' · nouvelle' + '</small></div><button type="button" class="nm" data-vid="' + v.id + '">Voir ›</button></div>';
    }).join('') : '<div class="rv-empty">Aucune vidéo en attente.</div>');
    if (D.overdue && D.overdue.length) h += '<div class="rv-g red">Règlements en retard · ' + D.overdue.length + '</div><div class="rv-pay">' + D.overdue.map(function (x) {
      return '<button type="button" class="late" data-od="' + x.athlete_id + '|' + x.month + '">' + esc(D.names[x.athlete_id] || '—') + ' · ' + esc(MOISL[+x.month.slice(5) - 1] || '') + ' ' + x.month.slice(2, 4) + '</button>';
    }).join('') + '</div><p class="scy-hint" style="color:var(--muted);font-size:12px">Touche pour marquer ce mois réglé : il disparaît de la liste.</p>';
    h += '<div class="rv-g">Règlements · ' + esc(mm) + ' (athlètes en cycle)</div>' + (D.ids.length ? '<div class="rv-pay">' + D.ids.map(function (i) {
      return '<button type="button" data-pay="' + i + '" class="' + (paid[i] ? 'ok' : '') + '" aria-pressed="' + (paid[i] ? 'true' : 'false') + '">' + (paid[i] ? '✓ ' : '') + esc(D.names[i] || '—') + '</button>';
    }).join('') + '</div><p class="scy-hint" style="color:var(--muted);font-size:12px">Touche un nom pour marquer le mois réglé.</p>' : '<div class="rv-empty">Aucun athlète en cycle ce mois-ci.</div>');
    p.innerHTML = h + '</div>';
    p.querySelectorAll('[data-done]').forEach(function (b) { b.onclick = async function () { await sb.from('followup_events').update({ done_at: new Date().toISOString() }).eq('id', b.dataset.done); D.ev = D.ev.filter(function (e) { return e.id !== b.dataset.done; }); gPaint(); }; });
    p.querySelectorAll('[data-ath]').forEach(function (b) { b.onclick = function () { openAth(b.dataset.ath); }; });
    p.querySelectorAll('[data-vid]').forEach(function (b) { b.onclick = function () {
      var id = b.dataset.vid;
      if (window.openSessionVideo) window.openSessionVideo(id, gLoad);
      // ouverte = vue : elle sort tout de suite de « Retours vidéo à voir »
      if (G.data && G.data.vid) { G.data.vid = G.data.vid.filter(function (v) { return v.id !== id; }); setTimeout(gPaint, 300); }
    }; });
    p.querySelectorAll('[data-pay]').forEach(function (b) {
      b.onclick = async function () {
        var i = b.dataset.pay, isPaid = b.classList.contains('ok');
        var r = await sb.from('athlete_payments').upsert({ athlete_id: i, month: D.mk, paid_at: isPaid ? null : new Date().toISOString(), updated_by: uid() });
        if (r.error) return toast('❌ ' + r.error.message);
        D.pay = D.pay.filter(function (x) { return x.athlete_id !== i; }).concat([{ athlete_id: i, month: D.mk, paid_at: isPaid ? null : 'x' }]); gPaint();
      };
    });
  }
  /* ---------- Mes options (par coach) ---------- */
  var OPTS = [
    ['suivi_cycle', 'Suivi du cycle', 'Annotations, bilans, appels et règlements dans l’espace perso.'],
    ['retours_video', 'Retours vidéo', 'Tes athlètes peuvent envoyer une vidéo sous leurs séances perso.'],
    ['recap_matin', 'Récap forme du matin (9 h)', 'Qui a rempli sa forme, qui est à surveiller.'],
    ['recap_soir', 'Récap du soir (21 h)', 'Charges / scores manquants et récap du jour.'],
    ['rappels_athletes', 'Relancer mes athlètes (21 h)', 'Notification aux athlètes qui n’ont pas rempli leur charge ou leur score.'],
    ['auto_publish', 'Publication auto le samedi 12 h', 'La semaine suivante de tes suivis devient visible le samedi midi.']
  ];
  function optionsHtml() {
    var o = OPT[uid()] || {};
    return '<div class="rv-g">Mes options</div><div class="rv-opts">' + OPTS.map(function (x) {
      return '<label class="rv-opt"><span><b>' + x[1] + '</b><small>' + x[2] + '</small></span><input type="checkbox" class="scy-sw" data-opt="' + x[0] + '"' + (o[x[0]] ? ' checked' : '') + '></label>';
    }).join('') + '</div><p class="rv-empty" style="margin-top:6px">Les rappels de rendez-vous à l’athlète se règlent dans le suivi de chaque cycle (« Prévenir l’athlète »).</p>' +
      '<div class="rv-g">Agenda</div><div class="rv-opts rv-cal"><p><b>Tes rendez-vous dans Google Agenda</b><small>Bilans, appels et rendez-vous ponctuels de tous tes athlètes, mis à jour automatiquement (Google rafraîchit quelques fois par jour). Marche aussi avec l’agenda de l’iPhone et Outlook.</small></p>' +
      '<div class="rv-cal-act"><button type="button" class="scy-btn pri" id="rv-cal-g">Ajouter à Google Agenda</button><button type="button" class="scy-btn" id="rv-cal-copy">Copier le lien</button><button type="button" class="scy-btn" id="rv-cal-new">Nouveau lien</button></div>' +
      '<small class="rv-cal-hint">Le lien est personnel : ne le partage pas. « Nouveau lien » coupe l’ancien.</small></div>';
  }
  async function calUrl(rotate) {
    var r = await sb.rpc('my_calendar_token', { p_rotate: !!rotate });
    if (r.error || !r.data) { toast('❌ ' + ((r.error && r.error.message) || 'lien indisponible')); return null; }
    return location.origin + '/agenda/' + r.data + '.ics';
  }
  function bindOptions(p) {
    css();
    var g = p.querySelector('#rv-cal-g');
    if (g) g.onclick = async function () {
      var u = await calUrl(); if (!u) return;
      window.open('https://calendar.google.com/calendar/render?cid=' + encodeURIComponent(u.replace(/^https?:/, 'webcal:')), '_blank', 'noopener');
    };
    var cp = p.querySelector('#rv-cal-copy');
    if (cp) cp.onclick = async function () {
      var u = await calUrl(); if (!u) return;
      try { await navigator.clipboard.writeText(u); toast('✅ Lien copié : colle-le dans Google Agenda › Autres agendas › À partir de l’URL'); }
      catch (e) { if (window.udtPrompt) window.udtPrompt('Lien de ton agenda', u); else prompt('Lien de ton agenda', u); }
    };
    var nw = p.querySelector('#rv-cal-new');
    if (nw) nw.onclick = async function () {
      var ok = window.udtConfirm ? await window.udtConfirm('Créer un nouveau lien ? L’ancien ne fonctionnera plus, il faudra réabonner ton agenda.') : confirm('Créer un nouveau lien ? L’ancien ne fonctionnera plus.');
      if (!ok) return;
      var u = await calUrl(true); if (u) toast('✅ Nouveau lien créé. Réabonne ton agenda avec « Ajouter à Google Agenda ».');
    };
    p.querySelectorAll('[data-opt]').forEach(function (i) {
      i.onchange = async function () {
        var patch = {}; patch[i.dataset.opt] = i.checked; patch.updated_at = new Date().toISOString();
        var r = await sb.from('coach_options').update(patch).eq('coach_id', uid());
        if (r.error) { i.checked = !i.checked; return toast('❌ ' + r.error.message); }
        OPT[uid()] = Object.assign({}, OPT[uid()], patch);
        toast(i.checked ? '✅ Activé' : 'Désactivé');
      };
    });
  }
  // « Mes options » + Agenda : en tête de l'onglet Configuration des suivis
  async function ensureCfg() {
    var cp = document.getElementById('admin-anv-suivicfg'); if (!cp || !isAdm()) return;
    var o = await opt(uid()); if (!o.coach_id) return;
    var box = document.getElementById('rv-cfg-opts');
    if (!box) {
      if (!document.getElementById('rv-css')) { var st = document.createElement('style'); st.id = 'rv-css'; st.textContent = GCSS; document.head.appendChild(st); }
      box = document.createElement('div'); box.id = 'rv-cfg-opts'; box.style.marginBottom = '8px';
      box.innerHTML = '<div class="rv" style="padding-bottom:10px"><div class="rv-h"><h2>Configuration des suivis</h2><small>Tes options de coach : récaps, rappels, retours vidéo, agenda</small></div>' + optionsHtml() + '</div>';
      cp.insertBefore(box, cp.firstChild);
      bindOptions(box);
    }
  }
  function openAth(id) {
    var pb = Array.prototype.find.call(document.querySelectorAll('.admin-tab-btn'), function (x) { return (x.getAttribute('onclick') || '').indexOf("adminTab('perso'") !== -1; });
    if (pb) pb.click();
    S.open = true;
    setTimeout(function () { if (typeof openPersoFiche === 'function') openPersoFiche(id); }, 200);
  }
  async function ensureTab() {
    var page = document.getElementById('page-admin'); if (!page || !isAdm()) return;
    var bar = page.querySelector('.admin-tabs'); if (!bar) return;
    var o = await opt(uid());
    var b = document.getElementById(BTN_ID);
    if (!b) {
      if (!document.getElementById('rv-css')) { var s = document.createElement('style'); s.id = 'rv-css'; s.textContent = GCSS; document.head.appendChild(s); }
      b = document.createElement('button');
      b.type = 'button'; b.className = 'admin-tab-btn'; b.id = BTN_ID; b.textContent = 'RDV & règlements';
      b.addEventListener('click', function () {
        document.querySelectorAll('.admin-tab-btn').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('#page-admin .admin-panel').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active'); panel().classList.add('active');
        gLoad();
      });
      bar.appendChild(b);
    }
    var show = !!o.coach_id; // accès donné par Upside (ligne coach_options)
    if ((b.style.display === 'none') === show) b.style.display = show ? '' : 'none';
    if (!panel()) { var p = document.createElement('div'); p.className = 'admin-panel'; p.id = PANEL_ID; page.appendChild(p); }
  }
  window.openRendezVous = function () {
    var tries = 0;
    (function wait() {
      var b = document.getElementById(BTN_ID);
      if (isAdm() && b && b.style.display !== 'none') { if (typeof goPage === 'function') goPage('admin'); setTimeout(function () { b.click(); }, 300); return; }
      if (++tries < 40) setTimeout(wait, 500);
    })();
  };

  function init() {
    watch();
    setInterval(function () { if (uid()) { ensureTab(); ensureCfg().catch(function () {}); } }, 1500);
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('admin') === 'rdv') {
        q.delete('admin'); var s = q.toString();
        history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
        window.openRendezVous();
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
