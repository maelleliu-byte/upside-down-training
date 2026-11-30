/* ============================================================================
 * kids-scaling.js — Scaling Kids & Teens pour Upside Down Training
 * ----------------------------------------------------------------------------
 * Convertit un WOD adulte pour une tranche d'âge et l'affiche dans la carte de
 * la séance (programme Kids), avec ses blocs de scaling.
 *
 * POSE : une ligne dans index.html, APRÈS wellness.js
 *
 * PRINCIPE : l'âge ne change JAMAIS le mouvement. Le mouvement dépend du
 * niveau (RX / Inter / Scaled / Fondation), écrit par la coach : un enfant de
 * 7 ans en RX fait les toes-to-bar du RX.
 *
 * Ce que l'âge change, chacun avec son coefficient par tranche :
 *   · la charge
 *   · les calories et les distances (rameur, ski, bike, fentes, portés…)
 *   · la distance de course (réduite plus légèrement)
 *   · le nombre de répétitions — seulement sur les WOD où la coach l'active
 *   · la hauteur de box et la hauteur de cible au wall ball
 * Le time cap n'est pas touché. Les séances Force et Weightlifting (écrites
 * en pourcentages) et les lignes en % ne sont jamais scalées.
 *
 * Réglages persistés dans la table `kids_scaling_config` (ligne unique),
 * retouches manuelles et option « reps » dans la colonne `kids` des séances.
 * ========================================================================== */
