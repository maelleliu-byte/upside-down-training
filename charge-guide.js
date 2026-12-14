/* =========================================================================
   GUIDE « COMMENT RENSEIGNER SON RPE ? » — ouvert depuis la saisie de la charge
   (lien « Comment renseigner son RPE ? » à côté du RPE). Règles UDT :
   - charge du bloc = RPE × minutes (UA), on additionne les blocs ;
   - force / sauts / haltéro / gym / bodybuilding : durée du bloc, récup comprises ;
   - WOD : temps du WOD seulement (For Time = ton temps, AMRAP/EMOM = durée
     annoncée, intervalles = repos entre les rounds compris) ;
   - endurance (course, engine) : tout compte, échauffement compris ;
   - échauffement non compté ; mobilité comptée (RPE bas).
   ========================================================================= */
(function () {
  if (window.openChargeGuide) return;
  var RPEC = ['#2E8B57', '#3F9A55', '#6AA84F', '#9DB443', '#C9A93A', '#D98A2B', '#D7712C', '#CF5A30', '#C24A3D', '#A8322B'];

  var CSS = [
    '.cg-ov{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.6);display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:14px 10px 40px}',
    '.cg{width:100%;max-width:720px;background:var(--dark);border:1px solid var(--border2);border-radius:18px;padding:18px 16px 22px;color:var(--text);font:15px/1.55 "DM Sans",sans-serif}',
    '.cg h2,.cg h3{font-family:"Bebas Neue",sans-serif;font-weight:400;letter-spacing:1.5px;line-height:1.05;margin:0}',
    '.cg-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
    '.cg-top h2{font-size:30px}',
    '.cg-x{flex:none;width:40px;height:40px;border-radius:20px;border:1px solid var(--border2);background:var(--card);color:var(--text);cursor:pointer;font-size:14px}',
    '.cg-lead{color:var(--muted);margin:6px 0 16px;font-size:14px}',
    '.cg-f{display:grid;grid-template-columns:1fr auto 1fr auto 1.3fr;align-items:center;gap:8px;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:14px}',
    '.cg-f div{text-align:center}',
    '.cg-f b{display:block;font:400 44px/1 "Bebas Neue",sans-serif}',
    '.cg-f small{display:block;color:var(--muted);font-size:12px;margin-top:3px}',
    '.cg-f i{font:400 28px "Bebas Neue",sans-serif;color:var(--muted);font-style:normal}',
    '.cg-f .ua{background:color-mix(in srgb,var(--accent) 14%,transparent);border-radius:12px;padding:8px 2px}',
    '.cg-f .ua b{color:var(--accent)}',
    '.cg-r-unused{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:8px}',
    '.cg-r div{background:var(--card2);border-radius:12px;padding:10px 12px;font-size:13px}',
    '.cg-r b{display:block;font:400 17px "Bebas Neue",sans-serif;letter-spacing:1px;color:var(--accent)}',
    '.cg-s{margin-top:22px;padding-top:18px;border-top:1px solid var(--border)}',
    '.cg-s h2{font-size:26px;margin-bottom:4px}',
    '.cg-key{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--muted);margin:6px 0}',
    '.cg-key span::before{content:"";display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-1px}',
    '.cg-key .w::before{background:var(--accent)}.cg-key .r::before{background:color-mix(in srgb,var(--accent) 35%,var(--card))}.cg-key .x::before{background:var(--card2);outline:1px dashed var(--muted)}',
    '.cg-b{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;margin-top:8px}',
    '.cg-b h3{font-size:21px}',
    '.cg-b p{margin:2px 0 10px;font-size:13px;color:var(--muted)}',
    '.cg-bar{display:flex;height:30px;border-radius:8px;overflow:hidden;font:700 10.5px "DM Sans",sans-serif}',
    '.cg-bar span{display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden;padding:0 3px}',
    '.cg-bar .w{background:var(--accent);color:var(--on-accent,#000)}',
    '.cg-bar .r{background:color-mix(in srgb,var(--accent) 35%,var(--card));color:var(--text)}',
    '.cg-bar .x{background:repeating-linear-gradient(135deg,var(--card2) 0 6px,transparent 6px 12px);color:var(--muted);border:1px dashed var(--border2)}',
    '.cg-br{display:flex;margin-top:5px;font-size:11.5px;color:var(--muted)}',
    '.cg-br i{font-style:normal;border-top:2px solid var(--accent);padding-top:3px;text-align:center}',
    '.cg-br i.no{border-color:transparent}',
    '.cg-ex{margin-top:8px;font-size:13px;background:var(--card2);border-radius:10px;padding:8px 10px}',
    '.cg-ex b{color:var(--accent)}',
    '.cg-sc{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:3px;margin-top:8px}',
    '.cg-sc div{border-radius:8px;padding:8px 0;text-align:center;color:#fff;font:400 22px/1 "Bebas Neue",sans-serif}',
    '.cg-sl{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;margin-top:8px;font-size:12px}',
    '.cg-sl div{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:7px 8px;color:var(--muted)}',
    '.cg-sl b{display:block;color:var(--text)}',
    '.cg-d{display:grid;gap:7px;margin-top:8px}',
    '.cg-dr{display:grid;grid-template-columns:8.5em 1fr 4.2em;align-items:center;gap:8px;font-size:13px}',
    '.cg-dr small{display:block;color:var(--muted);font-size:11px}',
    '.cg-dr .t{height:22px;border-radius:6px;background:var(--accent)}',
    '.cg-dr.off{color:var(--muted)}.cg-dr.off .t{background:repeating-linear-gradient(135deg,var(--card2) 0 6px,transparent 6px 12px);border:1px dashed var(--border2)}',
    '.cg-dr .v{text-align:right;font-weight:700}',
    '.cg-tot{display:flex;justify-content:space-between;align-items:baseline;margin-top:10px;padding-top:10px;border-top:2px solid var(--accent)}',
    '.cg-tot b{font:400 34px/1 "Bebas Neue",sans-serif;color:var(--accent)}',
    '.cg-t{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:8px}',
    '.cg-t div{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:10px 12px;font-size:13px}',
    '.cg-t b{display:block;margin-bottom:2px}',
    '.cg-ok{display:block;width:100%;margin-top:18px;min-height:46px;border-radius:12px;border:0;background:var(--accent);color:var(--on-accent,#000);font:700 14px "DM Sans",sans-serif;cursor:pointer}',
    '@media(max-width:560px){.cg-f{grid-template-columns:1fr auto 1fr;row-gap:4px}.cg-f .eq{grid-column:1/-1;text-align:center;line-height:.8}.cg-f .ua{grid-column:1/-1}.cg-r,.cg-t{grid-template-columns:1fr}.cg-sl{grid-template-columns:1fr 1fr}}'
  ].join('\n');

  function bar(parts) { return '<div class="cg-bar" aria-hidden="true">' + parts.map(function (p) { return '<span class="' + p[0] + '" style="flex:' + p[1] + (p[3] ? ';opacity:' + p[3] : '') + '">' + (p[2] || '') + '</span>'; }).join('') + '</div>'; }
  function brace(parts) { return '<div class="cg-br" aria-hidden="true">' + parts.map(function (p) { return '<i class="' + (p[1] ? '' : 'no') + '" style="flex:' + p[0] + '">' + (p[1] || '') + '</i>'; }).join('') + '</div>'; }
  var BLOCKS = [
    ['Force · sauts · haltéro · gym', 'Durée totale du bloc : séries + récupérations entre les séries.',
      bar([['x', 2, 'Échauff.'], ['w', 1, 'S1'], ['r', 2, 'récup'], ['w', 1, 'S2'], ['r', 2, 'récup'], ['w', 1, 'S3'], ['r', 2, 'récup'], ['w', 1, 'S4']]) + brace([[2], [10, 'compté']]),
      '5 séries toutes les 3:00 = <b>15 min</b> · RPE 8 → <b>120 UA</b>'],
    ['Bodybuilding · renfo', 'Comme la force : durée du bloc, récupérations comprises.',
      bar([['w', 2, 'Tour 1'], ['r', 1, '45"'], ['w', 2, 'Tour 2'], ['r', 1, '45"'], ['w', 2, 'Tour 3']]) + brace([[8, 'compté']]),
      '3 tours, repos 45" = <b>12 min</b> · RPE 6 → <b>72 UA</b>'],
    ['WOD', 'Seulement le temps du WOD. For Time : ton temps. AMRAP / EMOM : la durée annoncée. Intervalles : travail + repos entre les rounds.',
      bar([['x', 4, 'Échauff. + mise en place'], ['w', 5, 'AMRAP 15:00']]) + brace([[4], [5, 'compté']]) +
      '<div style="height:10px"></div>' + bar([['w', 4, '4:00'], ['r', 2, '2:00'], ['w', 4, '4:00'], ['r', 2, '2:00'], ['w', 4, '4:00']]) + brace([[16, 'compté, repos entre les rounds inclus']]),
      'For Time fini en 11:11 = <b>11 min</b> · RPE 9 → <b>99 UA</b>'],
    ['Endurance · course · engine', 'Tout compte : échauffement + séance + récupérations + retour au calme.',
      bar([['w', 3, 'Échauff.', '.7'], ['w', 2, 'Fract.'], ['r', 1], ['w', 2, 'Fract.'], ['r', 1], ['w', 2, 'Fract.'], ['w', 2, 'Calme', '.7']]) + brace([[13, 'compté']]),
      'Séance de 50 min échauffement compris · RPE 6 → <b>300 UA</b>'],
    ['Mobilité', 'Compte aussi : durée totale du bloc. Le RPE est souvent bas, c\'est normal.',
      bar([['w', 1, 'Mobilité 10 min']]) + brace([[1, 'compté']]),
      '10 min · RPE 2 → <b>20 UA</b>']
  ];
  var DAY = [['Échauffement', 0, 15, true], ['Force · back squat', 8, 15], ['WOD · AMRAP 15', 9, 15], ['Bodybuilding', 6, 10], ['Mobilité', 2, 10]];

  function html() {
    var max = Math.max.apply(null, DAY.map(function (b) { return b[1] * b[2]; })), tot = 0;
    var day = DAY.map(function (b) {
      var off = b[3], ua = off ? 0 : b[1] * b[2]; tot += ua;
      var w = off ? 30 : Math.max(5, 100 * ua / max);
      return '<div class="cg-dr' + (off ? ' off' : '') + '"><span>' + b[0] + '<small>' + (off ? 'non compté' : 'RPE ' + b[1] + ' × ' + b[2] + ' min') + '</small></span><div class="t" style="width:' + w + '%"></div><span class="v">' + (off ? '—' : ua + ' UA') + '</span></div>';
    }).join('');
    return '<div class="cg" role="dialog" aria-modal="true" aria-labelledby="cg-t">' +
      '<div class="cg-top"><h2 id="cg-t">Comment renseigner son RPE</h2><button type="button" class="cg-x" aria-label="Fermer">✕</button></div>' +
      '<p class="cg-lead">Après chaque bloc : une note d\'effort (RPE) et une durée. L\'app multiplie les deux : c\'est la charge du bloc, en unités arbitraires (UA). Les blocs s\'additionnent sur la journée, par modalité.</p>' +
      '<div class="cg-f" role="img" aria-label="RPE 7 multiplié par 20 minutes égale 140 UA"><div><b>7</b><small>RPE du bloc</small></div><i>×</i><div><b>20</b><small>minutes</small></div><i class="eq">=</i><div class="ua"><b>140 UA</b><small>charge du bloc</small></div></div>' +
      '<div class="cg-s" style="border-top:0;padding-top:0;margin-top:16px"><h2>Les règles d\'or</h2><div class="cg-t">' +
      '<div><b>Un bloc = une saisie</b>Force, WOD, course, mobilité… chaque bloc a son RPE et sa durée.</div>' +
      '<div><b>Note à chaud</b>Juste après le bloc (ou dans les 30 min), en pensant au bloc entier, pas seulement à la fin.</div>' +
      '<div><b>Échauffement</b>Jamais compté, sauf en endurance où il fait partie de la séance.</div>' +
      '<div><b>Bloc écourté</b>Mets la durée réellement faite, pas celle prévue.</div>' +
      '<div><b>Honnête, pas héroïque</b>RPE 10 = tu n\'aurais pas pu faire une rep de plus.</div>' +
      '<div><b>Séance hors prog</b>Ajoute-la aussi (footing, match, rando) : tout ce qui fatigue compte.</div>' +
      '<div style="grid-column:1/-1"><b>Sois régulier</b>Toujours la même façon de compter : c\'est la constance qui rend ta courbe de charge fiable.</div></div></div>' +
      '<div class="cg-s"><h2>Quelle durée compter ?</h2><div class="cg-key"><span class="w">Travail</span><span class="r">Récupération</span><span class="x">Non compté</span></div>' +
      BLOCKS.map(function (b) { return '<div class="cg-b"><h3>' + b[0] + '</h3><p>' + b[1] + '</p>' + b[2] + '<div class="cg-ex">' + b[3] + '</div></div>'; }).join('') + '</div>' +
      '<div class="cg-s"><h2>L\'échelle RPE</h2>' +
      '<div class="cg-sc">' + RPEC.map(function (c, i) { return '<div style="background:' + c + '">' + (i + 1) + '</div>'; }).join('') + '</div>' +
      '<div class="cg-sl"><div><b>1–2</b>Très facile</div><div><b>3–4</b>Facile</div><div><b>5–6</b>Modéré</div><div><b>7–8</b>Soutenu / dur</div><div><b>9–10</b>Très dur / maximal</div></div></div>' +
      '<div class="cg-s"><h2>Exemple d\'une journée</h2><div class="cg-d">' + day + '</div><div class="cg-tot"><span>Charge du jour</span><b>' + tot + ' UA</b></div><p class="cg-lead" style="margin:6px 0 0;font-size:12px">Exemple fictif, pour illustrer le calcul.</p></div>' +
      '<button type="button" class="cg-ok">J\'ai compris</button></div>';
  }

  window.openChargeGuide = function () {
    if (!document.getElementById('cg-css')) { var st = document.createElement('style'); st.id = 'cg-css'; st.textContent = CSS; document.head.appendChild(st); }
    var prev = document.activeElement, ov = document.createElement('div');
    ov.className = 'cg-ov'; ov.id = 'cg-ov'; ov.innerHTML = html();
    function close() { document.removeEventListener('keydown', key); ov.remove(); try { prev && prev.focus && prev.focus(); } catch (e) {} }
    function key(e) { if (e.key === 'Escape') close(); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('.cg-x').onclick = close;
    ov.querySelector('.cg-ok').onclick = close;
    document.addEventListener('keydown', key);
    document.body.appendChild(ov);
    setTimeout(function () { ov.querySelector('.cg-x').focus(); }, 30);
  };
})();
