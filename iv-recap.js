/* Récap de séance des blocs ENGINE / RUN en intervalles :
   valeur par intervalle (barres) + évolution du RPE (courbe, couleur = zone de la fiche « Calibre ton RPE ») */
(function () {
  function css() {
    if (document.getElementById('ivr-css')) return;
    var st = document.createElement('style'); st.id = 'ivr-css';
    st.textContent = [
      '.ivr{margin-top:12px}',
      '.ivr .t{font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted);margin-bottom:6px}',
      '.ivr .k{display:flex;gap:6px;margin-bottom:8px}',
      '.ivr .k div{flex:1;background:var(--card2);border-radius:8px;padding:6px 8px;min-width:0}',
      '.ivr .k small{display:block;font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ivr .k b{font-family:"Bebas Neue",sans-serif;font-size:20px;font-weight:400;letter-spacing:.5px}',
      '.ivr .lg{display:flex;gap:14px;font-size:10px;color:var(--muted);margin-top:2px}',
      '.ivr .lg i{display:inline-block;width:9px;height:9px;border-radius:2px;vertical-align:-1px;margin-right:4px}',
      '.ivr .rd{margin-top:8px;font-size:12px;line-height:1.5;color:var(--text2);background:var(--card2);border-radius:8px;padding:7px 10px}'
    ].join('');
    document.head.appendChild(st);
  }
  function zoneCol(r) { return r <= 1 ? '#2e6da4' : r <= 3 ? '#3fa35b' : r < 6 ? '#e3b23c' : r < 8 ? '#d8872a' : '#c0392b'; }
  function fr(x) { return String(Math.round(x * 10) / 10).replace('.', ','); }
  function sgn(x, u) { return (x > 0 ? '+' : x < 0 ? '−' : '') + fr(Math.abs(x)) + (u ? ' ' + u : ''); }

  var SER_COL = ['#2dd4bf', '#ff8c47', '#c13cff', '#47a8ff', '#e8ff47', '#ff479c'];
  function seriesHtml(sd, nSer, opts) {
    var unit = (sd[0] && sd[0].unit) || 'W';
    if (unit === '/km' || /^(m|cal)$/.test(unit)) return '';
    var ser = [], maxI = 0;
    for (var k = 0; k < nSer; k++) ser.push([]);
    sd.forEach(function (x) { if (!x || !x.serie) return; var i = (x.int || 1) - 1; ser[x.serie - 1][i] = x; if (i + 1 > maxI) maxI = i + 1; });
    if (maxI < 2) return '';
    var all = []; sd.forEach(function (x) { if (x && x.value != null) all.push(+x.value); });
    if (!all.length) return '';
    /* deux petits graphiques : puissance puis RPE, une ligne par série */
    function chart(get, lo, hi, step, fmtY, title) {
      var W = 320, H = 118, L = 34, R = 310, B = 96, T = 10, g = '';
      var y = function (v) { return B - (v - lo) / (hi - lo) * (B - T); };
      var slot = (R - L) / maxI, cx = function (i) { return L + slot * (i + 0.5); };
      [lo, (lo + hi) / 2, hi].forEach(function (v, k) {
        var yy = y(v).toFixed(1);
        g += '<line x1="' + L + '" y1="' + yy + '" x2="' + R + '" y2="' + yy + '" stroke="var(--border)"' + (k ? ' stroke-dasharray="3 4"' : '') + '/>' +
          '<text x="' + (L - 5) + '" y="' + (+yy + 3) + '" fill="var(--muted)" font-size="10" text-anchor="end">' + fmtY(v) + '</text>';
      });
      for (var i = 0; i < maxI; i++) g += '<text x="' + cx(i).toFixed(1) + '" y="' + (B + 15) + '" fill="var(--text2)" font-size="10" text-anchor="middle">' + (i + 1) + '</text>';
      ser.forEach(function (S, k) {
        var col = SER_COL[k % SER_COL.length], pts = [];
        for (var i = 0; i < maxI; i++) { var x = S[i], v = x ? get(x) : null; if (v != null) pts.push([cx(i), y(v), v]); }
        if (pts.length > 1) g += '<polyline points="' + pts.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="2.5" stroke-linejoin="round"/>';
        pts.forEach(function (q) { g += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.5" fill="' + col + '"><title>Série ' + (k + 1) + ' : ' + fr(q[2]) + '</title></circle>'; });
      });
      return '<div class="t" style="margin:10px 0 2px">' + title + '</div><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block" role="img" aria-label="' + title + ' par intervalle, une ligne par série">' + g + '</svg>';
    }
    var lo = Math.floor(Math.min.apply(null, all) * 0.97 / 5) * 5, hi = Math.ceil(Math.max.apply(null, all) * 1.02 / 5) * 5; if (hi <= lo) hi = lo + 10;
    var allR = []; sd.forEach(function (x) { if (x && x.rpe != null) allR.push(+x.rpe); });
    var rlo = allR.length ? Math.max(0, Math.floor(Math.min.apply(null, allR)) - 1) : 0, rhi = allR.length ? Math.min(10, Math.ceil(Math.max.apply(null, allR)) + 1) : 10;
    var charts = chart(function (x) { return x.value == null ? null : +x.value; }, lo, hi, 5, function (v) { return Math.round(v); }, 'Puissance (' + unit + ')') +
      (allR.length ? chart(function (x) { return x.rpe == null ? null : +x.rpe; }, rlo, rhi, 1, function (v) { return fr(v); }, 'RPE') : '');
    var means = [], rpeMeans = [];
    ser.forEach(function (S) {
      var vs = [], rs = [];
      S.forEach(function (x) { if (!x) return; if (x.value != null) vs.push(+x.value); if (x.rpe != null) rs.push(+x.rpe); });
      means.push(vs.length ? vs.reduce(function (a, b) { return a + b; }, 0) / vs.length : null);
      rpeMeans.push(rs.length ? rs.reduce(function (a, b) { return a + b; }, 0) / rs.length : null);
    });
    var kp = '<div class="k">' + means.map(function (m, k) {
      return '<div><small>Série ' + (k + 1) + ' · moy.</small><b style="color:' + SER_COL[k % SER_COL.length] + '">' + (m == null ? '–' : fr(m) + ' ' + unit) + '</b>' +
        '<small>RPE moy. ' + (rpeMeans[k] == null ? '–' : fr(rpeMeans[k])) + '</small></div>';
    }).join('');
    var m1 = means[0], mL = means[means.length - 1], r1 = rpeMeans[0], rL = rpeMeans[rpeMeans.length - 1];
    var dW = m1 != null && mL != null ? mL - m1 : null, dR = r1 != null && rL != null ? rL - r1 : null;
    kp += '<div><small>Écart S1 → S' + means.length + '</small><b>' + (dW == null ? '–' : sgn(dW, unit)) + '</b><small>RPE ' + (dR == null ? '–' : sgn(dR)) + '</small></div></div>';
    var rd = '';
    if (dW != null && m1) {
      var p = dW / m1;
      if (Math.abs(p) <= 0.02 && (dR == null || dR <= 0.5)) rd = 'Les séries se ressemblent : même puissance, même ressenti. Allure bien tenue.';
      else if (Math.abs(p) <= 0.02) rd = 'Même puissance d\'une série à l\'autre, mais RPE plus haut (+' + fr(dR) + ') : la fatigue s\'installe.';
      else if (p < -0.02) rd = 'Puissance en baisse sur la dernière série (' + sgn(dW, unit) + ') : départ trop rapide ou récupération insuffisante.';
      else rd = 'Puissance en hausse sur la dernière série (' + sgn(dW, unit) + ') : marge sous le pied, la cible peut monter.';
    }
    var lg = '<div class="lg" style="flex-wrap:wrap">' + means.map(function (m, k) {
      return '<span><i style="background:' + SER_COL[k % SER_COL.length] + '"></i>Série ' + (k + 1) + '</span>';
    }).join('') + '<span>Axe du bas : n° d\'intervalle dans la série</span></div>';
    return '<div class="ivr">' + (opts.noTitle ? '' : '<div class="t">Récap de séance</div>') + kp +
      charts + lg + (rd ? '<div class="rd">' + rd + '</div>' : '') + '</div>';
  }

  /* sd = sets_data d'un score (tableau ou JSON). Renvoie '' si ce n'est pas un score par intervalles. */
  window.__ivCtx = window.__ivCtx || {};
  window.ivRecapHtml = function (sd, opts) {
    try { if (typeof sd === 'string') sd = JSON.parse(sd); } catch (e) { return ''; }
    if (!Array.isArray(sd) || sd.length < 2 || !sd.some(function (x) { return x && 'rpe' in x; })) return '';
    css();
    opts = opts || {};
    /* Intervalles en plusieurs séries (ex. 2 SETS de 7x 500m) : une ligne de puissance et une ligne de RPE par série */
    var nSer = 0; sd.forEach(function (x) { if (x && x.serie > nSer) nSer = x.serie; });
    if (nSer >= 2) { var hs = seriesHtml(sd, nSer, opts); if (hs) return hs; }
    var unit = (sd[0] && sd[0].unit) || 'W', sum = /^(m|cal)$/.test(unit);
    var str = sd[0] && sd[0].kind === 'str';   // bloc FORCE : charge + RPE par série
    // Allure (course) : valeurs en secondes/km ; barres en vitesse (plus haut = plus rapide), étiquettes en min/km
    var pace = unit === '/km';
    var mmss = function (s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    var lab = function (v) { return pace ? mmss(3600 / v) : fr(v); };
    var vals = sd.map(function (x) { return x.value == null || !(+x.value > 0 || !pace) ? null : pace ? 3600 / +x.value : +x.value; });
    var rpes = sd.map(function (x) { return x.rpe == null ? null : +x.rpe; });
    var vv = vals.filter(function (x) { return x != null; }), rr = rpes.filter(function (x) { return x != null; });
    var n = sd.length, W = 320, H = 162, L = 34, R = 296, B = 140, T = 18;
    var vmax = vv.length ? Math.max.apply(null, vv) : 1, vmin = vv.length ? Math.min.apply(null, vv) : 0;
    var stp = pace ? 1 : 10;
    var lo = Math.max(0, Math.floor(vmin * (pace ? 0.9 : 0.8) / stp) * stp), hi = Math.ceil(vmax * 1.06 / stp) * stp; if (hi <= lo) hi = lo + stp;
    var y = function (v) { return B - (v - lo) / (hi - lo) * (B - T); };
    var yr = function (r) { return B - r / 10 * (B - T); };
    var slot = (R - L) / n, bw = Math.min(46, slot * 0.55);
    var cx = function (i) { return L + slot * (i + 0.5); };
    var g = '';
    [lo, (lo + hi) / 2, hi].forEach(function (v, k) {
      var yy = y(v).toFixed(1);
      g += '<line x1="' + L + '" y1="' + yy + '" x2="' + R + '" y2="' + yy + '" stroke="var(--border)"' + (k ? ' stroke-dasharray="3 4"' : '') + '/>' +
        '<text x="' + (L - 5) + '" y="' + (+yy + 3) + '" fill="var(--muted)" font-size="10" text-anchor="end">' + (pace ? (v > 0 ? mmss(3600 / v) : '') : Math.round(v)) + '</text>';
    });
    g += '<text x="' + (R + 6) + '" y="' + (yr(10) + 3) + '" fill="var(--muted)" font-size="10">10</text><text x="' + (R + 6) + '" y="' + (yr(5) + 3) + '" fill="var(--muted)" font-size="10">5</text>';
    vals.forEach(function (v, i) {
      if (v != null) {
        var yy = y(v);
        g += '<rect x="' + (cx(i) - bw / 2).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (B - yy).toFixed(1) + '" rx="4" fill="var(--accent)" fill-opacity=".85"><title>' + lab(v) + '</title></rect>';
        if (B - yy > 16 && bw >= 20) g += '<text x="' + cx(i).toFixed(1) + '" y="' + (B - 6) + '" fill="#000" font-size="' + (n > 6 ? 9 : 11) + '" font-weight="700" text-anchor="middle">' + lab(v) + '</text>';
      }
      g += '<text x="' + cx(i).toFixed(1) + '" y="' + (B + 16) + '" fill="var(--text2)" font-size="' + (n > 6 ? 9 : 11) + '" text-anchor="middle">' + (n > 6 ? '' : str ? 'S' : 'INT ') + (i + 1) + '</text>';
    });
    var pts = [];
    rpes.forEach(function (r, i) { if (r != null) pts.push(cx(i).toFixed(1) + ',' + yr(r).toFixed(1)); });
    if (pts.length > 1) g += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#ff8c47" stroke-width="2"/>';
    rpes.forEach(function (r, i) {
      if (r == null) return;
      g += '<circle cx="' + cx(i).toFixed(1) + '" cy="' + yr(r).toFixed(1) + '" r="9" fill="' + zoneCol(r) + '"/>' +
        '<text x="' + cx(i).toFixed(1) + '" y="' + (yr(r) + 3.5).toFixed(1) + '" fill="#fff" font-size="' + (String(r).length > 2 ? 8 : 10) + '" font-weight="700" text-anchor="middle">' + fr(r) + '</text>';
    });

    var avg = vv.length ? vv.reduce(function (a, b) { return a + b; }, 0) / vv.length : null;
    var tot = vv.reduce(function (a, b) { return a + b; }, 0);
    var fv = vals[0], lv = vals[n - 1], fR = rpes[0], lR = rpes[n - 1];
    var dW = fv != null && lv != null ? lv - fv : null, dR = fR != null && lR != null ? lR - fR : null;
    if (str) {
      var mx = vv.length ? Math.max.apply(null, vv) : null, ton = 0;
      // reps « 1.1 » / « 2+1 » (cluster, complexe) : on additionne les répétitions
      var nr = function (r) { return String(r == null ? '' : r).split(/[.+]/).reduce(function (a, b) { return a + (parseInt(b, 10) || 0); }, 0); };
      sd.forEach(function (x) { if (x.value != null) ton += nr(x.reps) * +x.value; });
      var kS = '<div class="k">' +
        '<div><small>Charge max</small><b style="color:var(--accent)">' + (mx == null ? '–' : fr(mx) + ' kg') + '</b></div>' +
        '<div><small>Tonnage</small><b>' + (ton ? Math.round(ton) + ' kg' : '–') + '</b></div>' +
        '<div><small>RPE S1 → S' + n + '</small><b style="color:#ff8c47">' + (fR == null || lR == null ? '–' : fr(fR) + ' → ' + fr(lR)) + '</b></div></div>';
      var rdS = '';
      if (dW != null && dR != null) {
        if (dW > 0 && dR <= 0.5) rdS = 'Charge qui monte sans faire grimper le RPE : il reste de la marge.';
        else if (dW > 0) rdS = 'Montée en charge avec un RPE qui suit : progression maîtrisée.';
        else if (dW === 0 && dR >= 1) rdS = 'Charge stable, RPE qui monte de ' + fr(dR) + ' : la fatigue s\'accumule au fil des séries.';
        else if (dW === 0) rdS = 'Charge et RPE stables : séance bien calibrée.';
        else rdS = 'Charge redescendue en fin de séance.';
      }
      if (lR != null && lR >= 9.5) rdS += (rdS ? ' ' : '') + 'Dernière série à RPE ' + fr(lR) + ' : proche du max.';
      return '<div class="ivr">' + (opts.noTitle ? '' : '<div class="t">Récap de séance</div>') + kS +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block" role="img" aria-label="Charge et RPE par série">' + g + '</svg>' +
        '<div class="lg"><span><i style="background:var(--accent)"></i>Charge (kg)</span><span><i style="background:#d8872a;border-radius:50%"></i>RPE (couleur = zone)</span></div>' +
        (rdS ? '<div class="rd">' + rdS + '</div>' : '') + '</div>';
    }
    var k = '<div class="k">' +
      '<div><small>' + (pace ? 'Allure moy.' : sum ? 'Total' : 'Moyenne') + '</small><b style="color:var(--accent)">' + (vv.length ? (pace ? mmss(3600 / avg) + ' /km' : fr(sum ? tot : avg) + ' ' + unit) : '–') + '</b></div>' +
      '<div><small>Écart INT 1 → ' + n + '</small><b>' + (dW == null ? '–' : pace ? sgn(Math.round(3600 / lv - 3600 / fv), 's/km') : sgn(dW, unit)) + '</b></div>' +
      '<div><small>Dérive RPE</small><b style="color:#ff8c47">' + (dR == null ? '–' : sgn(dR)) + '</b></div></div>';

    var rd = '';
    if (dW != null && dR != null && fv) {
      var p = dW / fv;
      if (Math.abs(p) <= 0.03 && dR >= 1.5) {
        // Type de séance lu dans le titre / contenu (VO2max, seuil, tempo…) ; sinon formulation neutre
        var cx0 = String(opts.ctx || (opts.sid && window.__ivCtx && window.__ivCtx[opts.sid]) || '').replace(/<[^>]+>/g, ' ').toUpperCase();
        var kind = /VO2|VMA|PMA/.test(cx0) ? 'sur une séance VO2max' : /SEUIL|THRESHOLD/.test(cx0) ? 'sur une séance au seuil' : /TEMPO/.test(cx0) ? 'sur une séance tempo' : /SPRINT|ANAEROBI|LACTIQUE/.test(cx0) ? 'sur une séance très intense' : 'au fil des intervalles';
        rd = 'Valeur stable, RPE qui monte de ' + fr(dR) + ' : l\'effort s\'accumule, normal ' + kind + '.';
      }
      else if (Math.abs(p) <= 0.03) rd = 'Valeur et RPE stables : effort bien réparti sur tous les intervalles.';
      else if (p < -0.03 && dR >= 0) rd = 'Valeur qui baisse à RPE égal ou plus haut : départ trop rapide ou fatigue.';
      else if (p > 0.03 && dR <= 1) rd = 'Valeur qui monte sans faire grimper le RPE : marge sous le pied, la cible peut monter.';
      else if (p > 0.03) rd = 'Valeur et RPE qui montent ensemble : progression maîtrisée.';
      else rd = 'Valeur qui baisse et RPE qui descend : intervalles de fin en dessous de la cible.';
    }
    return '<div class="ivr">' + (opts.noTitle ? '' : '<div class="t">Récap de séance</div>') + k +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block" role="img" aria-label="Valeur et RPE par intervalle">' + g + '</svg>' +
      '<div class="lg"><span><i style="background:var(--accent)"></i>' + (pace ? 'Allure /km' : unit) + '</span><span><i style="background:#d8872a;border-radius:50%"></i>RPE (couleur = zone)</span></div>' +
      (rd ? '<div class="rd">' + rd + '</div>' : '') + '</div>';
  };
})();
