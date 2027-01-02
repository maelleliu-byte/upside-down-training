/* ============================================================================
 * partage-seance.js — « Partager » une séance en sticker façon Strava
 * ----------------------------------------------------------------------------
 * Bouton « Partager » sur chaque carte séance (à côté du classement). Il ouvre
 * un panneau avec plusieurs présentations, toutes en PNG SANS FOND (à poser sur
 * une photo ou une vidéo en story) :
 *   1. Récap       : le score mis en forme (allures, charges, watts, rounds…)
 *   2. Séance      : la séance prescrite seule
 *   3. Séance + score
 *   4. Courbe FC   : si un fichier de montre (.fit, .gpx, .tcx) est ajouté :
 *                    courbe de fréquence cardiaque + intervalles sans les repos
 * Le rendu passe par udtZonesExport.sticker (zones-export.js), charte UDT.
 * Le fichier de montre est lu dans le téléphone, il n'est pas envoyé ni stocké.
 * ========================================================================== */
(function () {
  'use strict';
  if (window.__patchBound_partageSeance) return;
  window.__patchBound_partageSeance = true;

  function esc(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  function me() { return (typeof currentUser !== 'undefined' && currentUser) ? currentUser : null; }
  function fr(n, d) { if (n == null || isNaN(n)) return ''; var s = (d != null ? Number(n).toFixed(d) : String(Math.round(n * 10) / 10)); return s.replace('.', ','); }
  function mmss(sec) { sec = Math.round(sec); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); }
  function dateFr(iso) { if (!iso) return ''; var d = new Date(iso + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', ''); }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function avg(a) { return a.length ? sum(a) / a.length : 0; }

  var TYPE_SUR = { run: 'Course à pied', engine: 'Engine', strength: 'Force', weightlifting: 'Weightlifting', wod: 'WOD', bodybuilding: 'Renfo', renforcement: 'Renfo', gymnastics: 'Gymnastics', skill: 'Skill', mobility: 'Mobilité' };

  /* ---------- séance prescrite : HTML → lignes ---------- */
  function decode(s) { var t = document.createElement('textarea'); t.innerHTML = s; return t.value; }
  function cleanRefs(s) {
    return s.replace(/(\d+(?:[.,]\d+)?)\s*%\s*\|([^|]*)\|([^|]*)\|(?:([^|%a-z]*)\|)?/g, function (_, p, a, b, c) {
      var all = (a + ' ' + b + ' ' + (c || '')).toUpperCase(), tag = /VITESSE CRITIQUE/.test(all) ? 'VC' : /PUISSANCE CRITIQUE/.test(all) ? 'PC' : /1RM/.test(all) ? '1RM' : '';
      return p + ' %' + (tag ? ' ' + tag : '');
    }).replace(/\s*\/\/\s*/g, ' · ').replace(/\s+/g, ' ').trim();
  }
  function parseContent(html) {
    var secs = [], cur = { name: '', lines: [] };
    String(html || '').split(/<br\s*\/?>|\n/i).forEach(function (raw) {
      var r = raw.trim(); if (!r) return;
      var txt = cleanRefs(decode(r.replace(/<[^>]+>/g, ' ')));
      if (!txt) return;
      if (/^_{3,}$/.test(txt)) { if (cur.lines.length || cur.name) secs.push(cur); cur = { name: '', lines: [] }; return; }
      if (/^_{3,}/.test(txt)) return;
      var isTitle = /^<b>\s*<i>/i.test(r) || /^<i>\s*<b>/i.test(r), isCue = !isTitle && /^<i>/i.test(r);
      if (isTitle && !cur.lines.length && !cur.name) { cur.name = txt; return; }
      if (isCue) return; // conseils du coach : pas sur le sticker
      cur.lines.push(txt);
    });
    if (cur.lines.length || cur.name) secs.push(cur);
    return secs;
  }
  var RX_FMT = /^(\d+\s*(SETS?|ROUNDS?|RFT|TOURS?)\b|AMRAP|EMOM|E\d+MOM|EVERY|FOR TIME|TABATA|CUMULER|CHIPPER|\d+:\d+\s+(TO FIND|AMRAP|EMOM|FOR)|REST\b|DEATH BY)/i;
  var RX_TGT = /^(FROM|START AT|À|A)\s|^\d+(?:[.,]\d+)?\s*%|^RPE\b|^@/i;
  function isCueText(t) { var low = (t.match(/[a-zàâçéèêëîïôûù]/g) || []).length, up = (t.match(/[A-ZÀÂÇÉÈÊËÎÏÔÛÙ]/g) || []).length; return t.length > 34 && low > up * 1.5 && !/^\d/.test(t); }
  function shortTgt(t) {
    var m = t.match(/^(?:FROM\s+)?(\d+(?:[.,]\d+)?)\s*%\s*(VC|PC|1RM)?\s+TO\s+(\d+(?:[.,]\d+)?)\s*%\s*(VC|PC|1RM)?/i);
    if (m) return m[1] + '→' + m[3] + ' % ' + (m[4] || m[2] || '');
    return t.replace(/^START AT\s+/i, '').replace(/\s+or\s+/i, ' · ').replace(/\s*\/\s*/g, '/').trim();
  }
  function seanceLines(secs, max) {
    var items = [], n = 0;
    mainSections(secs).forEach(function (s) {
      var sec = s.name || '', fmt = '';
      s.lines.forEach(function (l) {
        if (n >= max) return;
        if (isCueText(l)) return;
        if (/^\d+\.\s+[A-ZÀ-Ü]/.test(l) && l.length < 40) { sec = l.replace(/^\d+\.\s+/, ''); return; }
        if (RX_FMT.test(l) && l.length < 60) { fmt = fmt ? fmt + ' · ' + l : l; return; }
        if (RX_TGT.test(l) && items.length) { var last = items[items.length - 1]; last.b = last.b ? last.b + ' · ' + shortTgt(l) : shortTgt(l); return; }
        var m = l.match(/^(.*?)\s+((?:\d+(?:[.,]\d+)?\s*%\s*(?:VC|PC|1RM)?(?:\s*\/\s*\d+(?:[.,]\d+)?\s*%\s*(?:VC|PC|1RM)?)?)|(?:RPE\s*[\d\-\/,]+))$/i);
        items.push({ sec: sec, fmt: fmt, t: m && m[1] ? m[1] : l, b: m && m[1] ? m[2] : '' }); sec = ''; fmt = ''; n++;
      });
    });
    return items;
  }
  function mainSections(secs) {
    var skip = /^(WARM ?UP|ÉCHAUFFEMENT|ECHAUFFEMENT|MOBILIT|RECUP|RÉCUP|COOL ?DOWN|RETOUR AU CALME|INFORMATIONS)/i;
    var m = secs.filter(function (s) { return !skip.test(s.name || ''); });
    return m.length ? m : secs;
  }
  function distancesOf(secs) {
    var out = [];
    mainSections(secs).forEach(function (s) { s.lines.forEach(function (l) {
      var m = l.match(/^(?:\d+\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(m|km)\b/i);
      if (m) out.push(m[1].replace('.', ',') + ' ' + m[2].toLowerCase());
    }); });
    return out;
  }

  /* ---------- données ---------- */
  async function loadData(sid, aid) {
    var u0 = me(); if (!u0) throw new Error('Connecte-toi pour partager');
    var u = { id: aid || u0.id };
    var s = null, perso = true;
    var r = await sb.from('personal_sessions').select('id,date,title,type,score_type,content,source_block_id,athlete_id').eq('id', sid).maybeSingle();
    s = r.data;
    if (!s) { perso = false; r = await sb.from('sessions').select('id,date,title,type,score_type,content,programme_id').eq('id', sid).maybeSingle(); s = r.data; }
    if (!s) throw new Error('Séance introuvable');
    var ids = [s.id]; if (s.source_block_id) ids.push(s.source_block_id);
    var sc = (await sb.from('wod_scores').select('score_text,score_value,score_type,sets_data,level,rpe,done_at,created_at').eq('athlete_id', u.id).in('session_id', ids).order('created_at', { ascending: false }).limit(1)).data;
    var load = null;
    try {
      var q = sb.from('training_load_blocks').select('rpe,minutes').eq('athlete_id', u.id);
      q = perso ? q.or('personal_session_id.eq.' + s.id + (s.source_block_id ? ',session_id.eq.' + s.source_block_id : '')) : q.eq('session_id', s.id);
      var L = (await q).data || [];
      if (L.length) load = { rpe: Math.max.apply(null, L.map(function (x) { return +x.rpe || 0; })), min: sum(L.map(function (x) { return +x.minutes || 0; })) };
    } catch (e) {}
    var vbt = null;
    try {
      var keys = [s.id].concat(s.source_block_id ? [s.source_block_id] : []).map(function (k) { return 's-x' + String(k).replace(/-/g, ''); });
      var vr = (await sb.from('vbt_journal').select('doc_key,data').eq('user_id', u.id).in('doc_key', keys)).data || [];
      if (vr[0]) vbt = typeof vr[0].data === 'string' ? JSON.parse(vr[0].data) : vr[0].data;
    } catch (e) {}
    var prog = '';
    if (!perso && s.programme_id) { try { prog = ((await sb.from('programmes').select('name').eq('id', s.programme_id).maybeSingle()).data || {}).name || ''; } catch (e) {} }
    var sets = null; try { sets = sc && sc[0] && sc[0].sets_data ? (typeof sc[0].sets_data === 'string' ? JSON.parse(sc[0].sets_data) : sc[0].sets_data) : null; } catch (e) {}
    return { s: s, perso: perso, prog: prog, vbt: vbt, score: sc && sc[0] ? Object.assign({}, sc[0], { sets: Array.isArray(sets) ? sets : null }) : null, load: load, secs: parseContent(s.content) };
  }
  function titleParts(D) {
    var t = String(D.s.title || ''), wk = (t.match(/\bWEEK\s*(\d+\s*\/\s*\d+)/i) || [])[1];
    t = t.replace(/\s*[-–·|]*\s*\bWEEK\s*\d+\s*\/\s*\d+/i, '').replace(/\s*\|\|\s*/g, ' · ').trim();
    var sur = D.prog && !/^__/.test(D.prog) ? D.prog : (TYPE_SUR[D.s.type] || D.s.type || '');
    var foot = dateFr((D.score && D.score.done_at) || D.s.date) + (wk ? ' · SEMAINE ' + wk.replace(/\s/g, '') : '');
    return { title: t, sur: sur, foot: foot };
  }
  function head(D) { var p = titleParts(D); return { t: 'head', sur: String(p.sur).toUpperCase() === String(p.title).toUpperCase() ? '' : p.sur, title: p.title }; }
  function foot(D) { return { t: 'foot', text: titleParts(D).foot }; }
  function loadStats(D, arr) {
    arr = arr || [];
    if (D.load && D.load.min) arr.push({ v: String(D.load.min), u: 'MIN', l: 'Durée' });
    var rpe = (D.load && D.load.rpe) || (D.score && D.score.rpe);
    if (rpe) arr.push({ v: fr(rpe), l: 'RPE séance' });
    return arr.slice(0, 4);
  }
  function lvl(sc) { var m = { rx: 'RX', intermediate: 'INTER', scaled: 'SCALED', foundation: 'FOUNDATION' }; return sc && sc.level ? m[sc.level] || '' : ''; }

  /* ---------- VBT : charge + vitesse (Journal VBT de la séance) ---------- */
  function vbtSets(D) {
    var out = []; if (!D.vbt || !D.vbt.blocks) return out;
    D.vbt.blocks.forEach(function (b) { (b.sets || []).forEach(function (st) {
      var v = (st.v || []).map(Number).filter(function (x) { return x > 0; });
      if (v.length && +st.load > 0) out.push({ load: +st.load, reps: +st.reps || v.length, v: v, rpe: +st.rpe || 0, vmin: b.vmin, mv: b.mv });
    }); });
    return out;
  }
  function vbtBlocks(D, S) {
    var all = [].concat.apply([], S.map(function (x) { return x.v; })), best = Math.max.apply(null, all), mean = avg(all);
    var top = Math.max.apply(null, S.map(function (x) { return x.load; })), lo = Math.min.apply(null, S.map(function (x) { return x.load; }));
    var vmin = S[0].vmin, tgt = vmin ? all.filter(function (v) { return v >= vmin; }).length : 0;
    var B = [{ t: 'hero', v: fr(mean, 2), u: 'M/S', l: 'Vitesse moyenne · ' + all.length + ' reps' }];
    var st = [{ v: fr(top), u: 'KG', l: 'Charge max' }, { v: fr(best, 2), u: 'M/S', l: 'Meilleure rep' }];
    if (vmin) st.push({ v: tgt + '/' + all.length, l: 'Reps ≥ ' + fr(vmin, 2) });
    B.push({ t: 'stats', items: loadStats(D, st) });
    var base = lo * .7;
    B.push({ t: 'hbars', title: 'Charge par série', items: S.slice(0, 10).map(function (x, i) { return { k: 'S' + (i + 1), w: (x.load - base) / (top - base || 1), v: x.reps + ' × ' + fr(x.load), sub: 'kg', top: x.load === top }; }) });
    var vlo = Math.min.apply(null, all) * .8;
    B.push({ t: 'cols', title: 'Vitesse par rep (m/s)', h: 170, groups: S.slice(0, 10).map(function (x, i) { return { label: 'S' + (i + 1), items: x.v.map(function (v) { return { h: (v - vlo) / (best - vlo || 1), v: fr(v, 2), top: v === best }; }) }; }) });
    if (S.filter(function (x) { return x.rpe > 0; }).length >= 2) B.push(rpeCols([{ label: '', vals: S.slice(0, 10).map(function (x) { return x.rpe; }) }]));
    return B;
  }

  /* ---------- récap du score ---------- */
  function rpeCols(groups) { // petit graphique du RPE (teal), une colonne par série / répétition
    return { t: 'cols', title: 'RPE', h: 120, color: 'accent', groups: groups.map(function (g) { return { label: g.label, items: g.vals.map(function (v) { return { h: v / 10, v: v ? fr(v) : '' }; }) }; }) };
  }
  function recapBlocks(D) {
    var sc = D.score, B = [head(D)];
    var vb = vbtSets(D);
    if (vb.length) return B.concat(vbtBlocks(D, vb), [foot(D)]);
    if (!sc) { B.push({ t: 'text', lines: ['Pas encore de score sur cette séance.'], mut: true }); B.push(foot(D)); return B; }
    var S = sc.sets || [];
    var iv = S.filter(function (x) { return x && x.value != null && x.kind !== 'str' && !x.label && (x.serie != null || x.unit); }).map(function (x) { return x.serie != null ? x : Object.assign({}, x, { serie: 1 }); });
    var str = S.filter(function (x) { return x && x.kind === 'str' && x.value != null; });
    var parts = S.filter(function (x) { return x && x.label && x.part != null && x.value != null && x.kind !== 'str'; });
    if (iv.length) {
      var unit = iv[0].unit || '', isPace = /\/km|\/500|\/100/.test(unit), vals = iv.map(function (x) { return +x.value; });
      var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), a = avg(vals), rpes = iv.map(function (x) { return +x.rpe; }).filter(function (x) { return x > 0; });
      var fmt = function (v) { return isPace ? mmss(v) : fr(v); };
      var h = function (v) { return mx === mn ? .8 : isPace ? .35 + .65 * (mx - v) / (mx - mn) : .35 + .65 * (v - mn) / (mx - mn); };
      B.push({ t: 'hero', v: isPace ? fmt(a) : String(Math.round(a)), u: unit.replace('/', '/ ').toUpperCase().replace('/ ', '/'), l: 'Moyenne sur ' + iv.length + ' répétitions' });
      var st = [{ v: String(iv.length), l: 'Répétitions' }];
      if (!isPace && unit === 'W') st.push({ v: '±' + Math.round((mx - mn) / 2), u: 'W', l: 'Écart' });
      if (isPace) st.push({ v: mmss(mn), u: unit.toUpperCase(), l: 'Plus rapide' });
      if (rpes.length) st.push({ v: fr(avg(rpes), 1), l: 'RPE moyen' });
      B.push({ t: 'stats', items: loadStats(D, st) });
      var series = {}; iv.forEach(function (x) { (series[x.serie] = series[x.serie] || []).push(x); });
      var keys = Object.keys(series).sort(function (p, q) { return p - q; }), perSerie = series[keys[0]].length, dists = distancesOf(D.secs);
      if (isPace && iv.length <= 20) {
        // une barre par répétition : plus elle est longue, plus c'était rapide
        var hb = [];
        keys.forEach(function (k, ki) { series[k].forEach(function (x, j) {
          var dl = perSerie === dists.length ? dists[j] : (dists.length === 1 ? dists[0] : '');
          hb.push({ k: j ? '' : 'S' + k, gap: ki > 0 && j === 0, w: Math.max(.2, 1 - (x.value - mn) / mn * 2.5), v: fmt(+x.value), sub: dl, top: +x.value === mn });
        }); });
        B.push({ t: 'hbars', title: 'Allure par répétition', items: hb });
      } else {
        B.push({ t: 'cols', groups: keys.map(function (k) { return { label: keys.length > 1 ? 'Série ' + k : '', items: series[k].map(function (x) { return { h: h(+x.value), v: fmt(+x.value), top: mx !== mn && +x.value === (isPace ? mn : mx) }; }) }; }) });
      }
      if (rpes.length >= 2) B.push(rpeCols(keys.map(function (k) { return { label: keys.length > 1 ? 'Série ' + k : '', vals: series[k].map(function (x) { return +x.rpe || 0; }) }; })));
    } else if (str.length) {
      var top = str.reduce(function (p, q) { return +q.value >= +p.value ? q : p; }), lo = Math.min.apply(null, str.map(function (x) { return +x.value; }));
      var ton = sum(str.map(function (x) { return (+x.reps || 1) * +x.value; })), reps = sum(str.map(function (x) { return +x.reps || 1; }));
      B.push({ t: 'hero', v: fr(top.value), u: (top.unit || 'kg').toUpperCase(), l: 'Top set · ' + (top.reps || 1) + ' rep' + ((top.reps || 1) > 1 ? 's' : '') + (top.rpe ? ' · RPE ' + fr(top.rpe) : '') });
      B.push({ t: 'stats', items: loadStats(D, [{ v: fr(ton), u: 'KG', l: 'Tonnage' }, { v: String(reps), l: 'Reps' }]) });
      var base = lo * .7;
      B.push({ t: 'hbars', title: 'Charge par série', items: str.slice(0, 10).map(function (x, i) { return { k: 'S' + (i + 1), w: (+x.value - base) / (+top.value - base || 1), v: (x.reps || 1) + ' × ' + fr(x.value), sub: 'kg', top: x === top }; }) });
      if (str.filter(function (x) { return +x.rpe > 0; }).length >= 2) B.push(rpeCols([{ label: '', vals: str.slice(0, 10).map(function (x) { return +x.rpe || 0; }) }]));
    } else if (parts.length) {
      var groups = [], byL = {};
      parts.forEach(function (x) { if (!byL[x.part]) { byL[x.part] = { label: x.label, items: [] }; groups.push(byL[x.part]); } byL[x.part].items.push(+x.value); });
      var heavy = /FORCE|PULL|DEADLIFT|DL\b|SQUAT$/i, main = groups.filter(function (g) { return !heavy.test(g.label); });
      var pool = (main.length ? main : groups), best = Math.max.apply(null, [].concat.apply([], pool.map(function (g) { return g.items; })).filter(function (v) { return v > 0; }));
      var mxAll = Math.max.apply(null, [].concat.apply([], groups.map(function (g) { return g.items; })));
      var bestLab = (pool.filter(function (g) { return g.items.indexOf(best) >= 0; })[0] || {}).label || '';
      B.push({ t: 'hero', v: fr(best), u: 'KG', l: 'Meilleur ' + bestLab.toLowerCase() });
      B.push({ t: 'stats', items: loadStats(D, [{ v: String(parts.length), l: 'Séries' }]) });
      B.push({ t: 'cols', groups: groups.map(function (g) { return { label: g.label, items: g.items.filter(function (v) { return v > 0; }).map(function (v) { return { h: v / mxAll, v: fr(v), top: v === best && pool.indexOf(g) >= 0 }; }) }; }) });
    } else {
      var txt = String(sc.score_text || '').trim(), multi = txt.split(/\s*\|\s*/).filter(Boolean);
      var tp = sc.score_type || D.s.score_type || '';
      if (multi.length > 1 && multi.every(function (x) { return /^[\d.,:]+$/.test(x); })) {
        var nums = multi.map(function (x) { return parseFloat(x.replace(',', '.')); }), mxn = Math.max.apply(null, nums);
        B.push({ t: 'hero', v: fr(sum(nums)), l: 'Total' + (lvl(sc) ? ' · ' + lvl(sc) : '') });
        B.push({ t: 'stats', items: loadStats(D, [{ v: String(multi.length), l: 'Rounds' }, { v: fr(mxn), l: 'Meilleur' }]) });
        B.push({ t: 'cols', groups: [{ label: '', items: nums.map(function (v) { return { h: v / mxn, v: fr(v), top: v === mxn }; }) }] });
      } else if (/^(time|rounds|reps|weight|distance|calories|watt|pace)$/.test(tp) && txt.length <= 18) {
        var lab = { time: 'Temps', rounds: 'Rounds + reps', reps: 'Reps', weight: 'Charge', distance: 'Distance', calories: 'Calories', watt: 'Puissance', pace: 'Allure' }[tp];
        var mU = txt.match(/^([\d\s+:.,]+?)\s*(kg|m|km|cal|w|\/km)?$/i);
        B.push({ t: 'hero', v: mU ? mU[1].trim() : txt, u: mU && mU[2] ? mU[2].toUpperCase() : '', l: lab + (D.s.type === 'wod' && lvl(sc) ? ' · ' + lvl(sc) : '') });
        var stt = loadStats(D, []); if (stt.length) B.push({ t: 'stats', items: stt });
      } else {
        var stt2 = loadStats(D, []); if (stt2.length) B.push({ t: 'stats', items: stt2 });
        B.push({ t: 'text', big: true, lines: txt.split(/\n+/).slice(0, 6) });
      }
    }
    B.push(foot(D));
    return B;
  }
  function scoreLine(D) {
    var r = recapBlocks(D), h = r.filter(function (b) { return b.t === 'hero'; })[0], st = r.filter(function (b) { return b.t === 'stats'; })[0];
    var raw = String(D.score.score_text || '').trim(), parts = raw.split(/\s*\|\s*/).filter(Boolean);
    var v = (!(D.score.sets && D.score.sets.length) && parts.length > 1 && parts.length <= 6 && parts.every(function (x) { return x.length <= 8; })) ? parts.join(' · ')
      : h ? h.v + (h.u ? ' ' + h.u : '') : raw.split('\n')[0].slice(0, 40);
    var det = []; if (D.s.type === 'wod' && lvl(D.score)) det.push(lvl(D.score));
    if (D.load && D.load.min) det.push(D.load.min + ' min');
    var rpe = (D.load && D.load.rpe) || D.score.rpe; if (rpe) det.push('RPE ' + fr(rpe));
    return { t: 'scoreline', l: 'Mon score', v: v, d: det.join(' · ') };
  }
  /* WOD : lecture fine du contenu (format, sets, reps, charges) pour la mise en page « affiche » */
  function wodParse(html) {
    var out = { fmt: '', sub: '', groups: [] }, cur = null, pre = [];
    String(html || '').split(/<br\s*\/?>|\n/i).forEach(function (raw) {
      var r = raw.trim(); if (!r) return;
      var txt = cleanRefs(decode(r.replace(/<[^>]+>/g, ' '))); if (!txt || /^_{3,}/.test(txt)) return;
      var title = /^<b>\s*<i>|^<i>\s*<b>/i.test(r), cue = !title && /^<i>/i.test(r);
      if (cue || isCueText(txt)) return;
      if (/^(SET|ROUND|PART(IE)?|BLOC|BLOCK)\s*\d+\.?$/i.test(txt) || (title && txt.length < 30 && !RX_FMT.test(txt))) { cur = { label: txt.replace(/\.$/, ''), fmt: '', items: [] }; out.groups.push(cur); return; }
      if (RX_FMT.test(txt) && txt.length < 60) {
        if (cur && cur.items.length === 0) cur.fmt = txt; else if (!cur && !out.fmt) out.fmt = txt; else if (!cur) out.sub = out.sub ? out.sub + ' · ' + txt : txt; else cur = (out.groups.push(cur = { label: '', fmt: txt, items: [] }), cur);
        return;
      }
      var m = txt.match(/^((?:\d+(?:[.,]\d+)?(?:\/\d+)?\s*(?:x\s*)?(?:CAL|M|KM|REPS?|\")?|MAX(?:\s+REPS?)?|\d+:\d+))\s+(.+)$/i), it;
      if (m) it = { r: m[1].trim(), t: m[2] }; else it = { r: '', t: txt };
      var w = it.t.match(/^(.*?)\s+(@?\s*\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)?\s*(?:kg|lb|%.*)?|\d+\s*%\s*(?:1RM|VC|PC))$/i);
      if (w && /[A-Z]/i.test(w[1])) { it.t = w[1]; it.w = w[2].trim() + (/kg|lb|%/i.test(w[2]) ? '' : ' kg'); }
      if (!cur) { cur = { label: '', fmt: '', items: [] }; out.groups.push(cur); }
      cur.items.push(it);
    });
    // format principal : « 3 SETS 4:00 ON / 2:00 OFF » → titre « 4:00 ON / 2:00 OFF » + sous-titre « 3 SETS »
    var mm = out.fmt.match(/^(\d+\s*(?:SETS?|ROUNDS?|TOURS?))\s+(.+)$/i);
    if (mm) { out.fmt = mm[2]; out.sub = mm[1] + (out.sub ? ' · ' + out.sub : ''); }
    out.groups = out.groups.filter(function (g) { return g.items.length; }).slice(0, 6);
    out.groups.forEach(function (g) { g.items = g.items.slice(0, 8); });
    return out;
  }
  function seanceBlocks(D, withScore) {
    if (D.s.type === 'wod') {
      var wp = wodParse(D.s.content);
      if (wp.groups.length) {
        var W0 = [head(D), { t: 'wod', fmt: wp.fmt, sub: wp.sub, groups: wp.groups }];
        if (withScore && D.score) W0.push(scoreLine(D));
        W0.push(foot(D)); return W0;
      }
    }
    var B = [head(D)], items = seanceLines(D.secs, 12);
    if (items.length) B.push({ t: 'lines', big: true, items: items });
    if (withScore && D.score) B.push(scoreLine(D));
    B.push(foot(D));
    return B;
  }

  // Séance + récap : la séance prescrite, puis ce qui s'est passé (graphiques), sans le score en gros
  function seanceRecapBlocks(D, W) {
    var body = seanceBlocks(D, false).filter(function (b) { return b.t !== 'foot'; });
    var g = recapBlocks(D).filter(function (b) { return b.t === 'hbars' || b.t === 'cols' || b.t === 'rows'; });
    if (W) { var ln = fcBlocks(D, W).filter(function (b) { return b.t === 'line'; }); g = ln.concat(g); }
    return body.concat(g, [foot(D)]);
  }

  /* ---------- styles de récap : 1 barres · 2 lignes (tableau) · 3 courbe à points ---------- */
  function stretch(groups) { // étire les hauteurs pour que la courbe se lise (min → bas, max → haut)
    var all = [].concat.apply([], groups.map(function (g) { return g.items.map(function (x) { return x.h; }); })), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    return groups.map(function (g) { return Object.assign({}, g, { items: g.items.map(function (x) { return Object.assign({}, x, { h: hi === lo ? .5 : .12 + .76 * (x.h - lo) / (hi - lo) }); }) }); });
  }
  function applyStyle(B, st) {
    if (!st || st === 1) return B;
    var out = [];
    for (var bi = 0; bi < B.length; bi++) {
      var b = B[bi];
      if (b.t === 'hbars') {
        var its = b.items || [], pair = its.some(function (x) { return !x.k; });
        var nxt = B[bi + 1], rpe = nxt && nxt.t === 'cols' && nxt.title === 'RPE' ? [].concat.apply([], nxt.groups.map(function (g) { return g.items; })) : null;
        if (rpe && rpe.length !== its.length) rpe = null;
        if (st === 2) {
          var rows = [];
          its.forEach(function (x, i) {
            var cell = { v: x.v, sub: [x.sub, rpe && rpe[i].v ? 'RPE ' + rpe[i].v : ''].filter(Boolean).join(' · ') };
            if (!pair || x.k || !rows.length) rows.push({ k: x.k, a: cell }); else rows[rows.length - 1].b = cell;
          });
          out.push({ t: 'rows', items: rows });
          if (rpe) bi++;
        } else if (pair) { // séries d'intervalles : une courbe par position (ex. 800 m et 400 m)
          var per = 0; its.forEach(function (x, i) { if (x.k && i) per = per || i; }); per = per || 2;
          var ser = []; for (var q = 0; q < per; q++) ser.push({ label: (its[q].sub || '').split(' · ')[0], items: [] });
          var xl = [];
          its.forEach(function (x, i) { ser[i % per].items.push({ h: x.w, v: x.v, top: x.top }); if (i % per === 0) xl.push(x.k); });
          out.push({ t: 'spark', series: true, title: b.title, groups: stretch(ser), xl: xl });
        } else {
          out.push({ t: 'spark', title: b.title, groups: stretch([{ label: '', items: its.map(function (x) { return { h: x.w, v: x.v, top: x.top }; }) }]), xl: null });
        }
      } else if (b.t === 'cols') {
        if (st === 2) out.push({ t: 'vals', title: b.title, color: b.color, rows: (b.groups || []).map(function (g, i) { return { k: g.label || (b.groups.length > 1 ? String(i + 1) : ''), vals: g.items }; }) });
        else out.push({ t: 'spark', title: b.title, color: b.color, h: b.color ? 120 : 190, groups: stretch(b.groups || []) });
      } else out.push(b);
    }
    return out;
  }

  /* ---------- fichiers de montre ---------- */
  function parseFIT(buf) {
    var dv = new DataView(buf), hs = dv.getUint8(0), size = dv.getUint32(4, true), end = Math.min(buf.byteLength, hs + size), p = hs;
    var defs = {}, lastTs = 0, recs = [], laps = [], sess = {};
    function rd(off, sz, le, base) {
      if (sz === 1) { var v = dv.getUint8(off); return v === 0xFF ? null : v; }
      if (sz === 2) { var w = dv.getUint16(off, le); return w === 0xFFFF ? null : w; }
      if (sz === 4) { var x = dv.getUint32(off, le); return x === 0xFFFFFFFF ? null : x; }
      return null;
    }
    while (p < end) {
      var h = dv.getUint8(p++);
      if (h & 0x80) { // timestamp compressé
        var lt = (h >> 5) & 3, off = h & 0x1F, d = defs[lt]; if (!d) break;
        var ts = (lastTs & ~0x1F) + off; if (off < (lastTs & 0x1F)) ts += 0x20; lastTs = ts;
        var o = {}; d.f.forEach(function (f) { o[f.n] = rd(p, f.s, d.le); p += f.s; }); p += d.dev; o[253] = ts; take(d.g, o);
      } else if (h & 0x40) {
        var ltp = h & 0x0F, hasDev = h & 0x20; p++; var le = dv.getUint8(p++) === 0, g = dv.getUint16(p, le); p += 2; var n = dv.getUint8(p++), fs = [];
        for (var i = 0; i < n; i++) { fs.push({ n: dv.getUint8(p), s: dv.getUint8(p + 1) }); p += 3; }
        var dev = 0; if (hasDev) { var nd = dv.getUint8(p++); for (var j = 0; j < nd; j++) { dev += dv.getUint8(p + 1); p += 3; } }
        defs[ltp] = { g: g, le: le, f: fs, dev: dev };
      } else {
        var dd = defs[h & 0x0F]; if (!dd) break;
        var ob = {}; dd.f.forEach(function (f) { ob[f.n] = rd(p, f.s, dd.le); p += f.s; }); p += dd.dev;
        if (ob[253] != null) lastTs = ob[253]; take(dd.g, ob);
      }
    }
    function take(g, o) {
      if (g === 20) {
        var sg = function (v) { return v == null || v === 0x7FFFFFFF ? null : (v > 0x7FFFFFFF ? v - 0x100000000 : v) * (180 / 2147483648); };
        var alt = o[78] != null ? o[78] / 5 - 500 : (o[2] != null ? o[2] / 5 - 500 : null);
        recs.push({ t: o[253], hr: o[3], d: o[5] != null ? o[5] / 100 : null, lat: sg(o[0]), lon: sg(o[1]), alt: alt, cad: o[4], pw: o[7] != null && o[7] < 4000 ? o[7] : null });
      }
      else if (g === 18 && o[22] != null) sess.ascent = o[22];
      else if (g === 19) laps.push({ time: (o[8] != null ? o[8] : o[7]) / 1000, dist: o[9] != null ? o[9] / 100 : null, st: o[2], en: o[253], rest: o[23] === 1, warm: o[23] === 2, cool: o[23] === 3, hasInt: o[23] != null });
    }
    var out = finish(recs.filter(function (r) { return r.t; }), laps);
    if (sess.ascent != null) { out.dplus = sess.ascent; out.sum.dplus = sess.ascent; } // D+ calculé par la montre
    return out;
  }
  function parseXML(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml'), recs = [], laps = [];
    function all(el, name) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', name)); }
    function first(el, name) { var a = el.getElementsByTagNameNS('*', name); return a.length ? a[0].textContent : null; }
    var tps = all(doc, 'Trackpoint');
    if (tps.length) { // TCX
      tps.forEach(function (tp) { var hrE = tp.getElementsByTagNameNS('*', 'HeartRateBpm')[0]; recs.push({ t: Date.parse(first(tp, 'Time')) / 1000, hr: hrE ? +first(hrE, 'Value') : null, d: first(tp, 'DistanceMeters') != null ? +first(tp, 'DistanceMeters') : null }); });
      all(doc, 'Lap').forEach(function (l) { var it = first(l, 'Intensity'); laps.push({ time: +first(l, 'TotalTimeSeconds'), dist: +first(l, 'DistanceMeters'), rest: /rest/i.test(it || ''), hasInt: !!it }); });
    } else { // GPX
      var prev = null, dist = 0;
      all(doc, 'trkpt').forEach(function (pt) {
        var lat = +pt.getAttribute('lat'), lon = +pt.getAttribute('lon'), hr = null;
        Array.prototype.forEach.call(pt.getElementsByTagName('*'), function (e) { if (/(^|:)hr$/i.test(e.localName || e.nodeName) || /heartrate/i.test(e.localName || '')) hr = +e.textContent; });
        if (prev) { var R = 6371000, dl = (lat - prev[0]) * Math.PI / 180, dn = (lon - prev[1]) * Math.PI / 180, a = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(prev[0] * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dn / 2) * Math.sin(dn / 2); dist += 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); }
        prev = [lat, lon]; recs.push({ t: Date.parse(first(pt, 'time')) / 1000, hr: hr, d: dist, lat: lat, lon: lon });
      });
    }
    return finish(recs.filter(function (r) { return r.t; }), laps);
  }
  function finish(recs, laps) {
    if (!recs.length) throw new Error('Aucune donnée lisible dans ce fichier');
    var t0 = recs[0].t, T = recs[recs.length - 1].t - t0, hr = recs.filter(function (r) { return r.hr > 30; }).map(function (r) { return [r.t - t0, r.hr]; });
    laps = laps.filter(function (l) { return l.time > 0; });
    // tours sans distance (certaines montres) : distance reprise des points enregistrés
    var dr = recs.filter(function (r) { return r.d != null; });
    function dAt(t) { var lo = 0, hi = dr.length - 1; if (hi < 0) return null; if (t <= dr[0].t) return dr[0].d; if (t >= dr[hi].t) return dr[hi].d; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (dr[m].t <= t) lo = m; else hi = m; } return dr[lo].d; }
    laps.forEach(function (l) { if ((l.dist == null || isNaN(l.dist)) && l.st && l.en && dr.length) { var a = dAt(l.st), b = dAt(l.en); if (a != null && b != null) l.dist = Math.max(0, b - a); } });
    if (laps.length > 1 && !laps.some(function (l) { return l.hasInt && l.rest; })) { // pas d'intensité : repos = tours nettement plus lents
      var sp = laps.filter(function (l) { return l.dist > 0; }).map(function (l) { return l.dist / l.time; }).sort(function (a, b) { return a - b; }), med = sp[Math.floor(sp.length / 2)] || 0;
      laps.forEach(function (l) { if (!l.dist || l.dist / l.time < med * .55) l.rest = true; });
    }
    var dists = recs.map(function (r) { return r.d; }).filter(function (d) { return d != null; });
    var gps = recs.filter(function (r) { return r.lat != null && r.lon != null && Math.abs(r.lat) > .0001; }).map(function (r) { return [r.lat, r.lon]; });
    var hrs = hr.map(function (p) { return p[1]; });
    var alts = recs.filter(function (r) { return r.alt != null && r.alt > -400; }).map(function (r) { return [r.t - t0, r.alt]; });
    var cads = recs.map(function (r) { return r.cad; }).filter(function (v) { return v > 20 && v < 255; });
    var pws = recs.map(function (r) { return r.pw; }).filter(function (v) { return v > 0; });
    var dplus = 0, ref = alts.length ? alts[0][1] : 0; for (var ai = 1; ai < alts.length; ai++) { var dd = alts[ai][1] - ref; if (dd >= 3) { dplus += dd; ref = alts[ai][1]; } else if (dd <= -3) ref = alts[ai][1]; }
    var kms = []; if (dr.length) { var nxt = 1000, tPrev = dr[0].t; dr.forEach(function (r) { if (r.d >= nxt) { kms.push(r.t - tPrev); tPrev = r.t; nxt += 1000; } }); }
    return { T: T, hr: hr, laps: laps, dist: dists.length ? dists[dists.length - 1] : null, gps: gps, alt: alts, kms: kms, dplus: Math.round(dplus),
      cad: cads.length ? Math.round(avg(cads) * (avg(cads) < 120 ? 2 : 1)) : null, pw: pws.length ? Math.round(avg(pws)) : null,
      sum: { dist: dists.length ? Math.round(dists[dists.length - 1]) : null, time: Math.round(T), hrMax: hrs.length ? Math.max.apply(null, hrs) : null, hrAvg: hrs.length ? Math.round(avg(hrs)) : null, laps: laps.length, run: laps.filter(function (l) { return !l.rest; }).length, gps: gps.length > 10 } };
  }
  function fcBlocks(D, W) {
    var B = [head(D)], run = W.laps.filter(function (l) { return !l.rest; }), hrv = W.hr.map(function (p) { return p[1]; });
    B.push(fileStats(W));
    if (hrv.length > 5) {
      var lo = Math.min.apply(null, hrv) - 5, hi = Math.max.apply(null, hrv) + 5, step = Math.max(1, Math.floor(W.hr.length / 450)), pts = [];
      for (var i = 0; i < W.hr.length; i += step) { var sl = W.hr.slice(Math.max(0, i - step), i + step + 1).map(function (p) { return p[1]; }); pts.push([W.hr[i][0] / (W.T || 1), (avg(sl) - lo) / (hi - lo)]); }
      B.push({ t: 'line', pts: pts, l: 'Fréquence cardiaque', r: Math.round(W.T / 60) + ' min' });
    }
    if (!isIntervals(D, W)) { var kb = kmBlock(W); if (kb) { B.push(kb); B.push(foot(D)); return B; } }
    var mid = run.slice(), wu = null, cd = null;
    if (mid.length > 3 && (mid[0].warm || mid[0].dist > 1500)) wu = mid.shift();
    if (mid.length > 2 && (mid[mid.length - 1].cool || mid[mid.length - 1].dist > 1500)) cd = mid.pop();
    var pairOk = mid.length >= 4 && mid.length % 2 === 0 && mid.every(function (l, i) { return Math.abs((l.dist || 0) - (mid[i % 2].dist || 0)) < 30; }) && Math.abs((mid[0].dist || 0) - (mid[1].dist || 0)) > 50;
    var pace = function (l) { return l.dist ? mmss(l.time / (l.dist / 1000)) : mmss(l.time); };
    var dlab = function (d) { return d >= 1000 ? fr(d / 1000, 2) + ' km' : Math.round(d) + ' m'; };
    if (mid.length > 1 && mid.length <= 20 && mid.every(function (l) { return l.dist > 0; })) {
      var ps = mid.map(function (l) { return l.time / (l.dist / 1000); }), pmn = Math.min.apply(null, ps), pmx = Math.max.apply(null, ps), hb = [];
      mid.forEach(function (l, i) {
        var first = pairOk ? i % 2 === 0 : true;
        hb.push({ k: pairOk ? (first ? 'S' + (i / 2 + 1) : '') : String(i + 1), gap: pairOk && first && i > 0, w: Math.max(.2, 1 - (ps[i] - pmn) / pmn * 2.5), v: mmss(ps[i]), sub: dlab(l.dist) + ' · ' + mmss(l.time), top: ps[i] === pmn });
      });
      B.push({ t: 'hbars', title: 'Allure par intervalle · repos retirés', items: hb });
      var ext = []; if (wu) ext.push('Éch. ' + dlab(wu.dist) + ' · ' + pace(wu) + ' /km'); if (cd) ext.push('Récup ' + dlab(cd.dist) + ' · ' + pace(cd) + ' /km');
      if (ext.length) B.push({ t: 'text', mut: true, lines: [ext.join('   ·   ')] });
    } else if (pairOk) {
      var it = [];
      if (wu) it.push({ k: 'ÉCH.', dim: true, a: { v: dlab(wu.dist), sub: mmss(wu.time) }, b: { v: pace(wu), sub: '/km' } });
      for (var q = 0; q < mid.length; q += 2) it.push({ k: 'S' + (q / 2 + 1), a: { v: pace(mid[q]), sub: dlab(mid[q].dist) + ' · ' + mmss(mid[q].time) }, b: { v: pace(mid[q + 1]), sub: dlab(mid[q + 1].dist) + ' · ' + mmss(mid[q + 1].time) } });
      if (cd) it.push({ k: 'RÉCUP', dim: true, a: { v: dlab(cd.dist), sub: mmss(cd.time) }, b: { v: pace(cd), sub: '/km' } });
      B.push({ t: 'rows', items: it.slice(0, 12) });
    } else if (run.length > 1) {
      var shown = run.slice(0, 12);
      B.push({ t: 'rows', items: shown.map(function (l, i) {
        var d = l.dist || 0, dl = d >= 1000 ? fr(d / 1000, 2) + ' km' : Math.round(d) + ' m', big = l.warm || l.cool || (i === 0 && d > 1500) || (i === shown.length - 1 && d > 1500);
        return { k: l.warm || (i === 0 && big) ? 'ÉCH.' : l.cool || (i === shown.length - 1 && big) ? 'RÉCUP' : String(i + (shown[0].warm || (shown[0].dist > 1500) ? 0 : 1)), dim: big,
          a: { v: d ? mmss(l.time / (d / 1000)) : mmss(l.time), sub: (d ? dl + ' · ' : '') + mmss(l.time) } };
      }) });
    }
    B.push(foot(D));
    return B;
  }

  function routeBlock(W) {
    var g = W.gps, step = Math.max(1, Math.floor(g.length / 700)), pts = [];
    var lat0 = avg(g.map(function (p) { return p[0]; })), k = Math.cos(lat0 * Math.PI / 180);
    var xs = g.map(function (p) { return p[1] * k; }), ys = g.map(function (p) { return -p[0]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), span = Math.max(x1 - x0, y1 - y0) || 1;
    var wx = (x1 - x0) / span, wy = (y1 - y0) / span, s = 1 / Math.max(wx, .0001);
    for (var i = 0; i < g.length; i += step) pts.push([(xs[i] - x0) / span * s, (ys[i] - y0) / span * s]);
    pts.push([(xs[g.length - 1] - x0) / span * s, (ys[g.length - 1] - y0) / span * s]);
    return { t: 'route', pts: pts, ratio: wy / Math.max(wx, .0001) };
  }
  function fileStats(W) {
    var run = W.laps.filter(function (l) { return !l.rest; }), hrv = W.hr.map(function (p) { return p[1]; });
    var dist = run.length > 1 ? sum(run.map(function (l) { return l.dist || 0; })) : (W.dist || 0), time = run.length > 1 ? sum(run.map(function (l) { return l.time; })) : W.T, st = [];
    if (dist) st.push({ v: fr(dist / 1000, 1), u: 'KM', l: run.length > 1 ? 'Couru' : 'Distance' });
    st.push({ v: mmss(time), l: 'Temps' });
    if (dist) st.push({ v: mmss(time / (dist / 1000)), u: '/KM', l: 'Allure moy.' });
    if (hrv.length) st.push({ v: String(Math.round(Math.max.apply(null, hrv))), l: 'FC max' });
    return { t: 'stats', items: st };
  }
  function altBlock(W) {
    var a = W.alt; if (!a || a.length < 10) return null;
    var v = a.map(function (p) { return p[1]; }), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), rng = Math.max(hi - lo, 15), step = Math.max(1, Math.floor(a.length / 450)), pts = [];
    for (var i = 0; i < a.length; i += step) pts.push([a[i][0] / (W.T || 1), (a[i][1] - lo) / rng * .9 + .05]);
    return { t: 'line', pts: pts, h: 160, l: 'Altitude', r: 'D+ ' + (W.dplus || 0) + ' m' };
  }
  function extraStats(W) {
    var st = [];
    if (W.dplus) st.push({ v: String(W.dplus), u: 'M', l: 'D+' });
    if (W.cad) st.push({ v: String(W.cad), u: 'PPM', l: 'Cadence moy.' });
    if (W.pw) st.push({ v: String(W.pw), u: 'W', l: 'Puissance moy.' });
    return st.length ? { t: 'stats', items: st } : null;
  }
  function kmBlock(W) { // splits par km (sorties continues)
    var k = W.kms || []; if (k.length < 2) return null;
    var mn = Math.min.apply(null, k);
    return { t: 'hbars', title: 'Allure par kilomètre', items: k.slice(0, 15).map(function (s, i) { return { k: String(i + 1), w: Math.max(.2, 1 - (s - mn) / mn * 2.5), v: mmss(s), sub: '/km', top: s === mn }; }) };
  }
  function isIntervals(D, W) { return (W.laps.filter(function (l) { return !l.rest; }).length > 3) || (D.score && D.score.sets && D.score.sets.some(function (x) { return x && x.serie != null; })); }
  function traceBlocks(D, W) {
    var B = [head(D), fileStats(W)];
    if (W.gps && W.gps.length > 10) B.push(routeBlock(W));
    var al = altBlock(W); if (al) B.push(al);
    var ex = extraStats(W); if (ex) B.push(ex);
    if (!isIntervals(D, W)) { var km = kmBlock(W); if (km) B.push(km); }
    B.push(foot(D)); return B;
  }
  function fcRecapBlocks(D, W) { // courbe FC du fichier + graphiques du score (allures / watts / RPE)
    var f = fcBlocks(D, W), line = f.filter(function (b) { return b.t === 'line'; });
    var r = recapBlocks(D).filter(function (b) { return b.t === 'hbars' || b.t === 'cols' || b.t === 'rows'; });
    if (!r.length) r = f.filter(function (b) { return b.t === 'hbars' || b.t === 'text'; });
    return [head(D), fileStats(W)].concat(line, r, [foot(D)]);
  }

  /* ---------- séance de base (prescription) à la place des stats du fichier ---------- */
  // « 4 SETS REST 2:00 » + « 600m » + « 100%|VITESSE CRITIQUE|RUN| » → 4 SETS · 2:00 REST · 4:00 /KM · 3:48 /KM
  function myPace(pct, a, b) { // allure perso à pct % de la VC (PR de l'athlète connecté)
    try {
      var A = String(a).trim(), B = String(b).trim(), crit = function (x) { return /VITESSE\s*CRITIQUE/i.test(x); };
      var fmt = crit(A) ? A : crit(B) ? B : null, mv = fmt === A ? B : A; if (!fmt) return null;
      if (typeof _CRIT_MOD !== 'undefined' && _CRIT_MOD[mv.toLowerCase().replace(/\s+/g, '')]) mv = _CRIT_MOD[mv.toLowerCase().replace(/\s+/g, '')];
      var pr = typeof findPRByName === 'function' ? findPRByName(mv, 'Vitesse Critique') : null;
      var kmh = pr && +pr.value; if (!(kmh > 0)) return null;
      return mmss(3600 / (parseFloat(String(pct).replace(',', '.')) / 100 * kmh));
    } catch (e) { return null; }
  }
  function planOf(D) {
    var lines = String(D.s.content || '').split(/<br\s*\/?>|\n/i).map(function (r) { return decode(r.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); });
    var sets = null, rest = null, reps = [], skip = /^(WARM ?UP|ÉCHAUFFEMENT|ECHAUFFEMENT|RECUP|RÉCUP|COOL ?DOWN|RETOUR AU CALME)/i, zone = '';
    lines.forEach(function (l) {
      if (!l) return;
      if (/^_{3,}/.test(l)) { zone = ''; return; }
      if (skip.test(l)) { zone = 'skip'; return; }
      if (zone === 'skip' || reps.length >= 6) return;
      var f = l.match(/^(\d+)\s*(SETS?|ROUNDS?|TOURS?|SÉRIES?|SERIES?)\b/i);
      if (f && sets == null) { sets = +f[1]; var r = l.match(/\b(?:REST|REPOS|RÉCUP|RECUP)\s*:?\s*(\d+:\d{2}|\d+\s*(?:s|sec|min)\b)/i); if (r) rest = r[1].replace(/\s+/g, ''); return; }
      var d = l.match(/^(\d+(?:[.,]\d+)?)\s*(m|km)$/i);
      if (d && sets != null) { reps.push({ d: d[1].replace('.', ',') + ' ' + d[2].toUpperCase(), tgt: null }); return; }
      if (reps.length && !reps[reps.length - 1].tgt) {
        var m = l.match(/(\d+(?:[.,]\d+)?)\s*%\s*\|([^|]*)\|([^|]*)\|/), last = reps[reps.length - 1];
        if (m) { var pc = D.own ? myPace(m[1], m[2], m[3]) : null; last.tgt = pc ? { v: pc, u: '/KM' } : { v: m[1].replace('.', ','), u: '% ' + (/VITESSE/i.test(m[2] + m[3]) ? 'VC' : /PUISSANCE/i.test(m[2] + m[3]) ? 'PC' : '') }; return; }
        var rp = l.match(/^RPE\s*([\d\/,\-]+)/i); if (rp) { last.tgt = { v: rp[1], u: 'RPE' }; return; }
        var pa = l.match(/(\d+:\d{2})\s*\/\s*km/i); if (pa) { last.tgt = { v: pa[1], u: '/KM' }; return; }
      }
    });
    if (sets == null || !reps.length) return null;
    return { sets: sets, rest: rest, reps: reps };
  }
  function planStats(P) {
    var it = [{ v: String(P.sets), l: 'Sets' }];
    if (P.rest) it.push({ v: P.rest, l: 'Rest' });
    P.reps.slice(0, 4 - it.length).forEach(function (r, i) { it.push({ v: r.tgt ? r.tgt.v : r.d, u: r.tgt ? r.tgt.u : '', l: (i ? '+ ' : '') + (r.tgt ? r.d : 'Distance') }); });
    return { t: 'stats', items: it };
  }
  function fcSeanceBlocks(D, W) { // même fiche que « Courbe + récap », la séance de base à la place des stats du fichier
    var B = fcRecapBlocks(D, W), P = planOf(D);
    if (!P) return B;
    return B.map(function (b) { return b.t === 'stats' ? planStats(P) : b; });
  }

  /* ---------- panneau ---------- */
  var STATE = null;
  // couleurs d'accent proposées (teal UDT par défaut, puis les couleurs de l'app)
  var COLORS = [['#14A595', 'Teal'], ['#f472b6', 'Rose'], ['#e8ff47', 'Jaune'], ['#fbbf24', 'Ambre'], ['#4ade80', 'Vert'], ['#47c8ff', 'Bleu'], ['#c084fc', 'Violet'], ['#ff7a45', 'Orange'], ['#f87171', 'Rouge'], ['#F6F4E8', 'Crème']];
  function savedColor() { try { var c = localStorage.getItem('udt_share_color'); if (c && COLORS.some(function (x) { return x[0] === c; })) return c; } catch (e) {} return COLORS[0][0]; }
  function styles() {
    if (document.getElementById('ps-styles')) return;
    var st = document.createElement('style'); st.id = 'ps-styles';
    st.textContent =
      '.ps-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin-top:8px;background:transparent;border:1px solid var(--border2);border-radius:10px;color:var(--text);font:600 13px/1 inherit;font-family:inherit;padding:10px;cursor:pointer}' +
      '.ps-btn svg{width:16px;height:16px}' +
      '#ps-ov{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.72);display:flex;align-items:flex-end;justify-content:center}' +
      '#ps-ov .ps-sh{background:var(--card,#161616);border:1px solid var(--border2);border-radius:18px 18px 0 0;width:100%;max-width:560px;max-height:92vh;overflow:auto;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}' +
      '.ps-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}.ps-top b{font-family:Anton,sans-serif;font-weight:400;font-size:22px;letter-spacing:.02em;font-style:italic}' +
      '.ps-x{background:none;border:0;color:var(--muted);font-size:24px;cursor:pointer;line-height:1}' +
      '.ps-tabs{display:flex;gap:6px;overflow-x:auto;margin-bottom:12px}.ps-tab{flex:0 0 auto;border:1px solid var(--border2);background:var(--dark);color:var(--text);border-radius:999px;padding:8px 13px;font:600 12.5px/1 inherit;font-family:inherit;cursor:pointer}' +
      '.ps-tab.on{background:#14A595;border-color:#14A595;color:#fff}' +
      '.ps-styles{display:flex;gap:6px;overflow-x:auto;margin:-4px 0 12px}.ps-sty{flex:0 0 auto;border:1px solid var(--border2);background:transparent;color:var(--muted);border-radius:8px;padding:7px 10px;font:600 12px/1 inherit;font-family:inherit;cursor:pointer}.ps-sty.on{color:var(--text);border-color:var(--text)}' +
      '.ps-colors{display:flex;gap:9px;flex-wrap:wrap;margin:-2px 0 12px}.ps-dot{width:26px;height:26px;border-radius:50%;border:2px solid transparent;box-shadow:0 0 0 1px var(--border2);cursor:pointer;padding:0}' +
      '.ps-dot.on{border-color:var(--text);box-shadow:0 0 0 2px var(--card,#161616),0 0 0 4px var(--text)}' +
      '.ps-prev{border-radius:14px;overflow:hidden;background:radial-gradient(circle at 45% 35%,#8a8478,#3b3a37 70%,#1c1c1b);display:flex;justify-content:center;align-items:center;min-height:300px;padding:14px}' +
      '.ps-prev img{max-width:100%;max-height:58vh;display:block}' +
      '.ps-file{display:flex;align-items:center;gap:10px;margin:12px 0 4px;font-size:12.5px;color:var(--muted);line-height:1.4}' +
      '.ps-file label{flex:0 0 auto;border:1px dashed var(--border2);border-radius:10px;padding:9px 12px;color:var(--text);font-weight:600;cursor:pointer}' +
      '.ps-acts{display:flex;gap:8px;margin-top:12px}.ps-acts .ps-go{margin-top:0}.ps-acts .ps-go:first-child{flex:2}.ps-acts .ps-alt{flex:1;background:var(--dark);border:1px solid var(--border2);color:var(--text)}' +
      '.ps-go{width:100%;margin-top:12px;background:#14A595;border:0;border-radius:12px;color:#fff;font:700 14px/1 inherit;font-family:inherit;padding:14px;cursor:pointer}' +
      '.ps-coach{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-top:10px;padding:9px 10px;border:1px solid color-mix(in srgb,#14A595 45%,var(--border2));border-radius:10px;font-size:12.5px}' +
      '.ps-cl{font-weight:700;color:#14A595;font-size:11px;letter-spacing:.06em;text-transform:uppercase}.ps-cv{flex:1;min-width:140px}' +
      '.ps-ca{display:flex;gap:6px}.ps-ca button{background:var(--dark);border:1px solid var(--border2);border-radius:8px;color:var(--text);font:600 12px/1 inherit;font-family:inherit;padding:7px 9px;cursor:pointer}' +
      '.ps-hint{font-size:11.5px;color:var(--muted);margin-top:10px;line-height:1.5;text-align:left}.ps-hint b{color:var(--text)}';
    document.head.appendChild(st);
  }
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';

  function options() {
    var o = [{ id: 'recap', l: 'Récap' }, { id: 'seance', l: 'Séance' }, { id: 'srecap', l: 'Séance + récap' }, { id: 'mix', l: 'Séance + score' }];
    if (STATE.watch) {
      var w = [{ id: 'fc', l: 'Courbe FC' }, { id: 'fcrecap', l: 'Courbe + récap' }];
      if (planOf(STATE.D)) w.push({ id: 'fcseance', l: 'Courbe + séance' });
      if (STATE.watch.gps && STATE.watch.gps.length > 10) w.push({ id: 'trace', l: 'Tracé' });
      o = w.concat(o);
    }
    return o;
  }
  function blocksFor(id) { return applyStyle(rawBlocks(id), /^(seance|mix|trace)$/.test(id) ? 1 : STATE.style); }
  function rawBlocks(id) {
    var D = STATE.D;
    if (id === 'fc' && STATE.watch) return fcBlocks(D, STATE.watch);
    if (id === 'fcrecap' && STATE.watch) return fcRecapBlocks(D, STATE.watch);
    if (id === 'fcseance' && STATE.watch) return fcSeanceBlocks(D, STATE.watch);
    if (id === 'trace' && STATE.watch) return traceBlocks(D, STATE.watch);
    if (id === 'seance') return seanceBlocks(D, false);
    if (id === 'srecap') return seanceRecapBlocks(D, STATE.watch);
    if (id === 'mix') return seanceBlocks(D, true);
    return recapBlocks(D);
  }
  function fileName() { return 'udt-' + (titleParts(STATE.D).title || 'seance') + '-' + STATE.cur; }
  async function preview() {
    var box = document.getElementById('ps-prev'); if (!box) return;
    box.innerHTML = '<span style="color:#ddd;font-size:12px">Préparation…</span>';
    try {
      var c = await window.udtZonesExport.stickerCanvas({ blocks: blocksFor(STATE.cur), accent: STATE.color });
      STATE.canvas = c; box.innerHTML = ''; var img = new Image(); img.src = c.toDataURL('image/png'); box.appendChild(img);
    } catch (e) { box.innerHTML = '<span style="color:#ddd;font-size:12px">' + esc(e.message || e) + '</span>'; }
  }
  function blobNow() {
    return new Promise(function (res) {
      if (STATE.canvas) STATE.canvas.toBlob(function (b) { res(b); }, 'image/png');
      else window.udtZonesExport.stickerCanvas({ blocks: blocksFor(STATE.cur), accent: STATE.color }).then(function (c) { c.toBlob(function (b) { res(b); }, 'image/png'); });
    });
  }
  function slugName() { return fileName().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png'; }
  async function act(kind, btn) {
    var b = await blobNow(); if (!b) { toast('Image non prête, réessaie'); return; }
    var name = slugName();
    if (kind === 'save') {
      var url = URL.createObjectURL(b), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
      toast('Image enregistrée dans Téléchargements');
    } else if (kind === 'copy') {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('Image copiée : colle-la dans ta story'); }
      catch (e) { toast('Copie impossible sur ce téléphone : utilise Enregistrer'); }
    } else {
      var f = null; try { f = new File([b], name, { type: 'image/png' }); } catch (e) {}
      if (f && navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: name }).catch(function () {});
      else act('save', btn);
    }
  }
  function renderPanel() {
    var ov = document.getElementById('ps-ov'); if (!ov) return;
    var sty = ov.querySelector('.ps-styles'), withGraphs = !/^(seance|mix|trace)$/.test(STATE.cur);
    sty.style.display = withGraphs ? '' : 'none';
    sty.innerHTML = [[1, 'Récap 1 · Barres'], [2, 'Récap 2 · Lignes'], [3, 'Récap 3 · Courbe']].map(function (x) { return '<button type="button" class="ps-sty' + (x[0] === STATE.style ? ' on' : '') + '" data-pss="' + x[0] + '">' + x[1] + '</button>'; }).join('');
    ov.querySelector('.ps-colors').innerHTML = COLORS.map(function (c) { return '<button type="button" class="ps-dot' + (c[0] === STATE.color ? ' on' : '') + '" data-psc="' + c[0] + '" title="' + c[1] + '" aria-label="' + c[1] + '" style="background:' + c[0] + '"></button>'; }).join('');
    ov.querySelector('.ps-tabs').innerHTML = options().map(function (o) { return '<button type="button" class="ps-tab' + (o.id === STATE.cur ? ' on' : '') + '" data-ps="' + o.id + '">' + esc(o.l) + '</button>'; }).join('');
    preview();
  }
  function describe(name, W) {
    var nR = W.laps.filter(function (l) { return !l.rest; }).length;
    return name + ' : ' + Math.round(W.T / 60) + ' min' + (W.hr.length ? ', FC ok' : ', pas de FC') + (nR > 1 ? ', ' + nR + ' tours de course (repos retirés)' : '') + (W.gps && W.gps.length > 10 ? ', tracé GPS' : '') + '.';
  }
  async function saveFit(sid, name, buf, W) {
    try {
      var u = me(), path = u.id + '/' + sid + '.fit';
      var up = await sb.storage.from('activity-files').upload(path, new Blob([buf], { type: 'application/octet-stream' }), { upsert: true, contentType: 'application/octet-stream' });
      if (up.error) throw up.error;
      var r = await sb.from('activity_files').upsert({ athlete_id: u.id, session_id: sid, file_path: path, file_name: name, summary: W.sum, updated_at: new Date().toISOString() }, { onConflict: 'athlete_id,session_id' });
      if (r.error) throw r.error;
      CACHE[u.id + ':' + sid] = { file_path: path, file_name: name, summary: W.sum };
      return true;
    } catch (e) { console.warn('saveFit', e); toast('Fichier non enregistré : ' + (e.message || e)); return false; }
  }
  async function loadFit(sid, aid, src) {
    try {
      var ids = [sid].concat(src ? [src] : []);
      var r = (await sb.from('activity_files').select('file_path,file_name,summary,session_id').eq('athlete_id', aid).in('session_id', ids).limit(1)).data;
      if (!r || !r[0]) return null;
      var dl = await sb.storage.from('activity-files').download(r[0].file_path);
      if (dl.error || !dl.data) return null;
      return { name: r[0].file_name || 'activité.fit', W: parseFIT(await dl.data.arrayBuffer()) };
    } catch (e) { console.warn('loadFit', e); return null; }
  }
  async function downloadFit(path, name) {
    var r = await sb.storage.from('activity-files').createSignedUrl(path, 300, { download: name || true });
    if (r.error) { toast('❌ ' + r.error.message); return; }
    var a = document.createElement('a'); a.href = r.data.signedUrl; a.download = name || 'activite.fit'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 1000);
  }
  var CACHE = {};
  async function open(sid, aid) {
    styles();
    if (!window.udtZonesExport || !window.udtZonesExport.stickerCanvas) { toast('Export indisponible, recharge l’app'); return; }
    var ov = document.createElement('div'); ov.id = 'ps-ov';
    ov.innerHTML = '<div class="ps-sh"><div class="ps-top"><b>PARTAGER MA SÉANCE</b><button type="button" class="ps-x" aria-label="Fermer">×</button></div>' +
      '<div class="ps-tabs"></div><div class="ps-styles"></div><div class="ps-colors"></div><div class="ps-prev" id="ps-prev"><span style="color:#ddd;font-size:12px">Chargement…</span></div>' +
      '<div class="ps-file"><label>Fichier .fit<input type="file" accept=".fit,application/octet-stream" hidden></label><span id="ps-fs">Ajoute le fichier <b>.fit</b> exporté de ta montre (Garmin, Coros, Suunto, Polar…) : courbe de FC, intervalles sans les repos et tracé. Un .gpx ne contient pas les intervalles.</span></div>' +
      '<div class="ps-acts"><button type="button" class="ps-go" data-act="save">Enregistrer l’image</button><button type="button" class="ps-go ps-alt" data-act="share">Partager</button><button type="button" class="ps-go ps-alt" data-act="copy">Copier</button></div>' +
      '<div class="ps-hint"><b>Pour la story Instagram</b> : enregistre l’image, puis dans ta story touche l’icône autocollant → <b>Photo</b> → choisis l’album <b>Téléchargements</b> (Download) si elle n’est pas dans les récents. Tu peux aussi <b>Copier</b> puis appuyer longuement dans la story → <b>Coller</b>. Sur l’aperçu, un appui long → « Télécharger l’image » marche aussi.</div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.closest('.ps-x')) { ov.remove(); STATE = null; return; }
      var tb = e.target.closest('.ps-tab'); if (tb) { STATE.cur = tb.getAttribute('data-ps'); renderPanel(); return; }
      var sb2 = e.target.closest('.ps-sty'); if (sb2) { STATE.style = +sb2.getAttribute('data-pss'); try { localStorage.setItem('udt_share_style', STATE.style); } catch (er) {} renderPanel(); return; }
      var dt = e.target.closest('.ps-dot'); if (dt) { STATE.color = dt.getAttribute('data-psc'); try { localStorage.setItem('udt_share_color', STATE.color); } catch (er) {} renderPanel(); return; }
      var go = e.target.closest('.ps-go'); if (go && STATE && STATE.D) act(go.getAttribute('data-act'), go);
    });
    ov.querySelector('input[type=file]').addEventListener('change', async function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      var lab = document.getElementById('ps-fs'); lab.textContent = 'Lecture de ' + f.name + '…';
      try {
        if (!/\.fit$/i.test(f.name)) throw new Error('il faut le fichier .fit exporté de la montre');
        var buf = await f.arrayBuffer(), W = parseFIT(buf);
        STATE.watch = W; STATE.cur = 'fcrecap';
        lab.textContent = describe(f.name, W);
        renderPanel();
        if (STATE.own) {
          var ok = await saveFit(STATE.sid, f.name, buf, W);
          lab.textContent = describe(f.name, W) + (ok ? ' Enregistré avec ta séance : ton coach y a accès.' : ' (non enregistré)');
        }
      } catch (err) { lab.textContent = 'Fichier illisible : ' + (err.message || err); }
    });
    var u = me();
    STATE = { sid: sid, aid: aid || (u && u.id), own: !aid || (u && aid === u.id), cur: 'recap', D: null, watch: null, color: savedColor(), style: (function () { try { var v = +localStorage.getItem('udt_share_style'); return v >= 1 && v <= 3 ? v : 1; } catch (e) { return 1; } })() };
    if (!STATE.own) { var fl = ov.querySelector('.ps-file label'); if (fl) fl.style.display = 'none'; }
    try {
      STATE.D = await loadData(sid, STATE.aid);
      STATE.D.own = !!STATE.own;
      var st = await loadFit(sid, STATE.aid, STATE.D.s.source_block_id);
      if (st) { STATE.watch = st.W; STATE.cur = 'fcrecap'; document.getElementById('ps-fs').textContent = describe(st.name, st.W) + (STATE.own ? ' Déjà enregistré avec ta séance.' : ''); }
      else if (!STATE.own) document.getElementById('ps-fs').textContent = 'Pas de fichier de montre sur cette séance.';
      renderPanel();
    }
    catch (e) { var b = document.getElementById('ps-prev'); if (b) b.innerHTML = '<span style="color:#ddd;font-size:12px">' + esc(e.message || e) + '</span>'; }
  }
  window.openPartageSeance = open;

  /* ---------- bouton sur les cartes séance ---------- */
  function inject() {
    document.querySelectorAll('.session-card[id^="sc-"]').forEach(function (card) {
      var last = card.querySelectorAll('.btn-open-scores'); if (!last.length) return;
      var ex = card.querySelectorAll('.ps-btn');
      if (ex.length === 1 && ex[0].previousElementSibling === last[last.length - 1]) return;
      ex.forEach(function (e) { e.remove(); });
      var sid = card.id.slice(3), anchor = last[last.length - 1];
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'ps-btn'; btn.innerHTML = ICON + 'Partager';
      btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(sid); });
      anchor.parentNode.insertBefore(btn, anchor.nextSibling);
    });
  }
  /* ---------- côté coach : fichier .fit visible dans le retour de séance de l'athlète ---------- */
  function viewed() { return (typeof currentPersoAthlete !== 'undefined' && currentPersoAthlete) ? currentPersoAthlete : (window.currentPersoAthlete || null); }
  function coachBind() {
    var origLoad = window.loadPersoRetours;
    if (typeof origLoad === 'function' && !origLoad.__ps) {
      window.loadPersoRetours = async function () {
        var r = await origLoad.apply(this, arguments);
        try {
          var a = viewed(), u = me();
          if (a && u && a.id !== u.id) {
            var q = (await sb.from('activity_files').select('session_id,file_path,file_name,summary').eq('athlete_id', a.id).order('updated_at', { ascending: false }).limit(300)).data || [];
            q.forEach(function (x) { CACHE[a.id + ':' + x.session_id] = x; });
          }
        } catch (e) {}
        return r;
      };
      window.loadPersoRetours.__ps = true;
    }
    var origBlock = window.persoRetourBlock;
    if (typeof origBlock === 'function' && !origBlock.__ps) {
      window.persoRetourBlock = function (sid) {
        var html = origBlock.apply(this, arguments), a = viewed(), u = me();
        if (!a || !u || a.id === u.id) return html;
        var f = CACHE[a.id + ':' + sid]; if (!f) return html;
        var m = f.summary || {}, bits = [];
        if (m.dist) bits.push(fr(m.dist / 1000, 1) + ' km'); if (m.time) bits.push(mmss(m.time)); if (m.hrMax) bits.push('FC max ' + m.hrMax); if (m.run > 1) bits.push(m.run + ' intervalles');
        var box = '<div class="ps-coach"><span class="ps-cl">Fichier de montre</span><span class="ps-cv">' + esc(bits.join(' · ') || f.file_name || '.fit') + '</span>' +
          '<span class="ps-ca"><button type="button" data-psv="' + esc(sid) + '">Voir la courbe</button><button type="button" data-psd="' + esc(f.file_path) + '" data-psn="' + esc(f.file_name || '') + '">Télécharger</button></span></div>';
        var i = html.lastIndexOf('</div>');
        return i < 0 ? html + box : html.slice(0, i) + box + html.slice(i);
      };
      window.persoRetourBlock.__ps = true;
    }
  }
  document.addEventListener('click', function (e) {
    var v = e.target.closest && e.target.closest('[data-psv]'); if (v) { e.preventDefault(); e.stopPropagation(); var a = viewed(); open(v.getAttribute('data-psv'), a && a.id); return; }
    var d = e.target.closest && e.target.closest('[data-psd]'); if (d) { e.preventDefault(); e.stopPropagation(); downloadFit(d.getAttribute('data-psd'), d.getAttribute('data-psn')); }
  }, true);
  function bind() {
    styles(); inject(); coachBind();
    new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { inject(); break; } }).observe(document.body, { childList: true, subtree: true });
  }
  window.__psTest = { applyStyle: applyStyle, seanceRecapBlocks: seanceRecapBlocks, fcRecapBlocks: fcRecapBlocks, traceBlocks: traceBlocks, recapBlocks: recapBlocks, seanceBlocks: seanceBlocks, fcBlocks: fcBlocks, parseContent: parseContent, parseFIT: parseFIT, parseXML: parseXML };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