(function(){
'use strict';

/* ========================= CONFIG ========================= */

/* Programmes où le bloc s'affiche. La prog Training reste intacte. */
var PROGS = ['kids'];

/* Ratios ♂/♀ : −30 % sur les charges, −20 % sur les calories. */
var RATIO_CHARGE = 0.70, RATIO_CAL = 0.80;

/* Tranches d'âge.
   k     = part de la charge adulte (14-15 et 16-17 = coefficients CrossFit Games)
   kvol  = calories et distances hors course
   krun  = distance de course
   kreps = répétitions, sur les WOD où l'option est activée
   box   = hauteur ♂/♀ en cm (pas de baisse à partir de 10-11 ans)
   cible = hauteur de cible wall ball en m */
var CATS = [
  {id:'6-7',  nom:'6-7 ans',  fede:'Poussins', k:0.21,kvol:0.50,krun:0.70,kreps:0.60,box:[40,30],cible:1.8},
  {id:'8-9',  nom:'8-9 ans',  fede:'Pupilles', k:0.26,kvol:0.60,krun:0.80,kreps:0.70,box:[50,40],cible:2.0},
  {id:'10-11',nom:'10-11 ans',fede:'Benjamins',k:0.34,kvol:0.75,krun:0.90,kreps:0.80,box:[60,50],cible:2.2},
  {id:'12-13',nom:'12-13 ans',fede:'Minimes',  k:0.47,kvol:0.90,krun:1,   kreps:0.90,box:[60,50],cible:2.5},
  {id:'14-15',nom:'14-15 ans',fede:'Cadets',   k:0.67,kvol:1,   krun:1,   kreps:1,   box:[60,50],cible:2.7},
  {id:'16-17',nom:'16-17 ans',fede:'Juniors',  k:1,   kvol:1,   krun:1,   kreps:1,   box:[60,50],cible:3.0}
];
var CHAMPS_CAT = ['k','kvol','krun','kreps','box','cible'];
var JEUNES = ['6-7','8-9','10-11','12-13'];

/* Niveaux = les blocs de la séance. Le texte de chaque niveau est celui écrit
   par la coach ; l'âge n'y change que les chiffres. */
var NIVEAUX = [
  {id:'rx',nom:'RX',source:'content'},
  {id:'inter',nom:'Intermédiaire',source:'scaling_inter'},
  {id:'scaled',nom:'Scaled',source:'scaling_scaled'},
  {id:'fond',nom:'Fondation',source:'scaling_foundation'}
];
var NIV_BASE='rx';
/* Tranche de référence : identique à l'adulte, donc au bloc affiché tel quel. */
var CAT_BASE='16-17';

/* Types de séance jamais scalés : les blocs de force sont en pourcentages. */
var SANS_SCALING = ['strength','weightlifting'];

/* Régime de charge selon le type de séance.
   'auto' = déduit des répétitions · metcon = plein · lourd = −15 % · max = −20 %. */
var REGIMES = {
  wod:'metcon', strength:'lourd', weightlifting:'max', gymnastics:'metcon',
  renforcement:'lourd', bodybuilding:'lourd', skill:'metcon', warmup:'metcon',
  mobility:'metcon', engine:'metcon', run:'metcon'
};

/* Matériel disponible — à remplacer par l'inventaire réel du club. */
var RACKS = {
  barre:[1,5,7.5,10,12.5,15,17.5,20,22.5,25,27.5,30,32.5,35,37.5,40,42.5,45,47.5,50,52.5,55,57.5,60,65,70,75,80,85,90,95,100,105,110,120,130,140,150],
  db:[2,3,4,5,6,7.5,8,9,10,12,12.5,14,15,16,17.5,18,20,22.5,25,27.5,30,32.5,35,40],
  kb:[4,6,8,10,12,16,20,24,28,32],
  wb:[2,3,4,5,6,7,9,10,12],
  sac:[5,10,15,20,25,30,35,40,50,60,70]
};

/* Mots qui désignent une course : la distance suit krun et non kvol. */
var RUN_LEX=/\b(run|runs|running|course|courir|sprint|shuttle)\b/i;

/* Une paire "40/30" sans unité n'est lue comme une charge que sur une ligne
   de mouvement chargé — sinon "21-15-9" deviendrait des kilos. */
var CHARGE_LEX = /snatch|clean|jerk|thrust|deadlift|soulev|squat|press|swing|lunge|fente|carry|port[ée]|wall ?ball|dumb+ell|\bdb\b|haltère|kettlebell|\bkb\b|sandbag|\bsac\b|d-?ball|worm|barre|\bbar\b|overhead|\bohs\b|sdhp|farmer|devil|hang|complex|\b\d\s*[x×]\s*\d/i;

/* Paire « 28/20 » qui n'est ni des calories, ni des mètres, ni des cm. */
var PAIRE_NUE=/(^|[^\d.,\/])\d+(?:[.,]\d+)?\s*\/\s*\d+(?:[.,]\d+)?(?![\d.,\/])(?!\s*(?:cal|m\b|cm|"|kg|lb))/i;

/* Ligne du WOD d'origine à laquelle se rapporte une ligne de scaling :
   celle qui partage le plus de mots, parmi les lignes chargées ; à défaut,
   la seule ligne chargée du WOD. */
function ligneContexte(l,contexte){
  var mots=function(x){return x.toLowerCase().replace(/<[^>]*>/g,' ').match(/[a-zà-ÿ0-9]+/g)||[];};
  var mine=mots(l).filter(function(w){return !/^\d+(?:[.,]\d+)?$/.test(w);});
  var best='',score=0,chargees=[];
  for(var i=0;i<contexte.length;i++){
    var c=contexte[i];
    if(!CHARGE_LEX.test(c)||!/\d+(?:[.,]\d+)?\s*\/\s*\d/.test(c))continue;
    chargees.push(c);
    var m=mots(c),n=0;
    for(var j=0;j<mine.length;j++){if(m.indexOf(mine[j])>=0)n++;}
    if(n>score){score=n;best=c;}
  }
  if(best)return best;
  return chargees.length===1?chargees[0]:'';
}

/* Valeurs d'usine, pour le bouton « Rétablir » du panneau Outils. */
function figerCats(){
  var o={};
  for(var i=0;i<CATS.length;i++){
    var c={};
    for(var j=0;j<CHAMPS_CAT.length;j++)c[CHAMPS_CAT[j]]=CATS[i][CHAMPS_CAT[j]];
    o[CATS[i].id]=c;
  }
  return JSON.parse(JSON.stringify(o));
}
var USINE = JSON.parse(JSON.stringify({cats:figerCats(),regimes:REGIMES}));

/* ======================= MOTEUR ======================= */

var M1='\u0001',M2='\u0002',L1='\u0003',L2='\u0004';
function num(s){return parseFloat(String(s).replace(',','.'));}
function nb(v){return (Math.round(v*10)/10).toString().replace('.',',');}
var SEP='\\s*[\\/\\-]\\s*';

function snap(cible,rack){
  if(cible<=rack[0])return rack[0];
  var best=rack[0];
  for(var i=0;i<rack.length;i++){if(rack[i]<=cible*1.02)best=rack[i];}
  return best;
}
function fmtLoad(v,type){return (type==='barre'&&v<=1)?'PVC':nb(v)+' kg';}
/* Mots qui désignent franchement un travail à la barre. Sert de garde-fou :
   sans eux, une charge légère ne doit pas devenir « PVC ». */
var BARRE_LEX=/barre|barbell|snatch|clean|jerk|thruster|deadlift|soulev|squat|press|overhead squat|\bohs\b|complex|\bbar\b/i;

function equipOf(ligne){
  var l=ligne.toLowerCase();
  /* Mots explicites d'abord : ils l'emportent toujours. */
  if(/wall ?ball|\bwb\b|médecine|medecine|med ?ball/.test(l))return 'wb';
  if(/kettlebell|\bkb\b/.test(l))return 'kb';
  if(/sandbag|sac lesté|sac\b|\bd-?ball|worm/.test(l))return 'sac';
  if(/dumb+ell|\bdb\b|haltères?\b|devil press/.test(l))return 'db';
  /* « 2x 22.5/15 » sans engin nommé = une paire d'haltères : c'est la
     convention d'écriture de la prog. La ligne peut dire OVERHEAD LUNGE
     ou FARMER LUNGE sans jamais nommer l'haltère. */
  if(/\b\d\s*[x×]\s*\d/.test(l)||/farmer/.test(l))return 'db';
  /* Rien d'explicite et aucun mot de barre : on évite le rack barre, sinon une
     charge d'enfant tombe sur le PVC alors que c'est du travail à l'haltère. */
  if(!BARRE_LEX.test(l))return 'db';
  return 'barre';
}
function repsOf(ligne){
  var mx=ligne.match(/(\d+)\s*[x×]\s*(\d+)/);
  if(mx)return parseInt(mx[2],10);
  if(/\b(1\s*rm|max|pr|amrap 1)\b/i.test(ligne))return 1;
  var m=ligne.match(/(?:^|\s)(\d{1,3})(?:\s*-\s*\d{1,3})*\s/);
  return m?parseInt(m[1],10):12;
}
function intensiteDe(reps,mode){
  if(mode==='metcon')return {k:1,lbl:'metcon'};
  if(mode==='lourd')return {k:0.85,lbl:'lourd'};
  if(mode==='max')return {k:0.80,lbl:'max'};
  if(reps<=2)return {k:0.80,lbl:'max'};
  if(reps<=5)return {k:0.85,lbl:'lourd'};
  return {k:1,lbl:'metcon'};
}
function safe(str,re,fn){
  return str.split(/(\u0003[^\u0004]*\u0004)/).map(function(seg){
    return seg.charAt(0)===L1?seg:seg.replace(re,fn);
  }).join('');
}
function escapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function brut(t){return t.split(M1).join('').split(M2).join('').split(L1).join('').split(L2).join('');}

/* Nettoie le HTML éventuel du champ content (l'éditeur accepte du <br>). */
function enTexte(html){
  if(!/<[a-z][\s\S]*>/i.test(html))return String(html||'');
  var d=document.createElement('div');
  d.innerHTML=String(html).replace(/<br\s*\/?>/gi,'\n').replace(/<\/(p|div|li)>/gi,'\n');
  return (d.textContent||'').replace(/\n{3,}/g,'\n\n').trim();
}


function profil(categorieId){
  var cat=parId(CATS,categorieId);
  if(!cat)return null;
  return {categorie:cat,k:cat.k,kvol:cat.kvol,krun:cat.krun,kreps:cat.kreps,
          box:cat.box,cible:cat.cible,jeune:JEUNES.indexOf(cat.id)>=0};
}

/* Nombre de répétitions réduit : au moins 1, jamais plus que l'original. */
function repsReduites(v,k){
  var n=parseInt(v,10);
  return Math.min(n,Math.max(1,Math.round(n*k)));
}
/* Ce qui suit un nombre en tête de ligne et qui n'est PAS une répétition. */
var PAS_REPS=/^\s*(?:rounds?|rds?|rft|tours?|sets?|s[ée]ries?|min|minutes?|mn|sec|secondes?|s\b|m\b|km\b|cal|calories?|kg|lbs?|cm|x\b|×)/i;

/**
 * Convertit un texte de WOD pour une tranche d'âge.
 * o.categorie : id de tranche · o.intensite : régime · o.reps : réduire les reps
 * o.contexte  : WOD d'origine (pour retrouver l'engin d'une ligne de scaling)
 */
function scaleWod(texte,o){
  var p=profil(o.categorie);
  if(!p)return null;
  var contexte=o.contexte?String(o.contexte).split('\n').filter(function(x){return x.trim();}):[];
  var intensite=o.intensite||'auto', avecReps=!!o.reps&&p.kreps<1;
  var flags={};

  var lignes=String(texte||'').split('\n').map(function(ligne){
    if(!ligne.trim())return ligne;
    var l=ligne;

    l=l.replace(/♀\s*(\d+(?:[.,]\d+)?)\s*(?:kg|lb)?\s*[\/|,•·–—-]?\s*♂\s*(\d+(?:[.,]\d+)?)\s*(kg|lb)/gi,function(m,f,h,u){return h+'/'+f+' '+u;});
    l=l.replace(/♂\s*(\d+(?:[.,]\d+)?)\s*(?:kg|lb)?\s*[\/|,•·–—-]?\s*♀\s*(\d+(?:[.,]\d+)?)\s*(kg|lb)/gi,function(m,h,f,u){return h+'/'+f+' '+u;});

    /* Ligne en pourcentages (bloc de force) : rien à convertir. */
    if(/\d\s*%/.test(l))return l;

    /* Ligne de scaling sans engin nommé (« 40m 28/20 », « 30/20 ») : on
       retrouve la ligne du WOD qu'elle allège pour savoir de quoi il s'agit. */
    var ctx=(!CHARGE_LEX.test(l)&&PAIRE_NUE.test(l))?ligneContexte(l,contexte):'';
    var equip=equipOf(ctx||l), rack=RACKS[equip]||RACKS.barre;
    var inten=intensiteDe(repsOf(l),intensite);
    if(inten.lbl==='max'&&p.jeune)flags.max=true;
    var kInt=inten.lbl==='metcon'?1:(p.jeune?0.85:inten.k);
    var k=p.k*kInt;

    /* Répétitions — d'abord, tant que la ligne est encore brute. */
    if(avecReps){
      if(/^\s*\d{1,3}(\s*-\s*\d{1,3})+\s*(?:reps?)?\s*$/i.test(l)){
        l=safe(l,/\d{1,3}/g,function(v){return L1+repsReduites(v,p.kreps)+L2;});
      }else{
        var mr=l.match(/^(\s*)(\d{1,3})(\s+)(?=[A-Za-zÀ-ÿ])/);
        if(mr&&!PAS_REPS.test(l.slice(mr[0].length))){
          l=mr[1]+L1+repsReduites(mr[2],p.kreps)+L2+mr[3]+l.slice(mr[0].length);
        }
      }
    }

    /* Cible wall ball — avant les distances */
    if(equip==='wb'){
      if(/cible/i.test(l))l=safe(l,/cible\s*\d+(?:[.,]\d+)?\s*m/gi,L1+'cible '+nb(p.cible)+' m'+L2);
      else if(p.cible<3)l=l.replace(/\s*$/,' '+L1+'(cible '+nb(p.cible)+' m)'+L2);
    }

    /* Calories — premier nombre ♂, second ♀ ; valeur unique : ♀ = ♂ −20 % */
    var cal=function(v){return Math.max(3,Math.round(num(v)*p.kvol));};
    if(p.kvol<1){
      l=safe(l,new RegExp('(\\d+)'+SEP+'(\\d+)\\s*(?:cal|calories?)\\b','gi'),function(m,a,b){return L1+cal(a)+'/'+cal(b)+' cal'+L2;});
      l=safe(l,/(\d+)\s*(?:cal|calories?)\b/gi,function(m,a){return L1+cal(a)+'/'+cal(num(a)*RATIO_CAL)+' cal'+L2;});
    }

    /* Distances : la course suit krun, le reste kvol. */
    var kd=RUN_LEX.test(l)?p.krun:p.kvol;
    if(kd<1){
      var dist=function(v){return Math.max(10,Math.round((num(v)*kd)/10)*10);};
      l=safe(l,new RegExp('(\\d+)'+SEP+'(\\d+)\\s*m(?![a-zà-ÿ])','gi'),function(m,a,b){return L1+dist(a)+'/'+dist(b)+' m'+L2;});
      l=safe(l,/(\d+)\s*m(?![a-zà-ÿ])/gi,function(m,a){return L1+dist(a)+' m'+L2;});
      l=safe(l,/(\d+(?:[.,]\d+)?)\s*km\b/gi,function(m,a){return L1+dist(num(a)*1000)+' m'+L2;});
    }

    /* Hauteur de box, proportionnelle à 60/50 cm */
    if(/box|step[- ]?up/i.test(l)){
      l=safe(l,new RegExp('(\\d+(?:[.,]\\d+)?)'+SEP+'(\\d+(?:[.,]\\d+)?)\\s*(cm|")','gi'),function(m,a,b,u){
        var c=/"/.test(u)?2.54:1;
        return L1+Math.max(15,Math.round((p.box[0]*num(a)*c/60)/5)*5)+'/'+Math.max(15,Math.round((p.box[1]*num(b)*c/50)/5)*5)+' cm'+L2;
      });
      l=safe(l,/(\d+(?:[.,]\d+)?)\s*(cm|")/gi,function(m,a,u){
        var r=num(a)*(/"/.test(u)?2.54:1)/60;
        var h=Math.max(15,Math.round((p.box[0]*r)/5)*5), f=Math.max(15,Math.round((p.box[1]*r)/5)*5);
        return L1+(h===f?h+' cm':h+'/'+f+' cm')+L2;
      });
    }

    /* Charges. À coefficient 1,00 la valeur écrite est conservée telle quelle. */
    var exact=(k===1);
    var conv=function(v,u){
      var val=num(v)*(/lb/i.test(u)?0.4536:1)*k;
      return exact?val:snap(val,rack);
    };
    var paire=function(nh,nf){return L1+'♂/♀ '+(nh===nf?fmtLoad(nh,equip):fmtLoad(nh,equip)+' / '+fmtLoad(nf,equip))+L2;};

    l=safe(l,new RegExp('(?:[♀♂]\\s*)?(\\d+(?:[.,]\\d+)?)'+SEP+'(\\d+(?:[.,]\\d+)?)\\s*(kgs?|lbs?)\\b','gi'),
      function(m,a,b,u){return paire(conv(a,u),conv(b,u));});

    l=safe(l,/([♀♂]\s*)?(\d+(?:[.,]\d+)?)\s*(kgs?|lbs?)\b/gi,function(m,g,a,u){
      var base=num(a)*(/lb/i.test(u)?0.4536:1);
      var refH=(g&&g.indexOf('♀')>=0)?base/RATIO_CHARGE:base;
      return paire(exact?refH*k:snap(refH*k,rack),snap(refH*RATIO_CHARGE*k,rack));
    });

    if(CHARGE_LEX.test(l)||ctx){
      l=safe(l,/(^|[^\d.,\/])(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)(?![\d.,\/])/g,function(m,pre,a,b){
        return pre+paire(exact?num(a)*k:snap(num(a)*k,rack),exact?num(b)*k:snap(num(b)*k,rack));
      });
    }
    return l;
  });

  var marque=lignes.join('\n');
  return {
    texte:brut(marque),
    html:escapeHtml(marque)
      .split(M1).join('<span class="udtk-sub">').split(M2).join('</span>')
      .split(L1).join('<span class="udtk-load">').split(L2).join('</span>')
      .replace(/\n/g,'<br>'),
    flags:flags, k:p.k, box:p.box, cible:p.cible, categorie:p.categorie, reps:avecReps
  };
}

/* ======================= AFFICHAGE ======================= */

var STYLE_ID='udtk-style';
var CSS=
/* La barre de boutons vit dans l'en-tête de la carte, sur la ligne du badge,
   du timer et de la date : elle ne mange pas la place du WOD. Elle défile
   horizontalement quand l'écran est trop étroit. */
'.udtk{flex:1 1 auto;min-width:0;margin:0 10px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}'+
'.udtk::-webkit-scrollbar{display:none}'+
'.session-header:has(.udtk)>span:last-child{white-space:nowrap;flex:0 0 auto}'+
'.udtk-pills{display:flex;flex-wrap:nowrap;gap:5px;align-items:center;width:max-content}'+
'.udtk-pill{font:inherit;font-size:11px;font-weight:800;letter-spacing:.01em;padding:6px 10px;border-radius:7px;border:1px solid var(--border,rgba(255,255,255,.18));background:var(--card2,rgba(255,255,255,.04));color:var(--text,#e6edf3);cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent}'+
'.udtk-pill.on{background:var(--accent,#2dd4bf);border-color:var(--accent,#2dd4bf);color:#0b1512}'+
/* Le bloc WOD quand il affiche une tranche d\'âge : liseré + bandeau. */
'.udtk-on{border-left:3px solid var(--accent,#2dd4bf);padding-left:11px}'+
'.udtk-ban{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}'+
'.udtk-age{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--accent,#2dd4bf)}'+
'.udtk-tag{font-size:9px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--purple,#bc8cff);border:1px solid currentColor;border-radius:4px;padding:1px 5px}'+
'.udtk-meta{font-size:10px;color:var(--muted,#8b949e);font-variant-numeric:tabular-nums}'+
'.udtk-voie{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted,#8b949e);margin-top:8px;flex-wrap:wrap}'+
'.udtk-voie label{display:flex;align-items:center;gap:6px;cursor:pointer}'+
/* Les adaptations s'écrivent exactement comme le reste du WOD. */
'.udtk-load,.udtk-sub{font:inherit;color:inherit;background:none;padding:0}'+
'.udtk-note{font-size:10.5px;color:var(--muted,#8b949e);margin-top:7px;line-height:1.5}'+
'.udtk-alerte{display:block;color:var(--red,#f85149);margin-bottom:4px}'+
'.udtk-actions{display:flex;gap:6px;align-items:center;margin-left:auto}'+
'.udtk-ico{font:inherit;font-size:12px;line-height:1;background:transparent;border:0;color:var(--muted,#8b949e);cursor:pointer;padding:2px 4px;border-radius:4px}'+
'.udtk-ico:hover{color:var(--accent,#2dd4bf)}'+
'.udtk-edit{width:100%;min-height:150px;font:inherit;font-size:12px;line-height:1.65;color:var(--text,#e6edf3);background:var(--card,rgba(0,0,0,.25));border:1px solid var(--accent,#2dd4bf);border-radius:6px;padding:8px;resize:vertical}'+
'.udtk-btns{display:flex;gap:6px;margin-top:7px;flex-wrap:wrap}'+
'.udtk-btn{font:inherit;font-size:11px;font-weight:700;padding:6px 12px;border-radius:6px;border:1px solid var(--border,rgba(255,255,255,.18));background:transparent;color:var(--muted,#8b949e);cursor:pointer}'+
'.udtk-btn.primaire{background:var(--accent,#2dd4bf);border-color:var(--accent,#2dd4bf);color:#0b1512}'+
'.udtk-btn.danger{color:var(--red,#f85149)}';

function injecterStyle(){
  if(document.getElementById(STYLE_ID))return;
  var st=document.createElement('style');
  st.id=STYLE_ID; st.textContent=CSS;
  document.head.appendChild(st);
}

/* ---- Retouches manuelles (colonne jsonb `kids`) ---- */

function estAdmin(){
  try{
    var p=window.currentProfile||(typeof currentProfile!=='undefined'?currentProfile:null);
    return !!(p&&p.role==='admin');
  }catch(e){return false;}
}
function retouches(s){
  var k=s&&s.kids;
  if(typeof k==='string'){try{k=JSON.parse(k);}catch(e){k=null;}}
  return (k&&typeof k==='object')?k:{};
}
function retouche(s,catId,nivId){
  var r=retouches(s);
  return (r[catId]&&typeof r[catId][nivId]==='string')?r[catId][nivId]:null;
}
/* Option « réduire les reps », séance par séance. Désactivée par défaut. */
function repsDe(s){return retouches(s)._reps===true;}
async function ecrireKids(s,maj){
  var r=retouches(s);
  maj(r);
  var vide=true;
  for(var kk in r){if(Object.prototype.hasOwnProperty.call(r,kk)){vide=false;break;}}
  var payload=vide?null:r;
  var table=s.athlete_id?'personal_sessions':'sessions';
  var res=await sb.from(table).update({kids:payload}).eq('id',s.id);
  if(res&&res.error)throw res.error;
  s.kids=payload;
}
function enregistrerRetouche(s,catId,nivId,texte){
  return ecrireKids(s,function(r){
    if(texte===null){
      if(r[catId]){delete r[catId][nivId];
        var reste=false;for(var z in r[catId]){if(Object.prototype.hasOwnProperty.call(r[catId],z))reste=true;}
        if(!reste)delete r[catId];}
    }else{
      if(!r[catId])r[catId]={};
      r[catId][nivId]=texte;
    }
  });
}
function enregistrerReps(s,actif){
  return ecrireKids(s,function(r){
    if(actif)r._reps=true; else delete r._reps;
  });
}

/* Texte écrit à la main dans la séance pour un niveau donné, s'il existe. */
function texteEcrit(s,niveau){
  if(!niveau||niveau.source==='content')return '';
  return enTexte(s[niveau.source]||'').trim();
}

function parId(liste,id){
  for(var i=0;i<liste.length;i++){if(liste[i].id===id)return liste[i];}
  return null;
}

/* Contenu d'origine de la carte, par séance : le WOD et chacun de ses blocs de
   scaling, tels qu'ils sont écrits. C'est ce qu'on remet en 16-17. */
var ORIGINE={};

/* Classe du bloc de scaling dans la carte → niveau correspondant. */
var BLOCS_SCALING=[
  {cls:'scaling-block-inter',niv:'inter'},
  {cls:'scaling-block-scaled',niv:'scaled'},
  {cls:'scaling-block-found',niv:'fond'}
];

/**
 * Barre de boutons : uniquement les tranches d'âge. Elle se glisse dans la
 * carte, entre le titre et le WOD. Un appui repeint le WOD ET ses blocs de
 * scaling, qui restent en dessous comme sur n'importe quelle séance.
 */
function barreKids(s,catId){
  var cat=parId(CATS,catId)||parId(CATS,CAT_BASE)||CATS[CATS.length-1];
  var pills='';
  for(var i=CATS.length-1;i>=0;i--){
    pills+='<button type="button" class="udtk-pill age'+(CATS[i].id===cat.id?' on':'')+'"'+
      ' data-udtk-age="'+CATS[i].id+'" data-udtk-sid="'+s.id+'">'+CATS[i].id+'</button>';
  }
  return '<div class="udtk" data-udtk-card="'+s.id+'" data-sel-cat="'+cat.id+'">'+
    '<div class="udtk-pills">'+pills+'</div></div>';
}

/**
 * Ce que doit afficher le bloc WOD (RX) pour une tranche d'âge.
 * 16-17 : le contenu d'origine de la séance, inchangé.
 */
function metaDe(cat,s){
  return 'charge ×'+cat.k.toFixed(2)+' · cal/dist ×'+cat.kvol.toFixed(2)+
    ' · course ×'+cat.krun.toFixed(2)+(repsDe(s)?' · reps ×'+cat.kreps.toFixed(2):'')+
    ' · box '+cat.box[0]+'/'+cat.box[1]+' cm';
}
function contenuKids(s,catId){
  var cat=parId(CATS,catId)||parId(CATS,CAT_BASE)||CATS[CATS.length-1];
  if(cat.id===CAT_BASE)return {html:(ORIGINE[s.id]||{}).wod||'',base:true};

  var perso=retouche(s,cat.id,NIV_BASE), corps;
  if(perso!==null){
    corps=escapeHtml(perso).replace(/\n/g,'<br>');
  }else{
    var r=scaleWod(enTexte(s.content||''),{categorie:cat.id,
          intensite:REGIMES[s.type]||'auto',reps:repsDe(s)});
    if(!r)return {html:(ORIGINE[s.id]||{}).wod||'',base:true};
    corps=r.html;
  }

  var outils='';
  if(estAdmin()){
    outils='<span class="udtk-actions">'+
      (perso!==null?'<button type="button" class="udtk-ico" title="Revenir au scaling automatique" data-udtk-reset="1" data-udtk-cat="'+cat.id+'" data-udtk-niv="'+NIV_BASE+'" data-udtk-sid="'+s.id+'">↺</button>':'')+
      '<button type="button" class="udtk-ico" title="Modifier" data-udtk-edit="1" data-udtk-cat="'+cat.id+'" data-udtk-niv="'+NIV_BASE+'" data-udtk-sid="'+s.id+'">✏️</button>'+
    '</span>';
  }

  var html='<div class="udtk-ban"><span class="udtk-age">'+cat.nom+'</span>'+
      (perso!==null?'<span class="udtk-tag">modifié</span>':'')+
      (estAdmin()?'<span class="udtk-meta">'+metaDe(cat,s)+'</span>':'')+outils+'</div>'+
    '<div class="udtk-wod">'+corps+'</div>'+
    (estAdmin()?repsLigne(s):'');

  return {html:html,base:false};
}

/**
 * Texte d'un bloc de scaling (Inter, Scaled, Fondation) pour une tranche
 * d'âge : le texte de la coach, avec les chiffres adaptés à l'âge.
 */
function scalingKids(s,catId,nivId){
  var cat=parId(CATS,catId);
  var niveau=parId(NIVEAUX,nivId);
  if(!cat||!niveau)return null;
  var ecrit=texteEcrit(s,niveau);
  if(!ecrit)return null;
  if(cat.id===CAT_BASE)return null;
  var r=scaleWod(ecrit,{categorie:cat.id,intensite:REGIMES[s.type]||'auto',
        reps:repsDe(s),contexte:enTexte(s.content||'')});
  return r?r.html:null;
}

/* Option « réduire les reps » sous le WOD, pour l'admin. */
function repsLigne(s){
  return '<div class="udtk-voie"><label><input type="checkbox" data-udtk-reps="1" data-udtk-sid="'+s.id+'"'+
    (repsDe(s)?' checked':'')+'> Réduire les répétitions selon l\'âge sur ce WOD</label></div>';
}

var CACHE={};

/* Tranche d'âge affichée, lue dans le DOM. */
function selection(sid){
  var h=document.querySelector('[data-udtk-card="'+sid+'"]');
  return (h&&h.getAttribute('data-sel-cat'))||CAT_BASE;
}

/* Repeint le bloc WOD, ses blocs de scaling, et la barre de boutons. */
function rafraichir(sid,catId){
  var s=CACHE[sid]; if(!s)return;
  var barre=document.querySelector('[data-udtk-card="'+sid+'"]');
  var zone=document.querySelector('[data-udtk-zone="'+sid+'"]');
  if(!barre||!zone)return;
  var orig=ORIGINE[sid]||{sc:{}};

  var c=contenuKids(s,catId);
  zone.innerHTML=c.html;
  zone.classList.toggle('udtk-on',!c.base);

  /* Les blocs de scaling suivent la même tranche d'âge. */
  for(var i=0;i<BLOCS_SCALING.length;i++){
    var nivId=BLOCS_SCALING[i].niv;
    var el=document.querySelector('[data-udtk-sc="'+sid+'-'+nivId+'"]');
    if(!el)continue;
    var neufTexte=c.base?null:scalingKids(s,catId,nivId);
    el.innerHTML=(neufTexte!=null)?neufTexte:((orig.sc||{})[nivId]||el.innerHTML);
  }

  var neuf=document.createElement('div');
  neuf.innerHTML=barreKids(s,catId);
  if(neuf.firstElementChild)barre.replaceWith(neuf.firstElementChild);
}

/* Tranche d'âge ouverte par défaut : celle de l'enfant connecté (date de
   naissance du profil), sinon 16-17. Le coach reste toujours sur 16-17. */
function catDefaut(){
  if(estAdmin())return CAT_BASE;
  var p=null;
  try{p=window.currentProfile||null;}catch(e){}
  if(!p||!p.birth_date)return CAT_BASE;
  var b=new Date(p.birth_date); if(isNaN(b))return CAT_BASE;
  var n=new Date(), a=n.getFullYear()-b.getFullYear(), m=n.getMonth()-b.getMonth();
  if(m<0||(m===0&&n.getDate()<b.getDate()))a--;
  for(var i=0;i<CATS.length;i++){
    var bornes=CATS[i].id.split('-');
    if(a>=+bornes[0]&&a<=+bornes[1])return CATS[i].id;
  }
  return a<6?CATS[0].id:CAT_BASE;
}

/* Glisse la barre de boutons dans la carte, juste au-dessus du bloc WOD. */
function injecterBarre(s,html){
  var d=document.createElement('div');
  d.innerHTML=html;
  var zone=d.querySelector('.session-content');
  if(!zone)return html;

  var memo={wod:zone.innerHTML,sc:{}};
  zone.setAttribute('data-udtk-zone',s.id);

  /* On repère les blocs de scaling de la carte pour pouvoir les convertir
     eux aussi, et savoir quoi y remettre en 16-17. */
  for(var i=0;i<BLOCS_SCALING.length;i++){
    var t=d.querySelector('.'+BLOCS_SCALING[i].cls+' .scaling-text');
    if(!t)continue;
    memo.sc[BLOCS_SCALING[i].niv]=t.innerHTML;
    t.setAttribute('data-udtk-sc',s.id+'-'+BLOCS_SCALING[i].niv);
  }
  ORIGINE[s.id]=memo;

  /* Profil enfant : la carte s'ouvre directement sur sa tranche d'âge. */
  var defaut=catDefaut();
  if(defaut!==CAT_BASE){
    var c=contenuKids(s,defaut);
    zone.innerHTML=c.html;
    if(!c.base)zone.classList.add('udtk-on');
    for(var j=0;j<BLOCS_SCALING.length;j++){
      var el=d.querySelector('[data-udtk-sc="'+s.id+'-'+BLOCS_SCALING[j].niv+'"]');
      var neuf=el&&scalingKids(s,defaut,BLOCS_SCALING[j].niv);
      if(neuf!=null&&el)el.innerHTML=neuf;
    }
  }

  /* Dans l'en-tête, après le badge de type : les boutons ne prennent aucune
     ligne au WOD et restent au même endroit quoi qu'affiche la carte. */
  var hdr=d.querySelector('.session-header'), badge=hdr&&hdr.querySelector('.badge');
  if(badge)badge.insertAdjacentHTML('afterend',barreKids(s,defaut));
  else if(hdr)hdr.insertAdjacentHTML('afterbegin',barreKids(s,defaut));
  else zone.insertAdjacentHTML('beforebegin',barreKids(s,defaut));
  return d.innerHTML;
}
function toast(msg){
  try{if(typeof showToast==='function'){showToast(msg);return;}}catch(e){}
}
function concerne(s){
  if(!s||!s.id||!s.programme_id)return false;
  if(SANS_SCALING.indexOf(String(s.type||'').toLowerCase())>=0)return false;
  var prog=null;
  try{if(typeof getProgById==='function')prog=getProgById(s.programme_id);}catch(e){}
  if(!prog)return false;
  var slug=(prog.slug||'').toLowerCase(), nom=(prog.name||'').toLowerCase();
  for(var i=0;i<PROGS.length;i++){
    if(slug.indexOf(PROGS[i])>=0||nom.indexOf(PROGS[i])>=0)return true;
  }
  return false;
}

/* Option reps */
document.addEventListener('change',function(e){
  var cb=e.target.closest?e.target.closest('[data-udtk-reps]'):null;
  if(!cb)return;
  var sid=cb.getAttribute('data-udtk-sid'), s=CACHE[sid];
  if(!s)return;
  var cat=selection(sid);
  enregistrerReps(s,cb.checked)
    .then(function(){rafraichir(sid,cat);})
    .catch(function(err){cb.checked=!cb.checked;toast('❌ Enregistrement impossible');if(window.console)console.error('[kids-scaling]',err);});
},true);

/* Onglets, crayon, enregistrer, annuler, réinitialiser */
document.addEventListener('click',function(e){
  if(!e.target.closest)return;

  var bAge=e.target.closest('[data-udtk-age]');
  if(bAge){
    e.preventDefault(); e.stopPropagation();
    rafraichir(bAge.getAttribute('data-udtk-sid'),bAge.getAttribute('data-udtk-age'));
    return;
  }

  var crayon=e.target.closest('[data-udtk-edit]');
  if(crayon){
    e.preventDefault(); e.stopPropagation();
    var sid=crayon.getAttribute('data-udtk-sid'),
        cat=crayon.getAttribute('data-udtk-cat'),
        niv=crayon.getAttribute('data-udtk-niv');
    var s=CACHE[sid]; if(!s)return;
    var hote=crayon.closest('[data-udtk-zone]');
    if(!hote)return;
    var zone=hote.querySelector('.udtk-wod');
    if(!zone||hote.querySelector('.udtk-edit'))return;

    var perso=retouche(s,cat,niv), txt=perso;
    if(txt===null){
      var gen=scaleWod(enTexte(s.content||''),{categorie:cat,
            intensite:REGIMES[s.type]||'auto',reps:repsDe(s)});
      txt=gen?gen.texte:'';
    }
    var ta=document.createElement('textarea');
    ta.className='udtk-edit'; ta.value=txt; ta.spellcheck=false;
    ta.dataset.sid=sid; ta.dataset.cat=cat; ta.dataset.niv=niv;
    var btns=document.createElement('div');
    btns.className='udtk-btns';
    btns.innerHTML='<button type="button" class="udtk-btn primaire" data-udtk-save="1">Enregistrer</button>'+
                   '<button type="button" class="udtk-btn" data-udtk-cancel="1">Annuler</button>'+
                   (perso!==null?'<button type="button" class="udtk-btn danger" data-udtk-reset="1" data-udtk-sid="'+sid+'" data-udtk-cat="'+cat+'" data-udtk-niv="'+niv+'">Réinitialiser</button>':'');
    zone.innerHTML=''; zone.appendChild(ta); zone.appendChild(btns);
    ta.focus();
    return;
  }

  var save=e.target.closest('[data-udtk-save]');
  if(save){
    e.preventDefault(); e.stopPropagation();
    var ta2=save.closest('.udtk-wod').querySelector('.udtk-edit');
    var s2=CACHE[ta2.dataset.sid]; if(!s2)return;
    save.disabled=true; save.textContent='…';
    enregistrerRetouche(s2,ta2.dataset.cat,ta2.dataset.niv,ta2.value)
      .then(function(){toast('✅ Scaling enregistré');rafraichir(ta2.dataset.sid,ta2.dataset.cat);})
      .catch(function(err){
        save.disabled=false; save.textContent='Enregistrer';
        toast('❌ Enregistrement impossible');
        if(window.console)console.error('[kids-scaling]',err);
      });
    return;
  }

  var cancel=e.target.closest('[data-udtk-cancel]');
  if(cancel){
    e.preventDefault(); e.stopPropagation();
    var ta3=cancel.closest('.udtk-wod').querySelector('.udtk-edit');
    rafraichir(ta3.dataset.sid,ta3.dataset.cat);
    return;
  }

  var reset=e.target.closest('[data-udtk-reset]');
  if(reset){
    e.preventDefault(); e.stopPropagation();
    var sid4=reset.getAttribute('data-udtk-sid'),
        cat4=reset.getAttribute('data-udtk-cat'),
        niv4=reset.getAttribute('data-udtk-niv');
    var s4=CACHE[sid4]; if(!s4)return;
    enregistrerRetouche(s4,cat4,niv4,null)
      .then(function(){toast('↺ Scaling automatique rétabli');rafraichir(sid4,cat4);})
      .catch(function(err){toast('❌ Réinitialisation impossible');if(window.console)console.error('[kids-scaling]',err);});
    return;
  }
},true);

/* ======================= PATCH buildSessionCard ======================= */

if(!window.__patchBound_kidsScaling){
  window.__patchBound_kidsScaling=true;

  var brancher=function(){
    if(typeof window.buildSessionCard!=='function')return false;
    var orig=window.buildSessionCard;
    window.buildSessionCard=async function(s){
      var html=await orig.apply(this,arguments);
      try{
        if(concerne(s)){
          CACHE[s.id]=s;
          injecterStyle();
          html=injecterBarre(s,html);
        }
      }catch(err){if(window.console)console.warn('[kids-scaling]',err);}
      return html;
    };
    return true;
  };

  if(!brancher()){
    var essais=0;
    var tmr=setInterval(function(){if(brancher()||++essais>40)clearInterval(tmr);},100);
    document.addEventListener('studio:ready',brancher);
  }
}

/* ================= RÉGLAGES (table kids_scaling_config) ================= */

/* cfg.cats accepte l'ancien format (un nombre = coefficient de charge).
   Les anciennes clés grille / echelles / niveaux / voies sont ignorées :
   l'âge ne touche plus au mouvement. */
function appliquerConfig(cfg){
  if(!cfg||typeof cfg!=='object')return;
  var i;
  if(cfg.cats)for(i=0;i<CATS.length;i++){
    var v=cfg.cats[CATS[i].id];
    if(typeof v==='number'){if(v>0)CATS[i].k=v;continue;}
    if(!v||typeof v!=='object')continue;
    ['k','kvol','krun','kreps','cible'].forEach(function(f){
      if(typeof v[f]==='number'&&v[f]>0)CATS[i][f]=v[f];
    });
    if(v.box&&v.box.length===2&&v.box[0]>0&&v.box[1]>0)CATS[i].box=[+v.box[0],+v.box[1]];
  }
  if(cfg.regimes)for(var t in cfg.regimes){
    if(Object.prototype.hasOwnProperty.call(cfg.regimes,t))REGIMES[t]=cfg.regimes[t];
  }
}

async function chargerConfig(){
  try{
    var r=await sb.from('kids_scaling_config').select('config').eq('id',1).single();
    if(r&&r.data&&r.data.config)appliquerConfig(r.data.config);
  }catch(e){if(window.console)console.warn('[kids-scaling] config non chargée',e);}
  var vus=document.querySelectorAll('[data-udtk-card]');
  for(var i=0;i<vus.length;i++){
    var sid=vus[i].getAttribute('data-udtk-card');
    rafraichir(sid,selection(sid));
  }
}

async function sauverConfig(cfg){
  var maj={config:cfg,updated_at:new Date().toISOString()};
  try{
    var u=window.currentUser||(typeof currentUser!=='undefined'?currentUser:null);
    if(u)maj.updated_by=u.id;
  }catch(e){}
  var res=await sb.from('kids_scaling_config').update(maj).eq('id',1);
  if(res&&res.error)throw res.error;
  appliquerConfig(cfg);
}

/* ================= PANNEAU DANS « 🧰 OUTILS » ================= */

var TYPES={wod:'WOD',strength:'Force',weightlifting:'Weightlifting',gymnastics:'Gymnastics',
  renforcement:'Renforcement',bodybuilding:'Bodybuilding',skill:'Skill',warmup:'Échauffement',
  mobility:'Mobilité',engine:'Engine',run:'Run'};
var REGIME_LBL={auto:'Auto (reps)',metcon:'Metcon — coef plein',lourd:'Lourd — −15 %',max:'Max — −20 %'};

function styleReglages(){
  if(document.getElementById('udtk-cfg-style'))return;
  var st=document.createElement('style');
  st.id='udtk-cfg-style';
  st.textContent=
   '.udtkc-sec{margin-bottom:18px}'+
   '.udtkc-h{font-size:12px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--accent);margin-bottom:4px}'+
   '.udtkc-p{font-size:12px;color:var(--muted);margin:0 0 10px;line-height:1.5}'+
   '.udtkc-row{display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--card);border:1px solid var(--border);border-radius:10px;margin-bottom:6px}'+
   '.udtkc-lbl{flex:1;min-width:0;font-size:13px;font-weight:600}'+
   '.udtkc-row input[type=number]{width:84px;font:inherit;font-size:13px;padding:6px 8px;background:var(--card2);color:var(--text);border:1px solid var(--border2);border-radius:8px;text-align:right}'+
   '.udtkc-row select{font:inherit;font-size:12px;padding:6px 8px;background:var(--card2);color:var(--text);border:1px solid var(--border2);border-radius:8px}'+
   '.udtkc-grille{width:100%;border-collapse:separate;border-spacing:4px;font-size:12px}'+
   '.udtkc-grille th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-weight:800;text-align:center}'+
   '.udtkc-grille th:first-child{text-align:left}'+
   '.udtkc-grille td{text-align:center}'+
   '.udtkc-grille td:first-child{text-align:left;font-weight:700}'+
   '.udtkc-grille input{width:100%;min-width:56px;font:inherit;font-size:12px;padding:6px 4px;background:var(--card2);color:var(--text);border:1px solid var(--border2);border-radius:8px;text-align:center}'+
   '.udtkc-grille select{width:100%;font:inherit;font-size:12px;padding:6px 4px;background:var(--card2);color:var(--text);border:1px solid var(--border2);border-radius:8px;text-align:center}'+
   '.udtkc-mv{background:var(--card);border:1px solid var(--border);border-radius:10px;margin-bottom:6px;overflow:hidden}'+
   '.udtkc-mv>summary{cursor:pointer;padding:10px 12px;font-size:13px;font-weight:700;list-style:none}'+
   '.udtkc-mv>summary::-webkit-details-marker{display:none}'+
   '.udtkc-mv[open]>summary{border-bottom:1px solid var(--border)}'+
   '.udtkc-mv-body{padding:10px 12px}'+
   '.udtkc-voie-h{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--accent);margin:10px 0 2px}'+
   '.udtkc-voie-d{font-size:11px;color:var(--muted);margin:0 0 7px;line-height:1.45}'+
   '.udtkc-bl{display:flex;align-items:center;gap:8px;margin-bottom:5px}'+
   '.udtkc-bl span{flex:0 0 92px;font-size:10.5px;line-height:1.3;color:var(--muted);font-weight:700}'+
   '.udtkc-bl input{flex:1;min-width:0;font:inherit;font-size:12px;padding:6px 8px;background:var(--card2);color:var(--text);border:1px solid var(--border2);border-radius:8px}'+
   '.udtkc-bar{position:sticky;bottom:0;display:flex;gap:8px;padding:12px 0;background:linear-gradient(transparent,var(--dark) 30%)}'+
   '.udtkc-save{flex:1;font:inherit;font-size:13px;font-weight:800;padding:12px;border:0;border-radius:10px;background:var(--accent);color:#0b1512;cursor:pointer}'+
   '.udtkc-reset{font:inherit;font-size:12px;font-weight:700;padding:12px 14px;border:1px solid var(--border2);border-radius:10px;background:transparent;color:var(--muted);cursor:pointer}';
  document.head.appendChild(st);
}

function panneauReglages(){
  var panel=document.getElementById('admin-outils-panel');
  if(!panel)return;
  styleReglages();
  var i,c;

  var h='<div class="ot-bar"><button class="ot-back" id="udtkc-back">‹ Outils</button>'+
        '<div class="ot-bar-ti">🧒 Scaling Kids &amp; Teens</div></div>';

  h+='<div class="udtkc-sec"><p class="udtkc-p">L\'âge ne change jamais le mouvement : le mouvement dépend du niveau '+
     '(RX, Inter, Scaled, Fondation) écrit dans la séance. L\'âge ne joue que sur les chiffres ci-dessous. '+
     'Les séances Force et Weightlifting (en pourcentages) ne sont jamais scalées, et le time cap reste celui de la séance.</p></div>';

  var COLS=[
    {f:'k',     ti:'Charge',   st:0.01,mn:0.05,mx:1, d:'Part de la charge adulte.'},
    {f:'kvol',  ti:'Cal / dist',st:0.05,mn:0.1,mx:1, d:'Calories et distances (rameur, ski, bike, fentes, portés…).'},
    {f:'krun',  ti:'Course',   st:0.05,mn:0.1,mx:1, d:'Distance de course, réduite plus légèrement.'},
    {f:'kreps', ti:'Reps',     st:0.05,mn:0.1,mx:1, d:'Répétitions, uniquement sur les WOD où l\'option est cochée.'},
    {f:'box0',  ti:'Box ♂ cm', st:5,mn:15,mx:80,    d:''},
    {f:'box1',  ti:'Box ♀ cm', st:5,mn:15,mx:80,    d:''},
    {f:'cible', ti:'Cible WB m',st:0.1,mn:1,mx:3.5, d:''}
  ];
  h+='<div class="udtkc-sec"><div class="udtkc-h">Par tranche d\'âge</div><p class="udtkc-p">';
  for(c=0;c<COLS.length;c++)if(COLS[c].d)h+='<b>'+COLS[c].ti+'</b> — '+COLS[c].d+'<br>';
  h+='Les coefficients sont des parts de l\'adulte (1 = inchangé). Box et cible en valeur réelle (adulte : 60/50 cm, 3 m).</p>'+
     '<div style="overflow-x:auto"><table class="udtkc-grille"><tr><th>Tranche</th>';
  for(c=0;c<COLS.length;c++)h+='<th>'+COLS[c].ti+'</th>';
  h+='</tr>';
  for(i=CATS.length-1;i>=0;i--){
    var cat=CATS[i];
    h+='<tr><td>'+cat.nom.replace(' ans','')+'</td>';
    for(c=0;c<COLS.length;c++){
      var f=COLS[c].f, val=f==='box0'?cat.box[0]:f==='box1'?cat.box[1]:cat[f];
      h+='<td><input type="number" step="'+COLS[c].st+'" min="'+COLS[c].mn+'" max="'+COLS[c].mx+'" '+
         'data-udtkc-cat="'+cat.id+'" data-udtkc-f="'+f+'" value="'+val+'"></td>';
    }
    h+='</tr>';
  }
  h+='</table></div></div>';

  h+='<div class="udtkc-sec"><div class="udtkc-h">Charge — régime par type de séance</div>'+
     '<p class="udtkc-p">Plus la charge approche du max, plus l\'écart avec l\'adulte se creuse.</p>';
  for(var t in TYPES){
    if(!Object.prototype.hasOwnProperty.call(TYPES,t))continue;
    if(SANS_SCALING.indexOf(t)>=0)continue;
    var cur=REGIMES[t]||'auto', o1='';
    for(var k1 in REGIME_LBL){
      if(!Object.prototype.hasOwnProperty.call(REGIME_LBL,k1))continue;
      o1+='<option value="'+k1+'"'+(k1===cur?' selected':'')+'>'+REGIME_LBL[k1]+'</option>';
    }
    h+='<div class="udtkc-row"><span class="udtkc-lbl">'+TYPES[t]+'</span>'+
       '<select data-udtkc-reg="'+t+'">'+o1+'</select></div>';
  }
  h+='</div>';

  h+='<div class="udtkc-bar"><button class="udtkc-save" id="udtkc-save">Enregistrer les réglages</button>'+
     '<button class="udtkc-reset" id="udtkc-reset">Rétablir</button></div>';

  panel.innerHTML=h;

  document.getElementById('udtkc-back').addEventListener('click',function(){
    try{if(typeof window.renderOutilsTab==='function')window.renderOutilsTab();}catch(e){}
  });

  document.getElementById('udtkc-save').addEventListener('click',function(){
    var btn=this; btn.disabled=true; btn.textContent='…';
    var cfg={cats:figerCats(),regimes:{}};
    panel.querySelectorAll('[data-udtkc-cat]').forEach(function(el){
      var id=el.getAttribute('data-udtkc-cat'), f=el.getAttribute('data-udtkc-f'), v=parseFloat(el.value);
      if(!(v>0))return;
      if(f==='box0')cfg.cats[id].box[0]=v;
      else if(f==='box1')cfg.cats[id].box[1]=v;
      else cfg.cats[id][f]=v;
    });
    panel.querySelectorAll('[data-udtkc-reg]').forEach(function(el){
      cfg.regimes[el.getAttribute('data-udtkc-reg')]=el.value;
    });
    sauverConfig(cfg).then(function(){
      btn.disabled=false; btn.textContent='Enregistrer les réglages';
      toast('✅ Réglages enregistrés');
      var vus=document.querySelectorAll('[data-udtk-card]');
      for(var n=0;n<vus.length;n++){var sid=vus[n].getAttribute('data-udtk-card');rafraichir(sid,selection(sid));}
    }).catch(function(err){
      btn.disabled=false; btn.textContent='Enregistrer les réglages';
      toast('❌ Enregistrement impossible');
      if(window.console)console.error('[kids-scaling]',err);
    });
  });

  document.getElementById('udtkc-reset').addEventListener('click',function(){
    appliquerConfig(JSON.parse(JSON.stringify(USINE)));
    panneauReglages();
    toast('↺ Valeurs d\'usine rétablies — pense à enregistrer');
  });

  var p=document.getElementById('page-admin');
  if(p)p.scrollTop=0;
}

/* Carte dans la grille Outils, sans toucher à outils.js. */
function carteOutils(){
  var grille=document.querySelector('#admin-outils-panel .ot-grid');
  if(!grille||grille.querySelector('[data-udtkc-card]'))return;
  if(!estAdmin())return;
  var b=document.createElement('button');
  b.className='ot-card';
  b.setAttribute('data-udtkc-card','1');
  b.innerHTML='<span class="ot-card-ic">🧒</span><span class="ot-card-txt">'+
    '<span class="ot-card-ti">Scaling Kids &amp; Teens</span>'+
    '<span class="ot-card-sub">Charge, calories, distances, course, reps, box et cible wall ball par âge.</span>'+
    '</span><span class="ot-card-go">›</span>';
  b.addEventListener('click',panneauReglages);
  grille.appendChild(b);
}

if(window.MutationObserver){
  var obs=new MutationObserver(function(){carteOutils();});
  var demarrer=function(){
    var hote=document.getElementById('admin-outils-panel');
    if(hote){obs.observe(hote,{childList:true,subtree:true});carteOutils();return true;}
    return false;
  };
  if(!demarrer()){
    var nn=0, iv=setInterval(function(){if(demarrer()||++nn>80)clearInterval(iv);},250);
  }
}

if(typeof sb!=='undefined'&&sb&&sb.from){
  setTimeout(chargerConfig,1200);
  document.addEventListener('studio:ready',function(){chargerConfig();});
}

window.UDTKids={scaleWod:scaleWod,profil:profil,
  injecterStyle:injecterStyle,barreKids:barreKids,contenuKids:contenuKids,
  injecterBarre:injecterBarre,scalingKids:scalingKids,
  ORIGINE:ORIGINE,CACHE:CACHE,rafraichir:rafraichir,
  chargerConfig:chargerConfig,sauverConfig:sauverConfig,panneauReglages:panneauReglages,
  appliquerConfig:appliquerConfig,
  CATS:CATS,NIVEAUX:NIVEAUX,RACKS:RACKS,REGIMES:REGIMES,PROGS:PROGS,USINE:USINE};

})();
