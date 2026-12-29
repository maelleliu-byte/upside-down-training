/* Analyse d'un profil charge-vitesse — partagée par lv-test.html (onglets Profil, Zones, Orientation)
   et par le profil complet (dossier-export.js, type "lv").
   udtLV.analyse({pts:[{x: kg, y: m/s}], f:{a,b}, rm, mvt, k, name}) → constat, zones, orientation, séances.
   Les charges des zones suivent les vitesses MESURÉES (interpolation entre paliers) ; la droite ne sert
   qu'en dehors de la plage testée. Lecture seule. */
(function () {
  "use strict";
  var DYN = { bsq: [1.10, 1.30], fsq: [1.05, 1.25], bench: [1.10, 1.30], ohp: [1.10, 1.30], dl: [0.95, 1.15] };
  var VAR = {
    bsq: { pause: "PAUSE BACK SQUAT", fmax: "PIN SQUAT", vmax: "JUMP SQUAT ou BOX JUMP", vf: "BANDED BACK SQUAT", masse: "unilatéral, quadriceps, ischios" },
    fsq: { pause: "PAUSE FRONT SQUAT", fmax: "PIN FRONT SQUAT", vmax: "JUMP SQUAT ou BOX JUMP", vf: "BANDED FRONT SQUAT", masse: "quadriceps, haut du dos, gainage" },
    bench: { pause: "PAUSE BENCH PRESS", fmax: "PIN PRESS", vmax: "PLYO PUSH UP ou lancer de MEDBALL", vf: "BANDED BENCH PRESS", masse: "pectoraux, triceps, haut du dos" },
    ohp: { pause: "PAUSE SHOULDER PRESS", fmax: "PIN SHOULDER PRESS", vmax: "lancer de MEDBALL overhead", vf: "PUSH PRESS", masse: "épaules, triceps, haut du dos" },
    dl: { pause: "PAUSE DEADLIFT", fmax: "DEFICIT DEADLIFT", vmax: "BROAD JUMP ou KETTLEBELL SWING", vf: "BANDED DEADLIFT", masse: "ischios, fessiers, dos" }
  };
  // du plus lourd au plus léger, palette de la charte
  var ZONES = [
    { id: "fm", n: "Force maximale", lo: 0, hi: 0.50, vr: "< 0,50 m/s", c: "#E5483B" },
    { id: "fv", n: "Force-vitesse", lo: 0.50, hi: 0.75, vr: "0,50 – 0,75 m/s", c: "#F58A1F" },
    { id: "pm", n: "Puissance max", lo: 0.75, hi: 1.00, vr: "0,75 – 1,00 m/s", c: "#E8C21C" },
    { id: "vf", n: "Vitesse-force", lo: 1.00, hi: 1.30, vr: "1,00 – 1,30 m/s", c: "#22B35E" },
    { id: "vm", n: "Vitesse maximale", lo: 1.30, hi: null, vr: "> 1,30 m/s", c: "#3B8FEA" }
  ];
  function fr(v, d) { return Number(v).toFixed(d == null ? 2 : d).replace(".", ","); }
  function kg(v) { return (Math.round(v * 2) / 2).toString().replace(".", ","); }
  function k0(v) { return String(Math.round(v)); }
  function line(p) {
    var n = p.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    if (n < 2) return null;
    p.forEach(function (q) { sx += q.x; sy += q.y; sxx += q.x * q.x; sxy += q.x * q.y; });
    var den = n * sxx - sx * sx; if (!den) return null;
    var b = (n * sxy - sx * sy) / den;
    return { a: (sy - b * sx) / n, b: b };
  }
  // vitesses décroissantes avec la charge (moyenne des paliers inversés)
  function monotone(pts) {
    var g = pts.map(function (p) { return { x: [p.x], y: p.y, w: 1 }; });
    for (var i = 1; i < g.length; i++) while (i > 0 && g[i].y > g[i - 1].y) {
      var A = g[i - 1], B = g[i];
      g.splice(i - 1, 2, { x: A.x.concat(B.x), y: (A.y * A.w + B.y * B.w) / (A.w + B.w), w: A.w + B.w });
      i--;
    }
    var out = [];
    g.forEach(function (q) { q.x.forEach(function (x) { out.push({ x: x, y: q.y }); }); });
    return out;
  }

  function analyse(src) {
    if (!src || !src.f || !(src.rm > 0) || !src.pts || src.pts.length < 3) return null;
    var pts = src.pts.slice().sort(function (a, b) { return a.x - b.x; }), n = pts.length, rm = src.rm, f = src.f;
    var mono = monotone(pts), first = mono[0], last = mono[n - 1], k = src.k || "bsq", V = VAR[k] || VAR.bsq, lim = DYN[k] || DYN.bsq;
    var hv = n >= 6 && last.x >= rm * 0.85 ? line(pts.slice(-4)) : null; if (hv && !(hv.b < 0)) hv = null;
    var L = function (g, v) { return (v - g.a) / g.b; };
    function loadAt(v) {
      if (v >= first.y) return Math.max(0, Math.min(first.x, L(f, v)));
      if (v <= last.y) return Math.max(last.x, L(hv || f, v));
      for (var i = 1; i < n; i++) if (v >= mono[i].y && v <= mono[i - 1].y) {
        var d = mono[i - 1].y - mono[i].y;
        return d > 0 ? mono[i - 1].x + (mono[i - 1].y - v) / d * (mono[i].x - mono[i - 1].x) : mono[i].x;
      }
      return L(f, v);
    }
    function vAt(x) {
      if (x <= first.x) return x < first.x * 0.9 ? f.a + f.b * x : first.y;
      if (x > last.x) return null;
      for (var i = 1; i < n; i++) if (x <= mono[i].x) return mono[i - 1].y + (x - mono[i - 1].x) / (mono[i].x - mono[i - 1].x) * (mono[i].y - mono[i - 1].y);
      return null;
    }
    // 1RM estimé : sur les paliers lourds quand le test monte à 85 % ou plus, sinon sur la droite
    var e = null;
    if (hv) {
      var es = [3, 4, 5].map(function (m) { var g = line(pts.slice(-m)); return g && g.b < 0 ? L(g, src.mvt) : null; }).filter(function (x) { return x > 0; });
      if (es.length) e = [Math.max(last.x, Math.min.apply(null, es)), Math.max(last.x, Math.max.apply(null, es))];
    }
    if (!e) { var e0 = L(f, src.mvt); e = [e0, e0]; }
    var eTxt = k0(e[0]) === k0(e[1]) ? k0(e[0]) + " kg" : k0(e[0]) + " – " + k0(e[1]) + " kg";
    // forme de la courbe : pente en lourd (4 derniers paliers) / pente en léger (≤ 75 % du RM)
    var li = line(pts.filter(function (p) { return p.x <= rm * 0.75; })), ratio = hv && li && li.b < 0 ? hv.b / li.b : null;
    var wall = ratio != null && ratio >= 2.2, v30 = vAt(rm * 0.3), dyn = v30 >= lim[1] ? 2 : v30 >= lim[0] ? 1 : 0;
    var type = wall ? (dyn ? "vitesse" : "base") : dyn ? "regulier" : "force";
    var peak = pts.reduce(function (m, p) { var w = 9.81 * p.x * p.y; return w > m.w ? { w: w, x: p.x, y: p.y } : m; }, { w: 0 });
    var pct = function (x) { return Math.round(x / rm * 100); };
    var A = pts[n - 3], Z = pts[n - 1], drop = A.y - Z.y;
    var rng = function (lo, hi) { return lo > 1 ? "entre " + kg(lo) + " et " + kg(hi) + " kg" : "jusqu'à " + kg(hi) + " kg"; };

    var zones = ZONES.map(function (z) {
      var o = { id: z.id, n: z.n, vr: z.vr, c: z.c };
      if (z.id === "fm") { var a = loadAt(0.5); o.load = "≥ " + kg(a) + " kg"; o.pc = "≥ " + pct(a) + " % du RM"; o.from = a; }
      else if (z.hi == null) { var b = loadAt(1.3); o.load = b > 1 ? "< " + kg(b) + " kg" : "Sans charge"; o.pc = b > 1 ? "< " + pct(b) + " % du RM" : "sauts, lancers"; o.to = b; }
      else { o.from = loadAt(z.hi); o.to = loadAt(z.lo); var low = !(o.from > 1); o.load = (low ? "< " : kg(o.from) + "–") + kg(o.to) + " kg"; o.pc = (low ? "< " : pct(o.from) + "–") + pct(o.to) + " % du RM"; }
      return o;
    });
    var zfm = zones[0], zfv = zones[1], zpm = zones[2], zvf = zones[3], zvm = zones[4];

    var v70 = vAt(rm * 0.7), heavyV = Z;
    var constat = [];
    constat.push([!dyn ? "Barre lente en léger" : v30 >= (lim[0] + lim[1]) / 2 ? "Barre rapide en léger" : "Vitesse correcte en léger", fr(v30) + " m/s à 30 % du RM" + (v70 != null ? " et " + fr(v70) + " m/s à 70 %" : "") + " (repère à 30 % : " + fr(lim[0]) + " à " + fr(lim[1]) + " m/s)."]);
    if (ratio != null) constat.push(wall
      ? ["Rupture nette en lourd", "De " + kg(A.x) + " à " + kg(Z.x) + " kg, tu perds " + fr(drop) + " m/s : ta vitesse chute environ " + fr(ratio, 0) + " fois plus vite qu'en léger."]
      : ["Perte régulière en lourd", "De " + kg(A.x) + " à " + kg(Z.x) + " kg, tu perds " + fr(drop) + " m/s, sans point de rupture."]);
    constat.push(["Ton max du jour", (hv ? "Tes paliers lourds donnent " : "Ta droite donne ") + eTxt + ", pour un RM de " + kg(rm) + " kg. Dernière barre : " + kg(heavyV.x) + " kg à " + fr(heavyV.y) + " m/s (" + pct(heavyV.x) + " %)."]);
    if (e[0] > rm * 1.02) constat[constat.length - 1][1] += " Ton RM est sans doute dépassé.";

    var O = {
      vitesse: { tag: "Profil vitesse, limité par la force max", big: "PROFIL VITESSE",
        verdict: "Tu es rapide sur presque toute la courbe, mais ta vitesse s'effondre près du max.",
        why: "Tu sais produire de la force vite. Ce qui te manque, c'est d'en produire beaucoup quand la barre ralentit : c'est ta force maximale qui limite ton RM.",
        prio: ["Force maximale en priorité : singles, doubles et clusters à partir de " + kg(zfm.from) + " kg", "Force-vitesse chaque semaine : 3 à 5 reps " + rng(zfv.from, zfv.to), "Vitesse en entretien : sauts ou haltérophilie, une fois par semaine"],
        pr: ["Priorité", "Priorité", "Secondaire", "Entretien", "Entretien"],
        prat: ["2 expositions lourdes par semaine", "Pauses et départs arrêtés (" + V.fmax + ") pour pousser sans élan", "Masse en complément : " + V.masse] },
      force: { tag: "Profil force : solide en lourd, peu dynamique", big: "PROFIL FORCE",
        verdict: "Tu tiens bien les charges lourdes, mais ta barre manque de vitesse en léger.",
        why: "Tu sais pousser à vitesse basse, mais tu n'accélères pas assez les charges légères : c'est le côté vitesse de ta courbe qui a le plus de marge.",
        prio: ["Vitesse-force et vitesse max : 2 séances par semaine, intention maximale", "Puissance : 2 à 3 reps " + rng(zpm.from, zpm.to), "Garder 1 séance de force maximale par semaine"],
        pr: ["Entretien", "Secondaire", "Priorité", "Priorité", "Priorité"],
        prat: ["Sauts et lancers en début de séance, frais", "Élastiques ou chaînes pour accélérer jusqu'en haut", "Arrêter la série quand la vitesse baisse de 10 %"] },
      regulier: { tag: "Profil régulier : monter toute la courbe", big: "PROFIL RÉGULIER",
        verdict: "Ta vitesse baisse régulièrement : pas de rupture, pas de point faible isolé.",
        why: "Quand la courbe est régulière, on ne corrige pas un trou : on la fait monter en entier, avec plus de masse musculaire puis plus de force.",
        prio: ["Construire de la masse : 6 à 10 reps, " + V.masse, "Force-vitesse : 3 à 5 reps " + rng(zfv.from, zfv.to), "Force maximale : 1 à 3 reps à partir de " + kg(zfm.from) + " kg"],
        pr: ["Priorité", "Priorité", "Secondaire", "Entretien", "Entretien"],
        prat: ["Un bloc volume, puis un bloc force", "Un rappel plus léger du mouvement dans la semaine", "Une dose de vitesse pour garder la qualité de barre"] },
      base: { tag: "Base de force à construire", big: "BASE À CONSTRUIRE",
        verdict: "Ta barre est lente en léger et ta vitesse chute en lourd : on construit d'abord la base.",
        why: "Ni la vitesse ni la force max ne ressortent encore. On pose le volume, la technique et l'intention avant de spécialiser.",
        prio: ["Volume propre : 5 à 8 reps, technique identique à chaque rep", "Force-vitesse : 3 à 5 reps " + rng(zfv.from, zfv.to), "Sauts à faible volume pour apprendre à accélérer"],
        pr: ["Secondaire", "Priorité", "Priorité", "Secondaire", "Entretien"],
        prat: ["Intention de vitesse maximale sur chaque rep", "Masse en complément : " + V.masse, "Re-tester avant de spécialiser"] }
    }[type];

    var nm = String(src.name || "").toUpperCase();
    var seances = [
      { z: zfm, titre: V.fmax + " / " + nm, fmt: "5 SETS REST 3:00", txt: "1 à 2 reps à partir de " + kg(zfm.from) + " kg", cible: "< 0,50 m/s" },
      { z: zfv, titre: V.pause, fmt: "5 SETS REST 2:30", txt: "3 reps " + rng(zfv.from, zfv.to), cible: "0,50 – 0,75 m/s · perte max 20 %" },
      { z: zpm, titre: nm, fmt: "6 SETS REST 2:00", txt: "2 à 3 reps " + rng(zpm.from, zpm.to), cible: "0,75 – 1,00 m/s · perte max 10 %" },
      { z: zvf, titre: V.vf, fmt: "8 SETS EVERY 1:15", txt: "2 reps " + rng(zvf.from, zvf.to) + " (résistance comprise)", cible: "1,00 – 1,30 m/s" },
      { z: zvm, titre: V.vmax, fmt: "4 SETS REST 2:00", txt: "3 à 5 reps, poids du corps ou très léger", cible: "> 1,30 m/s, repos complet" }
    ].map(function (s, i) { s.prio = O.pr[i]; return s; });

    return { type: type, tag: O.tag, big: O.big, title: O.tag, verdict: O.verdict, why: O.why, prio: O.prio, prat: O.prat, constat: constat, zones: zones, seances: seances,
      e1: e, e1Txt: eTxt, heavy: !!hv, peak: { w: Math.round(peak.w), x: peak.x, y: peak.y, pc: pct(peak.x) }, pts: pts, mono: mono, rm: rm, mvt: src.mvt, v30: v30, ratio: ratio,
      note: "Repères indicatifs. Charges tirées des vitesses mesurées à chaque palier." + (hv ? " 1RM estimé sur les 3 à 5 paliers les plus lourds : quand la courbe plonge en fin de test, la droite complète le surestime." : "") };
  }
  window.udtLV = { analyse: analyse, ZONES: ZONES };
})();
