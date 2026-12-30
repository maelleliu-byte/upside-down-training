/* Analyse d'un profil charge-vitesse — partagée par lv-test.html (onglets Profil, Zones, Orientation)
   et par le profil complet (dossier-export.js, type "lv").
   udtLV.analyse({pts:[{x: kg, y: m/s}], f:{a,b}, rm, mvt, k, name}) → constat, zones, orientation, séances.
   Les charges des zones suivent les vitesses MESURÉES (interpolation entre paliers) ; la droite ne sert
   qu'en dehors de la plage testée. Lecture seule. */
(function () {
  "use strict";
  var DYN = { bsq: [1.10, 1.30], fsq: [1.05, 1.25], bench: [1.10, 1.30], ohp: [1.10, 1.30], dl: [0.95, 1.15] };
  var VAR = {
    bsq: { pause: "PAUSE BACK SQUAT", fmax: "PIN BACK SQUAT", vmax: "JUMP SQUAT ou BOX JUMP", vf: "BANDED BACK SQUAT", masse: "unilatéral, quadriceps, ischios" },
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

    // point de rupture : premier palier lourd à partir duquel chaque palier suivant plonge (≥ 1,8 fois la pente en léger)
    var brk = null;
    if (wall) {
      for (var q = n - 2; q >= 1 && mono[q].x >= rm * 0.7; q--) {
        if ((mono[q + 1].y - mono[q].y) / (mono[q + 1].x - mono[q].x) > 1.8 * li.b) break;
        brk = mono[q];
      }
      brk = brk || mono[n - 3];
      brk = { x: brk.x, y: brk.y, pc: pct(brk.x), loss: Math.round((brk.y - last.y) / brk.y * 100), before: Math.round((v30 - brk.y) / v30 * 100) };
    }
    var v70 = vAt(rm * 0.7), bp = brk ? brk.pc : 85, pw = function (p) { return 9.81 * p.x * p.y; };
    var gap = Math.round((lim[0] - v30) / lim[0] * 100), pLast = Math.round((1 - pw(Z) / peak.w) * 100);
    var cVit = !dyn ? ["Déficit de vitesse à 30 % du RM", fr(v30) + " m/s, soit " + Math.max(1, gap) + " % sous le bas du repère (" + fr(lim[0]) + " à " + fr(lim[1]) + " m/s)" + (v70 != null ? ". À 70 % : " + fr(v70) + " m/s." : ".")]
      : wall ? ["Rapide jusqu'à " + bp + " % du RM", fr(v30) + " m/s à 30 %" + (v70 != null && bp > 75 ? ", " + fr(v70) + " m/s à 70 %" : "") + " et encore " + fr(brk.y) + " m/s à " + bp + " % (" + kg(brk.x) + " kg)."]
        : [v30 >= (lim[0] + lim[1]) / 2 ? "Barre rapide en léger" : "Vitesse correcte en léger", fr(v30) + " m/s à 30 % du RM" + (v70 != null ? " et " + fr(v70) + " m/s à 70 %" : "") + " (repère à 30 % : " + fr(lim[0]) + " à " + fr(lim[1]) + " m/s)."];
    var cRupt = wall && ["Rupture nette à " + bp + " % du RM", "De " + bp + " à " + pct(Z.x) + " % (" + kg(brk.x) + " à " + kg(Z.x) + " kg), tu perds " + brk.loss + " % de ta vitesse. De 30 à " + bp + " %, tu en perds " + brk.before + " %."];
    var cReg = ["Perte régulière en lourd", "De " + kg(A.x) + " à " + kg(Z.x) + " kg, tu perds " + fr(drop) + " m/s, sans point de rupture."];
    var cPow = ["Puissance : pic à " + pct(peak.x) + " % du RM", Math.round(peak.w) + " W à " + kg(peak.x) + " kg." + (pLast >= 10 ? " À " + pct(Z.x) + " %, tu ne produis plus que " + Math.round(pw(Z)) + " W, soit " + pLast + " % de moins." : "")];
    var cMax = ["Ton max du jour", (hv ? "Tes paliers lourds donnent " : "Ta droite donne ") + eTxt + ", pour un RM de " + kg(rm) + " kg. Dernière barre : " + kg(Z.x) + " kg à " + fr(Z.y) + " m/s (" + pct(Z.x) + " %)." + (hv && e[0] > rm * 1.02 ? " Ton RM est sans doute dépassé." : "")];
    var cInc = ["Force maximale non évaluée", "Le test s'arrête à " + pct(Z.x) + " % du RM : il faut monter à 90 % ou plus pour la situer."];
    var constat = !hv ? [cVit, cPow, cInc] : { vitesse: [cVit, cRupt, cPow], base: [cVit, cRupt, cPow], regulier: [cVit, cReg, cMax], force: [cVit, cReg, cPow] }[type];

    var O = {
      vitesse: { tag: "Profil vitesse, limité par la force max", big: "PROFIL VITESSE",
        verdict: "Tu es rapide sur toute la courbe. Cependant, ta vitesse s'effondre dès " + bp + " % de ton RM.",
        why: "Tu as un développement très important de la vitesse sur le spectre force-vitesse. Il te manque de l'exposition aux barres lourdes : c'est ta force maximale, au-dessus de " + bp + " %, qui limite la progression de ton RM.",
        lire: ["La rupture de pente à " + bp + " % montre la qualité à travailler :", "ta force maximale."],
        prio: ["Force maximale en priorité : singles, doubles et clusters à partir de " + kg(zfm.from) + " kg", "Force-vitesse chaque semaine : 3 à 5 reps " + rng(zfv.from, zfv.to), "Vitesse en entretien : sauts ou haltérophilie, une fois par semaine"],
        pr: ["Priorité", "Priorité", "Secondaire", "Entretien", "Entretien"],
        prat: ["2 expositions lourdes par semaine", "Pauses et départs arrêtés (" + V.fmax + ") pour pousser sans élan", "Masse en complément : " + V.masse] },
      force: { tag: "Profil force, limité par la vitesse", big: "PROFIL FORCE",
        verdict: hv ? "Tu es solide sur les barres lourdes. Cependant, ta vitesse est en retrait dès les charges légères." : "Ta vitesse de barre est en retrait dès les charges légères.",
        why: (hv ? "Ta force maximale est bien exprimée au regard de ta vitesse. " : "") + "Il te manque de l'exposition aux charges légères et explosives : c'est ta capacité à accélérer la barre qui limite ta production de puissance.",
        lire: ["Ta courbe démarre bas sur les charges légères :", "la qualité à travailler est la vitesse."],
        prio: ["Vitesse-force et vitesse maximale : 2 séances par semaine, intention maximale", "Puissance : 2 à 3 reps " + rng(zpm.from, zpm.to), "Force maximale en entretien : 1 séance par semaine"],
        pr: ["Entretien", "Secondaire", "Priorité", "Priorité", "Priorité"],
        prat: ["Sauts et lancers en début de séance, sans fatigue", "Élastiques ou chaînes pour accélérer sur toute l'amplitude", "Arrêt de la série dès 10 % de perte de vitesse"] },
      regulier: { tag: "Travailler l'ensemble du continuum de force", big: "PROFIL RÉGULIER",
        verdict: hv ? "Ta vitesse de barre baisse régulièrement : pas de rupture, pas de point faible isolé." : "Ta vitesse de barre baisse régulièrement sur les charges testées.",
        why: "Ta courbe est équilibrée : aucune qualité n'est en retrait. Pour progresser, on la fait monter en entier, avec plus de masse musculaire, puis plus de force.",
        lire: ["La forme de ta courbe est équilibrée :", "tu dois travailler sur l'ensemble du spectre."],
        prio: ["Construire de la masse : travail accessoire, développement des muscles principaux et isolation", "Travail de force-vitesse", "Travail de force maximale"],
        pr: ["Priorité", "Priorité", "Secondaire", "Entretien", "Entretien"],
        prat: ["Un bloc volume, puis un bloc force", "Un rappel plus léger du mouvement dans la semaine", "Une dose de vitesse pour garder la qualité de barre"] },
      base: { tag: "Construire la base de force et de vitesse", big: "BASE À CONSTRUIRE",
        verdict: "Ta vitesse est en retrait dès les charges légères, puis elle s'effondre à " + bp + " % de ton RM.",
        why: "Les deux extrémités de ton spectre force-vitesse sont à développer. On construit d'abord une base solide (volume, technique, intention de vitesse) avant de spécialiser le travail.",
        lire: ["Départ bas et rupture de pente à " + bp + " % :", "on développe l'ensemble du spectre."],
        prio: ["Volume technique : 5 à 8 reps, exécution identique à chaque rep", "Force-vitesse : 3 à 5 reps " + rng(zfv.from, zfv.to), "Sauts à faible volume pour développer l'accélération"],
        pr: ["Secondaire", "Priorité", "Priorité", "Secondaire", "Entretien"],
        prat: ["Intention de vitesse maximale sur chaque rep", "Masse en complément : " + V.masse, "Nouveau test avant de spécialiser"] }
    }[type];

    var nm = String(src.name || "").toUpperCase();
    var saut = /^(bench|ohp)$/.test(k) ? "THROWS" : "JUMPS", choix = { bench: "plyo push up ou medball chest throw", ohp: "medball overhead throw ou push press à vide" }[k] || "CMJ, high box jump, long jump ou approach jump";
    // puissance max : départ arrêté sur pins (le deadlift part déjà arrêté) ; charges calculées sur le mouvement testé, donc à ajuster à la vitesse
    var pin = k === "dl" ? nm : V.fmax, pinCh = k === "dl" ? "charge" : "repère, à ajuster à la vitesse";
    var seances = [
      { z: zfm, titre: nm, fmt: "2 à 6 SETS REST 3:00 à 4:00", txt: "1 à 3 reps à partir de " + kg(zfm.from) + " kg", cible: "< 0,50 m/s" },
      { z: zfv, titre: V.pause, fmt: "3 à 5 SETS REST 2:00 à 3:00", txt: "3 à 5 reps " + rng(zfv.from, zfv.to), cible: "0,50 – 0,75 m/s · perte max 20 %" },
      { z: zpm, titre: pin, fmt: "4 à 6 SETS REST 2:00", txt: "2 à 3 reps " + rng(zpm.from, zpm.to), cible: "0,75 – 1,00 m/s · perte max 10 %" },
      { z: zvf, titre: V.vf, fmt: "6 à 10 SETS EVERY 1:15", txt: "2 reps " + rng(zvf.from, zvf.to) + " (résistance comprise)", cible: "1,00 – 1,30 m/s" },
      { z: zvm, titre: saut, fmt: "4 à 6 SETS REST 2:00", txt: "1 à 3 reps, poids du corps ou très léger", cible: "> 1,30 m/s, repos complet" }
    ].map(function (s, i) { s.prio = O.pr[i]; return s; });

    // séances clés : une fiche par séance (profil complet), charges tirées des zones de l'athlète
    // sets : [min, max] · v : vitesses types des reps d'une série · min : reps au minimum (les suivantes sont optionnelles) · mid : repère intermédiaire · saut : reps explosives enchaînées
    var jump = { bench: "PLYO PUSH UP", ohp: "MEDBALL THROW" }[k] || "BROAD JUMP";
    var span = function (z) { return z.from > 1 ? kg(z.from) + " – " + kg(z.to) + " kg" : "≤ " + kg(z.to) + " kg"; };
    var cles = [
      { z: zfm, titre: nm, fmt: "2 à 6 SETS REST 3:00 à 4:00", reps: "1 à 3 reps", sets: [2, 6], v: [0.44, 0.34, 0.31], min: 1, mid: 0.35, stats: [["≥ " + kg(zfm.from) + " kg", "charge"], ["< 0,50", "vitesse cible (m/s)"], ["RPE 8 – 9", "sans aller à l'échec"]],
        adapt: ["Développement de la force maximale", "Recrutement des unités motrices les plus puissantes", "Tolérance aux charges proches du max"], releve: "Monte la charge tant que la barre reste propre. Une rep qui bloque : on s'arrête là." },
      { z: zfm, titre: nm + " CLUSTER", tag: "cluster", fmt: "3 à 6 SETS REST 3:00", reps: "1.1.1 · 15\" entre rep", sets: [3, 6], v: [0.45, 0.42, 0.38], mid: 0.35, stats: [["≥ " + kg(zfm.from) + " kg", "charge"], ["< 0,50", "vitesse cible (m/s)"], ["15\"", "repos entre chaque rep"]],
        adapt: ["Plus de reps lourdes, avec maintien de la qualité", "Vitesse de barre maintenue malgré la charge", "Volume de force maximale avec moins de fatigue"], releve: "Barre reposée entre chaque rep. Chaque rep est exécutée comme un single." },
      { z: zfv, titre: V.pause, tag: "pause", fmt: "3 à 5 SETS REST 2:00 à 3:00", reps: "3 à 5 reps", sets: [3, 5], v: [0.68, 0.65, 0.62, 0.59, 0.55], min: 3, stats: [[span(zfv), "charge"], ["0,50 – 0,75", "vitesse cible (m/s)"], ["20 %", "perte de vitesse max"]],
        adapt: ["Force dans les positions les plus exigeantes", "Accélération après la pause, sans rebond", "Lien entre force maximale et puissance"], releve: "Pause marquée, puis intention maximale. Série arrêtée à 20 % de perte de vitesse." },
      { z: zfv, titre: "CONTRASTE", tag: "contraste", fmt: "3 à 6 SETS REST 2:30 à 3:00", reps: "2 " + nm + " + 3 " + jump, sets: [3, 6], v: [0.65, 0.59], saut: 3, stats: [[span(zfv), "charge"], ["0,50 – 0,75", "vitesse cible (m/s)"], ["10 %", "perte de vitesse max"]],
        adapt: ["Transfert de la force vers l'explosivité", "Vitesse de production de force", "Qualité du geste explosif après une charge lourde"], releve: "Le " + jump.toLowerCase() + " s'enchaîne juste après la barre, avec une intention maximale." },
      { z: zpm, titre: pin, fmt: "4 à 6 SETS REST 2:00", reps: "2 à 3 reps", sets: [4, 6], v: [0.95, 0.90, 0.85], min: 2, stats: [[span(zpm), pinCh], ["0,75 – 1,00", "vitesse cible (m/s)"], ["10 %", "perte de vitesse max"]],
        adapt: ["Puissance maximale, autour du pic mesuré (" + kg(peak.x) + " kg)", "Accélération de la barre sur toute l'amplitude", "Répétition d'efforts puissants avec peu de fatigue"], releve: "Concentre-toi rep par rep : intention de vitesse maximale sur chacune." },
      { z: zvf, titre: V.vf, fmt: "6 à 10 SETS EVERY 1:15", reps: "2 reps", sets: [6, 10], v: [1.23, 1.13], stats: [[span(zvf), "charge, résistance comprise"], ["1,00 – 1,30", "vitesse cible (m/s)"], ["10 %", "perte de vitesse max"]],
        adapt: ["Vitesse de production de force", "Accélération jusqu'en fin de mouvement", "Coordination rapide, sans fatigue excessive"], releve: "Accélère jusqu'en haut. Si la barre ralentit, on allège." },
      { z: zvm, titre: saut, fmt: "4 à 6 SETS REST 2:00", reps: "1 à 3 reps", sets: [4, 6], v: [1.62, 1.58, 1.53], min: 1, stats: [["Très léger", "poids du corps ou à vide"], ["> 1,30", "vitesse cible (m/s)"], ["Complet", "repos entre les séries"]],
        adapt: ["Vitesse maximale d'exécution", "Explosivité et élasticité musculaire", "Fraîcheur nerveuse, à placer en début de séance"], releve: "Au choix : " + choix + ". Toujours sans fatigue." }
    ];
    cles.forEach(function (s) { s.prio = O.pr[zones.indexOf(s.z)]; });
    // espaces insécables : pas d'unité seule en début de ligne
    var nb = function (t) { return Array.isArray(t) ? t.map(nb) : String(t).replace(/ (kg|%|m\/s|W|RM|:)(?=[\s.,;:)]|$)/g, "\u00a0$1").replace(/ – /g, "\u00a0–\u00a0"); };
    ["verdict", "why", "prio", "prat", "lire"].forEach(function (k) { O[k] = nb(O[k]); }); constat = nb(constat);
    return { type: type, tag: O.tag, big: O.big, title: O.tag, verdict: O.verdict, why: O.why, prio: O.prio, prat: O.prat, lire: O.lire, brk: brk, constat: constat, zones: zones, seances: seances, cles: cles,
      e1: e, e1Txt: eTxt, heavy: !!hv, peak: { w: Math.round(peak.w), x: peak.x, y: peak.y, pc: pct(peak.x) }, pts: pts, mono: mono, rm: rm, mvt: src.mvt, v30: v30, ratio: ratio,
      note: "Repères indicatifs. Charges tirées des vitesses mesurées à chaque palier." + (hv ? " 1RM estimé sur les 3 à 5 paliers les plus lourds : quand la courbe plonge en fin de test, la droite complète le surestime." : "") };
  }
  window.udtLV = { analyse: analyse, ZONES: ZONES };
})();
