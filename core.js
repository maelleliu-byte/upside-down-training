const SUPABASE_URL='https://tltqtpbaaxiwwpvuzszt.supabase.co';
const SUPABASE_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRsdHF0cGJhYXhpd3dwdnV6c3p0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NDA5NTQsImV4cCI6MjA5MzUxNjk1NH0.5LVedQ-ktLcTC6z2X0XIoqY-mqP9_tw-gzrt-KNfuuY';
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
// Le lien « mot de passe oublié » revient avec #...&type=recovery dans l'URL.
// On capture le hash ICI, au parse du script : supabase-js le consomme et le
// vide dès qu'il détecte la session, donc une lecture plus tardive arrive trop tard.
const __INITIAL_HASH__=(typeof location!=='undefined'&&location.hash)?location.hash:'';
const __IS_RECOVERY__=/[#&]type=recovery(\b|$)/.test(__INITIAL_HASH__)||/[?&]type=recovery(\b|$)/.test(location.search||'');
const STRIPE_PK='pk_live_51TTgoeGfW5FegIxCCDUZQvm2EakuXj3rC2UFYiRDXfvuaE42WwX3Hjys4734FK0p9Dqe5ngaCNKpR35ssPKRUVSH004VamRL0F';
const stripe=Stripe(STRIPE_PK);

// Date du jour au format AAAA-MM-JJ en heure LOCALE (toISOString donne la date UTC :
// entre minuit et 1 h / 2 h du matin en France, elle renvoyait la veille → mauvais jour affiché)
function udtIso(d){d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}

// STATE
let currentUser=null,currentProfile=null,programmes=[],movements=[],benchmarks=[],myPRs={},myAccess=new Set(),myAccessIds=new Set();
let currentProg=null,currentWeekOffset=0,selectedDate=udtIso(new Date());
let currentModalMovement=null,currentBenchmark=null,currentBLevel='rx';
let selectedColor='#e8ff47',selectedIcon='';
/* Couleur du thème (hex) et couleur d'affichage d'une séance : la couleur « par défaut » (ancien jaune)
   ou une séance sans couleur prend la couleur du thème choisie par l'utilisateur. */
function accentHex(){
  try{const v=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    if(/^#[0-9a-f]{6}$/i.test(v))return v;
    const m=v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);if(m)return '#'+m[1]+m[1]+m[2]+m[2]+m[3]+m[3];}catch(e){}
  return '#e8ff47';
}
function sessColor(c){return (!c||String(c).toLowerCase()==='#e8ff47')?accentHex():c;}

let currentCat='all',currentSub='all',searchQuery='',currentBcat='all';

const DAYS=['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
const MONTHS=['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
const TYPE_LABELS={wod:'WOD',strength:'Force',weightlifting:'Weightlifting',gymnastics:'Gymnastics',renforcement:'Renforcement',bodybuilding:'Bodybuilding',skill:'Skill',warmup:'Échauffement',mobility:'Mobilité',engine:'Engine',run:'Run',separator:'Séparateur'};
const CAT_LABELS={haltero:'Haltérophilie',force:'Force',gymnastic:'Gymnastics',cardio:'Cardio / Mono',autre:'Autre'};
const HALTERO_SUBCATS=[
  {key:'snatch',  label:'SNATCH',   match:n=>/snatch/i.test(n)},
  {key:'clean',   label:'CLEAN',    match:n=>/clean/i.test(n) && !/jerk/i.test(n)},
  {key:'jerk',    label:'JERK',     match:n=>/jerk/i.test(n)},
  {key:'squat',   label:'SQUAT',    match:n=>/squat/i.test(n) && !/clean|snatch/i.test(n)},
  {key:'deadlift',label:'DEADLIFT', match:n=>/deadlift|soulev/i.test(n)},
  {key:'press',   label:'PRESS',    match:n=>/press|bench/i.test(n) && !/jerk/i.test(n)},
  {key:'autre',   label:'AUTRE',    match:_=>true}
];
function getHalteroSubCat(name){
  for(const s of HALTERO_SUBCATS){if(s.match(name||''))return s.key;}
  return 'autre';
}
const FORCE_SUBCATS=[
  {key:'squat',   label:'SQUAT',    match:n=>/squat/i.test(n)},
  {key:'bench',   label:'BENCH',    match:n=>/bench/i.test(n)},
  {key:'deadlift',label:'DEADLIFT', match:n=>/deadlift|soulev/i.test(n)},
  {key:'press',   label:'PRESS',    match:n=>/press|jerk/i.test(n)},
  {key:'pull',    label:'PULL / ROW',match:n=>/pull[\s-]?up|chin[\s-]?up|row|tirage|traction/i.test(n)},
  {key:'autre',   label:'AUTRE',    match:_=>true}
];
function getForceSubCat(name){
  for(const s of FORCE_SUBCATS){if(s.match(name||''))return s.key;}
  return 'autre';
}
// Sous-catégories PR — liste FIXE, miroir de la table movement_subcategories.
// Les coachs ajoutent des mouvements DANS ces sous-catégories, pas de nouvelles sous-catégories.
const PR_SUBCATS={
  haltero:[
    {key:'snatch',   label:'Snatch'},
    {key:'clean',    label:'Clean'},
    {key:'jerk',     label:'Jerk'},
    {key:'press',    label:'Press'},
    {key:'autres',   label:'Autres'}
  ],
  force:[
    {key:'squat',    label:'Squat'},
    {key:'deadlift', label:'Deadlift'},
    {key:'press',    label:'Press'},
    {key:'autres',   label:'Autres'}
  ],
  gymnastic:[
    {key:'traction',  label:'Traction'},
    {key:'muscle-up', label:'Muscle-up'},
    {key:'dips-push', label:'Dips & push'},
    {key:'handstand', label:'Handstand'},
    {key:'flexion',   label:'Flexion'},
    {key:'autres',    label:'Autres'}
  ],
  cardio:[
    {key:'machines', label:'Machines'},
    {key:'course',   label:'Course'},
    {key:'corde',    label:'Corde'},
    {key:'autres',   label:'Autres'}
  ]
};
function prSubKey(m){return (m&&m.subcategory)?String(m.subcategory):'autres';}
function prSubLabel(cat,key){
  const s=(PR_SUBCATS[cat]||[]).find(x=>x.key===key);
  return s?s.label:(key||'Autres');
}
const LEVEL_LABELS={rx:'RX',intermediate:'Inter',scaled:'Scaled',foundation:'Fond.'};
const LEVEL_COLORS={rx:'#111',intermediate:'var(--red)',scaled:'var(--blue)',foundation:'var(--purple)'};
const SCORE_HINTS={time:'Format: mm:ss (ex: 14:32)',reps:'Nombre de répétitions',rounds:'Ex: 12 + 5',weight:'Charge en kg (ex: 85)',calories:'Nombre de calories',watt:'Puissance en watts (ex: 250)',distance:'Distance en mètres (ex: 2.45)'};
// STRIPE — clé publique LIVE + price IDs
const STRIPE_PUBLIC_KEY='pk_live_51TTgoeGfW5FegIxCCDUZQvm2EakuXj3rC2UFYiRDXfvuaE42WwX3Hjys4734FK0p9Dqe5ngaCNKpR35ssPKRUVSH004VamRL0F';
const STRIPE_PLANS={
  affiliate:{priceId:'price_1TThBIGfW5FegIxCy3Bd5zmi',name:'Affiliate',icon:'',price:'120€',period:'/mois',trial:7,desc:'Programmation salle complète — CrossFit Sandglass.',features:['WOD quotidien','Séances force & skill','Coaching tips & targets','Suivi des scores','PR tracking','7 jours d\'essai gratuit'],color:'#e8ff47'},
  hyrox:{priceId:'price_1TVVEsGfW5FegIxCD0fssSlu',name:'Hyrox',icon:'',price:'30€',period:'/mois',trial:7,desc:'Programmation Hyrox — endurance & compromised running.',features:['Sessions Hyrox spécifiques','Compromised running','Sled push/pull','Wall balls & burpees','7 jours d\'essai gratuit'],color:'#ff4444'},
  training:{priceId:'price_1TThDzGfW5FegIxCGRb4q1tN',name:'Training',icon:'',price:'45€',period:'/mois',trial:7,desc:'Préparation compétition Upside Down.',features:['Programmation compétition','Haltérophilie avancée','Périodisation structurée','Suivi performances','Accès coach direct','7 jours d\'essai gratuit'],color:'#ff8c47'},
  kids:{priceId:'price_1TVVFiGfW5FegIxCmwl0GkBV',name:'Kids & Teens',icon:'',price:'30€',period:'/mois',trial:7,desc:'Programmation jeunes athlètes (8-16 ans).',features:['Adapté au développement','Mouvements fondamentaux','Coordination & motricité','Suivi progression','7 jours d\'essai gratuit'],color:'#47b8ff'}
};

// SPLASH SCREEN — branding dynamique selon le studio
window.addEventListener('load',()=>{
  // Appliquer logo/couleur du studio au splash dès que disponible
  function applySplashBranding(){
    const studio=window.__STUDIO__;
    if(!studio)return;
    const splash=document.getElementById('splash-screen');
    if(!splash)return;
    if(studio.logo_url){
      const img=splash.querySelector('img');
      if(img){img.src=studio.logo_url;img.style.maxWidth='200px';}
    }
  }
  window.addEventListener('studio:ready',applySplashBranding);
  applySplashBranding();
  setTimeout(()=>{
    const splash=document.getElementById('splash-screen');
    if(splash){splash.style.opacity='0';setTimeout(()=>splash.style.display='none',600);}
  },2000);
});

// INIT
window.onload=async()=>{
  // Retour d'un lien de récupération : le token ouvre bien une session, mais
  // l'utilisateur n'a aucun mot de passe qu'il connaît. On lui fait d'abord
  // choisir le sien au lieu de le lâcher dans l'appli.
  if(__IS_RECOVERY__){showRecoveryScreen();return;}
  // Lien périmé ou déjà utilisé : Supabase renvoie l'erreur dans le hash.
  // Sans ça l'athlète retombe sur la connexion sans comprendre pourquoi.
  if(/error_description=/.test(__INITIAL_HASH__)){
    const msg=decodeURIComponent((__INITIAL_HASH__.match(/error_description=([^&]*)/)||[])[1]||'').replace(/\+/g,' ');
    const errEl=document.getElementById('auth-error');
    if(errEl)errEl.textContent=msg||'Ce lien n\'est plus valide. Redemande un email.';
    history.replaceState(null,'',location.origin+location.pathname);
  }
  const {data:{session}}=await sb.auth.getSession();
  if(session){
    currentUser=session.user;
    if(!await loadProfile())return; // profil illisible → écran de connexion
    const redirecting=await _redirectToProfileStudio();
    if(!redirecting)await initApp();
  }
};

// AUTH
let authMode='login';
function authTab(mode){
  authMode=mode;
  document.querySelectorAll('.auth-tab').forEach((t,i)=>t.classList.toggle('active',(i===0&&mode==='login')||(i===1&&mode==='signup')));
  document.getElementById('auth-name').style.display=mode==='signup'?'block':'none';
  document.querySelector('.btn-auth').textContent=mode==='login'?'Se connecter':'Créer mon compte';
  document.getElementById('auth-error').textContent='';
}
// Attend que window.__STUDIO__ soit résolu (le fetch bootstrap de index.html est async).
// Évite un signup où studio_id part à NULL parce que l'utilisateur a cliqué trop vite.
function waitForStudioReady(timeoutMs){
  timeoutMs=timeoutMs||8000;
  if(window.__STUDIO__)return Promise.resolve(window.__STUDIO__);
  return new Promise(resolve=>{
    let done=false;
    const onReady=e=>{if(done)return;done=true;window.removeEventListener('studio:ready',onReady);resolve(e.detail||window.__STUDIO__);};
    window.addEventListener('studio:ready',onReady);
    setTimeout(()=>{if(done)return;done=true;window.removeEventListener('studio:ready',onReady);resolve(window.__STUDIO__||null);},timeoutMs);
  });
}
async function doAuth(){
  const email=document.getElementById('auth-email').value.trim();
  const pwd=document.getElementById('auth-pwd').value;
  const name=document.getElementById('auth-name').value.trim();
  const errEl=document.getElementById('auth-error');
  errEl.textContent='';
  if(!email||!pwd){errEl.textContent='Email et mot de passe requis';return;}
  let res;
  if(authMode==='login'){
    res=await sb.auth.signInWithPassword({email,password:pwd});
  } else {
    if(!name){errEl.textContent='Prénom et nom requis';return;}
    // Sécurité multi-tenant : ne jamais créer un compte tant que le studio de l'URL
    // n'est pas résolu — sinon le profil part avec studio_id NULL (= Upside Down).
    if(!window.__STUDIO__){
      const btn=document.querySelector('.btn-auth');
      const prevTxt=btn?btn.textContent:null;
      if(btn){btn.disabled=true;btn.textContent='Chargement du studio…';}
      await waitForStudioReady();
      if(btn){btn.disabled=false;btn.textContent=prevTxt||'Créer mon compte';}
    }
    if(window.__STUDIO_SLUG__&&window.__STUDIO_SLUG__!=='upside'&&!window.__STUDIO__?.id){
      // Slug présent dans l'URL mais studio jamais résolu (erreur réseau / slug invalide) :
      // on refuse de créer le compte plutôt que de le rattacher au mauvais studio.
      errEl.textContent="Impossible de vérifier le studio. Recharge la page et réessaie.";
      return;
    }
    // MULTI-TENANT FIX (14/08) : le studio_id doit être assigné DÈS l'INSERT
    // par le trigger handle_new_user() côté serveur — un athlete ne peut pas
    // s'auto-assigner un studio après coup (bloqué par profiles_guard_privileged_cols).
    const joinSlug=(window.__STUDIO_SLUG__&&window.__STUDIO_SLUG__!=='upside')?window.__STUDIO_SLUG__:null;
    res=await sb.auth.signUp({email,password:pwd,options:{data:{full_name:name,join_studio_slug:joinSlug}}});
    // Vérif de cohérence (le trigger a déjà fait le travail — pas d'upsert ici)
    if(!res.error&&res.data.user&&joinSlug){
      const {data:chk}=await sb.from('profiles').select('studio_id').eq('id',res.data.user.id).maybeSingle();
      if(chk&&chk.studio_id==null){
        console.error('[signup] studio_id non assigné pour le slug',joinSlug,'— studio inactif ou introuvable ?');
      }
    }
  }
  if(res.error){errEl.textContent=res.error.message;return;}
  currentUser=res.data.user;
  if(!await loadProfile())return;
  const redirecting=await _redirectToProfileStudio();
  if(!redirecting)await initApp();
}
// ── RÉCUPÉRATION DE MOT DE PASSE ─────────────────────────────────────
// Envoi du mail depuis l'écran de connexion.
async function doForgotPassword(){
  const email=document.getElementById('auth-email').value.trim();
  const errEl=document.getElementById('auth-error');
  errEl.style.color='';
  if(!email){errEl.textContent='Saisis ton email, puis reclique sur « Mot de passe oublié ? »';return;}
  errEl.textContent='Envoi en cours…';
  // redirectTo doit figurer dans les Redirect URLs du projet Supabase,
  // sinon Supabase renvoie sur le Site URL par défaut.
  const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  if(error){errEl.textContent=error.message;return;}
  errEl.style.color='var(--accent)';
  errEl.textContent='Email envoyé — pense à regarder tes spams.';
}

// Affiche l'écran de saisie du nouveau mot de passe.
function showRecoveryScreen(){
  const rec=document.getElementById('recovery-screen');
  if(!rec)return;
  const splash=document.getElementById('splash-screen');
  if(splash)splash.style.display='none';
  const auth=document.getElementById('auth-screen');
  if(auth)auth.classList.add('hidden');
  rec.style.display='flex';
}

// Enregistre le nouveau mot de passe, puis entre dans l'appli.
async function doSetNewPassword(){
  const p1=document.getElementById('rec-pwd').value;
  const p2=document.getElementById('rec-pwd2').value;
  const errEl=document.getElementById('rec-error');
  const btn=document.getElementById('rec-btn');
  errEl.textContent='';
  if(p1.length<8){errEl.textContent='8 caractères minimum';return;}
  if(p1!==p2){errEl.textContent='Les deux mots de passe ne correspondent pas';return;}
  btn.disabled=true;btn.textContent='Enregistrement…';
  const {error}=await sb.auth.updateUser({password:p1});
  if(error){
    // Lien expiré ou déjà utilisé : pas de session valide pour updateUser.
    errEl.textContent=error.message;
    btn.disabled=false;btn.textContent='Valider';
    return;
  }
  // Purge le token de l'URL, sinon un reload relance l'écran de récupération.
  history.replaceState(null,'',location.origin+location.pathname);
  document.getElementById('recovery-screen').style.display='none';
  const {data:{session}}=await sb.auth.getSession();
  if(!session){location.reload();return;}
  currentUser=session.user;
  if(!await loadProfile())return;
  const redirecting=await _redirectToProfileStudio();
  if(!redirecting)await initApp();
}

// Filet de sécurité : supabase-js émet PASSWORD_RECOVERY en consommant le lien.
// Couvre le cas où le hash a déjà été vidé avant la lecture de __INITIAL_HASH__.
sb.auth.onAuthStateChange((event)=>{
  if(event==='PASSWORD_RECOVERY')showRecoveryScreen();
});

async function doLogout(){await sb.auth.signOut();currentUser=null;currentProfile=null;location.reload();}
// Charge le profil courant. Renvoie true si le profil est lisible, false sinon.
// IMPORTANT : ne jamais laisser currentProfile à null/undefined tout en entrant
// dans l'appli. Un JWT expiré (PWA restée ouverte des semaines sur tablette)
// fait partir ce select en 401 : currentProfile tombe à null, et un ADMIN se
// retrouve avec l'interface d'un athlète — pas d'onglet Admin, programmes
// verrouillés, redirection vers l'espace perso. Cas Oscar / HORUS PROGRM.
async function loadProfile(){
  let {data,error}=await sb.from('profiles').select('*').eq('id',currentUser.id).single();
  if(error||!data){
    // 1re tentative de sauvetage : rafraîchir la session puis retenter.
    console.warn('[loadProfile] 1er essai KO — refresh session',error?.message||'');
    const {data:rs}=await sb.auth.refreshSession();
    if(rs?.session?.user){
      currentUser=rs.session.user;
      ({data,error}=await sb.from('profiles').select('*').eq('id',currentUser.id).single());
    }
  }
  if(error||!data){
    // Profil toujours illisible : on refuse d'entrer dans l'appli en mode
    // dégradé. Session purgée + retour à l'écran de connexion avec un message.
    console.error('[loadProfile] profil illisible — session purgée',error?.message||'');
    currentProfile=null;window.currentProfile=null;
    try{await sb.auth.signOut();}catch(e){}
    currentUser=null;
    const splash=document.getElementById('splash-screen');
    if(splash)splash.style.display='none';
    const main=document.getElementById('main-app');
    if(main)main.style.display='none';
    const auth=document.getElementById('auth-screen');
    if(auth)auth.classList.remove('hidden');
    const errEl=document.getElementById('auth-error');
    if(errEl)errEl.textContent='Session expirée — reconnecte-toi.';
    return false;
  }
  currentProfile=data;
  window.currentProfile=data; // exposé pour index.html et autres scripts
  return true;
}

// Helper global — retourne le studio_id du profil courant (null pour Upside Down)
function getStudioId(){return currentProfile?.studio_id??null;}

// Après login, vérifie que l'URL correspond au studio du profil.
// Si Maxime se connecte sur "/" alors qu'il appartient à CF Sandglass,
// on le redirige vers "/crossfit-sandglass".
async function _redirectToProfileStudio(){
  const studioId=currentProfile?.studio_id;
  if(!studioId)return false; // Upside Down — pas de redirection
  // Récupérer le slug du studio
  const {data:studio}=await sb.from('studios').select('slug').eq('id',studioId).single();
  if(!studio?.slug)return false;
  const currentSlug=location.pathname.split('/').filter(Boolean)[0]||'';
  if(currentSlug!==studio.slug){
    location.replace('/'+studio.slug);
    return true; // redirection en cours — ne pas initApp
  }
  return false;
}
function toggleTheme(){
  const cur=document.documentElement.getAttribute('data-theme')||'dark';
  const next=cur==='dark'?'light':'dark';
  document.documentElement.setAttribute('data-theme',next);
  try{localStorage.setItem('upside-theme',next);}catch(e){}
  const lbl=document.getElementById('theme-label');
  if(lbl)lbl.textContent=next==='dark'?'🌙 Mode clair':'☀️ Mode sombre';
}
(function initTheme(){
  try{
    const saved=localStorage.getItem('upside-theme')||'dark';
    document.documentElement.setAttribute('data-theme',saved);
  }catch(e){}
})();
async function uploadAvatar(ev){
  const file=ev.target.files?.[0];
  if(!file||!currentUser)return;
  if(file.size>2*1024*1024){alert('Image trop lourde (max 2 Mo)');return;}
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase();
  const path=`${currentUser.id}/avatar.${ext}`;
  const {error}=await sb.storage.from('avatars').upload(path,file,{upsert:true,contentType:file.type});
  if(error){alert('Erreur upload : '+error.message);return;}
  const {data:pub}=sb.storage.from('avatars').getPublicUrl(path);
  const url=pub.publicUrl+'?t='+Date.now();
  await sb.from('profiles').update({avatar_url:url}).eq('id',currentUser.id);
  currentProfile=currentProfile||{};
  currentProfile.avatar_url=url;
  applyAvatarToUI(url);
}
// ===== Nettoyage du HTML de contenu (séances, blocs) =====
// Le contenu des séances est du HTML mis en forme (gras, couleurs, sauts de ligne).
// Il peut venir d'un athlète (séances perso) : on ne garde que la mise en forme,
// tout code (script, on*=, javascript:, iframe, formulaires…) est supprimé.
// DOMPurify est servi depuis /vendor ; s'il manque, repli sur un texte échappé.
const SAFE_HTML_CFG={FORBID_TAGS:['style','form','input','button','textarea','select','option'],FORBID_ATTR:['srcset','action','formaction'],ALLOW_DATA_ATTR:true};
function safeHtml(html){
  if(html==null||html==='')return '';
  if(window.DOMPurify&&DOMPurify.isSupported)return DOMPurify.sanitize(String(html),SAFE_HTML_CFG);
  return String(html).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/&lt;br\s*\/?&gt;/gi,'<br>');
}
// Lien « + Entrer 3RM » dans le contenu : plus d'onclick inline (supprimé par le nettoyage),
// un seul écouteur délégué lit data-pr-mv / data-pr-fmt.
document.addEventListener('click',function(e){
  const el=e.target&&e.target.closest&&e.target.closest('[data-pr-mv]');
  if(!el||typeof openPRFromSession!=='function')return;
  openPRFromSession(el.dataset.prMv,el.dataset.prFmt||'');
});
function avatarHtml(profile,opts){
  const cls=(opts&&opts.cls)||'score-avatar';
  const url=profile&&profile.avatar_url;
  const name=(profile&&profile.full_name)||'';
  const initials=name?name.split(' ').filter(Boolean).map(w=>w[0]).join('').toUpperCase().slice(0,2):'?';
  // URL et initiales viennent du profil (modifiable par l'athlète) : on échappe tout.
  if(url&&/^https?:\/\//i.test(url))return `<div class="${cls} has-img" style="background-image:url('${escapeHtml(url.replace(/['\\\n\r]/g,c=>encodeURIComponent(c)))}')"></div>`;
  return `<div class="${cls}">${escapeHtml(initials)}</div>`;
}
function refreshMyGenderUI(){
  const g=(currentProfile?.gender||'').toLowerCase();
  const norm=(g==='m'||g==='homme')?'male':(g==='f'||g==='femme')?'female':g;
  document.querySelectorAll('[data-mygender]').forEach(b=>{
    b.classList.toggle('active',b.dataset.mygender===norm);
  });
}
async function setMyGender(g){
  if(!currentUser)return;
  const {error}=await sb.from('profiles').update({gender:g}).eq('id',currentUser.id);
  if(error){showToast('❌ '+error.message);return;}
  currentProfile=currentProfile||{};
  currentProfile.gender=g;
  refreshMyGenderUI();
  showToast(g==='male'?'♂ Catégorie Hommes':'♀ Catégorie Femmes');
}
function applyAvatarToUI(url){
  ['profil-avatar','avatar-btn','wellness-avatar'].forEach(id=>{
    const el=document.getElementById(id);
    if(!el)return;
    if(url){
      el.style.backgroundImage=`url("${url}")`;
      el.style.backgroundSize='cover';
      el.style.backgroundPosition='center';
      el.textContent='';
    }
  });
}

async function initApp(){
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('main-app').style.display='block';
  const init=(currentProfile?.full_name||currentUser.email||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  document.getElementById('avatar-btn').textContent=init;
  document.getElementById('profil-avatar').textContent=init;
  if(currentProfile?.avatar_url)applyAvatarToUI(currentProfile.avatar_url);
  const tlbl=document.getElementById('theme-label');
  if(tlbl){const cur=document.documentElement.getAttribute('data-theme')||'dark';tlbl.textContent=cur==='dark'?'🌙 Mode clair':'☀️ Mode sombre';}
  document.getElementById('profil-name').textContent=currentProfile?.full_name||'Athlète';
  document.getElementById('profil-email').textContent=currentUser.email;
  refreshMyGenderUI();
  if(currentProfile?.role==='admin'){
    document.getElementById('admin-menu-item').style.display='flex';
    if(!document.querySelector('[data-page="admin"]')){
      const nav=document.getElementById('bottom-nav');
      const btn=document.createElement('button');
      btn.className='nav-btn';btn.dataset.page='admin';
      btn.innerHTML='<span class="nav-icon">⚙️</span><span class="nav-label">Admin</span>';
      btn.onclick=()=>goPage('admin');
      nav.appendChild(btn);
    }
    // Afficher l'onglet Studios uniquement pour le superadmin Upside Down
    // (profil sans studio_id = admin natif Upside)
    if(!currentProfile?.studio_id){
      const studiosTabBtn=document.getElementById('admin-studios-tab-btn');
      if(studiosTabBtn)studiosTabBtn.style.display='';
    }
  }
  await loadMovements();
  await loadBenchmarks();
  await loadVideos();
  // Charger les PR AVANT les programmes : loadProgrammes() déclenche le premier
  // rendu des séances (renderSessions), qui a besoin de myPRs pour calculer les
  // charges (% × 1RM). Sinon les % n'apparaissent qu'au changement de jour.
  await loadMyPRs();
  await loadProgrammes();
  const d=new Date();
  document.getElementById('prog-topbar-date').textContent=`${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  // FUN FEATURES — init après login
  if(typeof initColorTheme==='function')initColorTheme();
  if(typeof _injectColorThemeButton==='function')setTimeout(_injectColorThemeButton,400);
  if(typeof _injectAdminBadgesTab==='function')setTimeout(_injectAdminBadgesTab,400);
  if(typeof checkAutoBadges==='function')setTimeout(checkAutoBadges,2000);
  if(typeof _showUnseenBadges==='function')setTimeout(_showUnseenBadges,2200);
  if(typeof _startBadgeRealtime==='function')setTimeout(_startBadgeRealtime,1000);
  _udtHandleInitialDeepLink();
}

// ── Push Notifications ─────────────────────────────────────
const VAPID_PUBLIC_KEY = 'BIqRyyh15JLzfRrU4vSefmtSxbV869vhpsYf6PNyCDpkAWeK5oaEctTz0jJl8ytTVIjzwg6OoBDrgUpZpRqFZEk';

function _urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return new Uint8Array([...rawData].map(c => c.charCodeAt(0)));
}

async function _initPushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (!currentUser) return;

  try {
    // Enregistrer le service worker et attendre qu'il soit actif
    const reg = await navigator.serviceWorker.register('/sw.js');

    // Attendre que le SW soit actif
    await new Promise((resolve) => {
      if (reg.active) { resolve(); return; }
      const sw = reg.installing || reg.waiting;
      if (!sw) { resolve(); return; }
      sw.addEventListener('statechange', function() {
        if (this.state === 'activated') resolve();
      });
    });

    // Demander la permission seulement si pas encore accordée
    if (Notification.permission === 'denied') return;
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
    }

    // Vérifier si déjà subscrit
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: _urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    // Sauvegarder dans Supabase
    const key    = sub.getKey('p256dh');
    const auth   = sub.getKey('auth');
    const p256dh = btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
    const authStr= btoa(String.fromCharCode(...new Uint8Array(auth))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');

    const { error } = await sb.from('push_subscriptions').upsert({
      user_id:  currentUser.id,
      endpoint: sub.endpoint,
      p256dh,
      auth: authStr,
    }, { onConflict: 'user_id,endpoint' });

    if (error) console.error('[Push] upsert error:', error);

  } catch(e) {
    console.error('[Push] init error:', e.message || e);
  }
}

// ── Bandeau de notification dans l'app (app ouverte) ────────
// Quand une notif push arrive alors que l'app est à l'écran, sw.js envoie un
// message à la page : on affiche un bandeau qui descend du haut + un petit son.
let _udtAudioCtx = null;

function _udtUnlockAudio() {
  try {
    // iPhone : catégorie « ambient » → le son respecte le bouton silencieux
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!_udtAudioCtx) _udtAudioCtx = new AC();
    if (_udtAudioCtx.state === 'suspended') _udtAudioCtx.resume();
  } catch (e) {}
}
// Les navigateurs n'autorisent le son qu'après un premier geste de l'utilisateur
['pointerdown', 'touchend', 'keydown'].forEach(ev =>
  document.addEventListener(ev, _udtUnlockAudio, { passive: true }));

function _udtPlayNotifSound() {
  try {
    const ctx = _udtAudioCtx;
    if (!ctx || ctx.state !== 'running') return;
    const t0 = ctx.currentTime;
    // Petit carillon deux notes (mi → la)
    [[659.25, 0], [880, 0.13]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + delay);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 0.5);
    });
  } catch (e) {}
}

function _udtShowInAppNotif({ title, body, url }) {
  if (!document.getElementById('udt-notif-style')) {
    const st = document.createElement('style');
    st.id = 'udt-notif-style';
    st.textContent = `
      .udt-notif{position:fixed;left:50%;top:0;z-index:99999;width:min(92vw,420px);
        transform:translate(-50%,-130%);transition:transform .35s cubic-bezier(.2,.9,.3,1.2);
        margin-top:calc(env(safe-area-inset-top,0px) + 10px);display:flex;gap:12px;align-items:center;
        padding:12px 14px;background:var(--card,#0E4A42);color:var(--text,#F6F4E8);
        border:1px solid var(--border,rgba(246,244,232,.15));border-left:4px solid var(--accent,#0B9488);
        border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.35);cursor:pointer;
        font-family:'DM Sans',Inter,sans-serif;touch-action:pan-x}
      .udt-notif.show{transform:translate(-50%,0)}
      .udt-notif img{width:36px;height:36px;border-radius:9px;flex:none}
      .udt-notif .udt-n-txt{flex:1;min-width:0}
      .udt-notif .udt-n-t{font-size:14px;font-weight:700;line-height:1.25}
      .udt-notif .udt-n-b{font-size:13px;color:var(--muted,#B9C9C4);line-height:1.3;margin-top:2px;
        overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}`;
    document.head.appendChild(st);
  }

  document.querySelector('.udt-notif')?.remove();
  const el = document.createElement('div');
  el.className = 'udt-notif';
  el.setAttribute('role', 'status');
  el.innerHTML = `<img src="/icon-192.png" alt=""><div class="udt-n-txt">
      <div class="udt-n-t"></div><div class="udt-n-b"></div></div>`;
  el.querySelector('.udt-n-t').textContent = title || '';
  el.querySelector('.udt-n-b').textContent = body || '';
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));

  const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 400); };
  const timer = setTimeout(close, 5000);
  el.addEventListener('click', () => {
    clearTimeout(timer); close();
    if (url && url !== '/' && url !== location.pathname) { if (!_udtOpenDeepLink(url)) location.href = url; }
  });
  // Glisser vers le haut pour fermer
  let y0 = null;
  el.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 !== null && e.touches[0].clientY - y0 < -20) { clearTimeout(timer); close(); y0 = null; }
  }, { passive: true });

  _udtPlayNotifSound();
  if (navigator.vibrate) { try { navigator.vibrate([150, 80, 150]); } catch (e) {} }
}

// Lien profond d'une notification (ex. /?score=<id>&n=like) → ouvre le contenu
// dans l'app sans recharger. Renvoie false si l'URL n'est pas gérée ici.
function _udtOpenDeepLink(url) {
  let u;
  try { u = new URL(url, location.origin); } catch (e) { return false; }
  const scoreId = u.searchParams.get('score');
  if (scoreId && typeof openScoreFromNotif === 'function') {
    openScoreFromNotif(scoreId, u.searchParams.get('n'));
    return true;
  }
  return false;
}
// Au démarrage (app ouverte par le clic sur la notif) : traiter ?score= puis nettoyer l'URL
function _udtHandleInitialDeepLink() {
  const p = new URLSearchParams(location.search);
  if (!p.get('score')) return;
  const url = location.href;
  p.delete('score'); p.delete('n');
  const q = p.toString();
  try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch (e) {}
  _udtOpenDeepLink(url);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    const d = event.data;
    if (d && d.type === 'udt-open') { if (!_udtOpenDeepLink(d.url)) location.href = d.url; return; }
    if (!d || d.type !== 'udt-push') return;
    // Les badges ont déjà leur propre animation de célébration quand l'app est ouverte
    if (/badge d[ée]bloqu/i.test(d.title || '') && typeof _startBadgeRealtime === 'function') {
      _udtPlayNotifSound();
      return;
    }
    _udtShowInAppNotif(d);
  });
  // Si les notifs sont déjà autorisées, (ré)enregistrer sw.js dès le chargement
  // pour que les téléphones récupèrent sa dernière version.
  if ('Notification' in window && Notification.permission === 'granted') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

// Retour sur l'app (téléphone sorti de veille, app rouverte) : la prog est relue sur le serveur,
// pour voir une semaine publiée entre-temps (ex. dimanche 18 h) sans fermer l'app.
// On ne recharge pas si l'athlète est en train de saisir un score ou si le timer est ouvert.
(function(){
  let hiddenAt=0,lastDay=udtIso(new Date());
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState!=='visible'){hiddenAt=Date.now();return;}
    if(!hiddenAt||Date.now()-hiddenAt<60000)return;
    hiddenAt=0;
    try{
      const pg=document.getElementById('page-prog');
      if(!currentProg||!pg||!pg.classList.contains('active'))return;
      const tm=document.getElementById('tm-ov');if(tm&&tm.style.display!=='none'&&tm.innerHTML)return;
      const area=document.getElementById('sessions-area');
      const typing=area&&[...area.querySelectorAll('input,textarea')].some(el=>el.type!=='hidden'&&el.type!=='date'&&el.value&&el.value.trim());
      if(typing||document.querySelector('.modal-overlay.open,.modal.open'))return;
      // Nouveau jour depuis la dernière ouverture : on se place sur aujourd'hui
      const today=udtIso(new Date());
      if(today!==lastDay&&selectedDate===lastDay&&currentWeekOffset===0&&!String(selectedDate).startsWith('__w')){selectedDate=today;}
      lastDay=today;
      if(typeof renderDayStrip==='function')renderDayStrip();
      if(typeof renderSessions==='function')renderSessions();
    }catch(e){}
  });
})();

// NAVIGATION
async function goPage(page){
  document.querySelectorAll('.page').forEach(p=>{p.classList.remove('active');p.style.display='none';p.style.overflowY='';});
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  const pg=document.getElementById(`page-${page}`);
  if(pg){pg.style.display='block';pg.classList.add('active');pg.style.overflowY='auto';requestAnimationFrame(()=>{pg.scrollTop=0;});}
  const btn=document.querySelector(`[data-page="${page}"]`);
  if(btn)btn.classList.add('active');
  if(page==='pr'){await loadMyPRs();await loadMyBenchScores();renderAll();}
  if(page==='profil'){loadProfilStats();if(typeof _injectProfilExtras==='function')_injectProfilExtras();}
  if(page==='admin'){loadAdminProgs();loadAdminSessions();loadAdminAthletes();loadAdminBenchmarks();if(typeof _injectAdminBadgesTab==='function')_injectAdminBadgesTab();}
  if(page==='abos')renderPlans();
  if(page==='videos'){await loadVideos();renderVideosAthlete();}
}

// PROGRAMMES
async function loadProgrammes(){
  // MULTI-TENANT : filtrer par studio_id du profil courant.
  // Upside Down (studio_id NULL) → .is('studio_id',null)
  // Studio tiers (studio_id = UUID) → .eq('studio_id', uuid)
  const studioId=currentProfile?.studio_id??null;
  let q=sb.from('programmes').select('*').eq('is_active',true);
  if(studioId){q=q.eq('studio_id',studioId);}
  else{q=q.is('studio_id',null);}
  const {data}=await q.order('name');
  programmes=data||[];

  // Gérer retour Stripe ici, après chargement des programmes
  const params=new URLSearchParams(window.location.search);
  if(params.get('success')==='1'||params.get('subscription')==='success'){
    const progSlug=params.get('prog');
    const progId=params.get('prog_id');
    if(currentUser){
      // Trouve le programme via slug OU id (selon ce que renvoie l'URL Stripe)
      const programme=programmes.find(p=>(progSlug&&p.slug===progSlug)||(progId&&p.id===progId));
      if(programme){
        // Upsert client-side en fallback du webhook (au cas où il met du temps / échoue)
        const {error:upsertErr}=await sb.from('programme_access').upsert({
          athlete_id:currentUser.id,
          programme_id:programme.id
        },{onConflict:'athlete_id,programme_id'});
        if(upsertErr)console.error('programme_access upsert failed:',upsertErr);
      }
      // Poll loadMyAccess() jusqu'à ce que l'accès apparaisse (webhook peut prendre 1-3s)
      showToast('🎉 Abonnement activé !');
      let granted=false;
      for(let i=0;i<6;i++){
        await loadMyAccess();
        if(programme?(myAccessIds.has(programme.id)||myAccess.has(programme.slug)):myAccessIds.size>0){granted=true;break;}
        await new Promise(r=>setTimeout(r,1500));
      }
      if(!granted){
        showToast('⏳ Accès en cours d\'activation — réessaie dans quelques secondes');
      }
    }
    window.history.replaceState({},'','/');
  }
  if(params.get('canceled')==='1'){
    showToast('Paiement annulé.');
    window.history.replaceState({},'','/');
  }

  await loadMyAccess();
  renderProgTabs();
  // Suivi individuel : un athlète (non admin) qui a des séances perso récentes ou à venir
  // ouvre directement son Espace perso au lieu d'une prog par défaut.
  if(currentUser&&currentProfile?.role!=='admin'){
    try{
      const since=new Date(Date.now()-28*864e5).toISOString().split('T')[0];
      const {count}=await sb.from('personal_sessions').select('id',{count:'exact',head:true}).eq('athlete_id',currentUser.id).gte('date',since);
      if((count||0)>0&&document.querySelector('#prog-tabs [data-id="__perso__"]')){
        selectProg('__perso__');
        return;
      }
    }catch(e){console.warn('[perso] ouverture par défaut',e);}
  }
  if(programmes.length>0){
    const isAdmin=currentProfile?.role==='admin';
    let first;
    if(isAdmin){
      first=programmes.find(p=>p.slug==='training')||programmes[0];
    } else {
      first=programmes.find(p=>hasAccess(p));
      // Aucune programmation : l'athlète arrive sur son Espace perso (la vitrine est accessible via « Accès aux programmations »)
      if(!first&&document.querySelector('#prog-tabs [data-id="__perso__"]')){selectProg('__perso__');if(window.udtVitrine)udtVitrine.consumePending();return;}
      if(!first)first=programmes[0];
    }
    currentProg=first;
    activateProgTab(first.id);
    await renderDayStrip();
    await renderSessions();
  }
  // Lien /p/<programme> ouvert avant connexion → on affiche sa présentation
  if(window.udtVitrine)udtVitrine.consumePending();
}
function renderProgTabs(){
  const tabs=document.getElementById('prog-tabs');
  const sel=document.getElementById('f-prog');
  const sel2=document.getElementById('admin-filter-prog');

  // Trier : accessibles en premier, puis verrouillés
  // Pour admins : Training en premier
  const isAdmin=currentProfile?.role==='admin';
  // Ordre : Training, Affiliate, HYROX, 3 Days, Running Club, Toes to Bar… puis les autres (vitrine.js)
  const ord=p=>(window.udtVitrine?udtVitrine.orderIndex(p.slug):(p.slug==='training'?0:999));
  // Coachs : toutes les programmations. Athlètes : uniquement celles auxquelles ils ont accès
  // (les autres se trouvent dans « Accès aux programmations »).
  const sorted=[...programmes].filter(p=>isAdmin||hasAccess(p)).sort((a,b)=>(ord(a)-ord(b))||a.name.localeCompare(b.name));

  tabs.innerHTML=sorted.map(p=>{
    const locked=!hasAccess(p);
    return`<button class="prog-tab ${locked?'prog-tab-locked':''}" data-id="${p.id}" onclick="selectProg('${p.id}')">${p.name}${locked?' 🔒':''}</button>`;
  }).join('');
  sel.innerHTML=programmes.map(p=>`<option value="${p.id}">${p.name}</option>`).join('');
  sel2.innerHTML='<option value="">Tous</option>'+programmes.map(p=>`<option value="${p.id}">${p.name}</option>`).join('');
  if(sorted.length>0)activateProgTab(sorted[0].id);
}
function selectProg(id){currentProg=programmes.find(p=>p.id===id);activateProgTab(id);renderDayStrip();renderSessions();}
function activateProgTab(id){
  document.querySelectorAll('.prog-tab').forEach(t=>{
    const p=programmes.find(p=>p.id===t.dataset.id);if(!p)return;
    if(t.dataset.id===id){t.style.borderColor=p.color;t.style.color=p.color;t.style.background=p.color+'18';}
    else{t.style.cssText='';}
  });
  if(currentProg)document.getElementById('prog-topbar-title').textContent=currentProg.name.toUpperCase();
  // Coach : bouton « copier le lien » de la programmation affichée
  const lb=document.getElementById('prog-link-btn');
  if(lb){const ok=currentProfile?.role==='admin'&&currentProg&&window.udtVitrine&&udtVitrine.cfgOf(currentProg.slug);lb.style.display=ok?'':'none';if(ok)lb.onclick=()=>udtVitrine.copyLink(currentProg.slug,null);}
}

// WEEK / DAY
function getWeekDates(off=0){
  const now=new Date(),day=now.getDay(),mon=new Date(now);
  mon.setDate(now.getDate()-(day===0?6:day-1)+off*7);
  return Array.from({length:7},(_,i)=>{const d=new Date(mon);d.setDate(mon.getDate()+i);return d;});
}
function getWeekNum(d){
  const dt=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));
  dt.setUTCDate(dt.getUTCDate()+4-(dt.getUTCDay()||7));
  const y=new Date(Date.UTC(dt.getUTCFullYear(),0,1));
  return Math.ceil((((dt-y)/86400000)+1)/7);
}
async function renderDayStrip(){
  if(!currentProg)return;
  // === ONE-SHOT : navigation par semaine relative basée sur start_date athlète ===
  if(isOneshotProg(currentProg)){
    const total=currentProg.total_weeks||8;
    // Récupérer la start_date de l'athlète pour ce programme
    let startISO=null;
    if(currentUser){
      const {data:acc}=await sb.from('programme_access').select('start_date').eq('athlete_id',currentUser.id).eq('programme_id',currentProg.id).maybeSingle();
      startISO=acc?.start_date||null;
    }
    // Calcul de la semaine courante de l'athlète si on a une start_date
    let athleteCurWeek=1;
    if(startISO){
      const start=new Date(startISO+'T12:00:00');
      const today=new Date();
      const diffDays=Math.floor((today-start)/86400000);
      athleteCurWeek=Math.max(1,Math.min(total,Math.floor(diffDays/7)+1));
    }
    if(currentWeekOffset===0&&!window.__oneshotInit){window.__oneshotInit=true;currentWeekOffset=athleteCurWeek-1;}
    const weekNum=Math.max(1,Math.min(total,currentWeekOffset+1));
    // Dates réelles pour cette semaine (depuis start_date)
    let weekDates=null;
    if(startISO){
      const wkStart=new Date(startISO+'T12:00:00');
      wkStart.setDate(wkStart.getDate()+(weekNum-1)*7);
      weekDates=Array.from({length:7},(_,i)=>{const d=new Date(wkStart);d.setDate(wkStart.getDate()+i);return d;});
    }
    const label=weekDates
      ? `Sem. ${weekNum}/${total} — ${weekDates[0].getDate()} ${MONTHS[weekDates[0].getMonth()]} au ${weekDates[6].getDate()} ${MONTHS[weekDates[6].getMonth()]}`
      : `Semaine ${weekNum} / ${total}`;
    document.getElementById('week-label').textContent=label;
    // Sessions du programme pour cette semaine
    const {data}=await sb.from('sessions').select('day_of_week').eq('programme_id',currentProg.id).eq('week_number',weekNum);
    const withContent=hasAccess(currentProg)?new Set((data||[]).map(s=>s.day_of_week)):new Set();
    const dayLabels=['LUN','MAR','MER','JEU','VEN','SAM','DIM'];
    const pillsHtml=Array.from({length:7},(_,dow)=>{
      const dateNum=weekDates?weekDates[dow].getDate():`J${dow+1}`;
      const isActive=selectedDate===`__w${weekNum}d${dow}`;
      return `<div class="day-pill ${isActive?'active':''} ${withContent.has(dow)?'has-content':''}" onclick="selectDateOneshot(${weekNum},${dow})">
        <div class="day-name">${dayLabels[dow]}</div><div class="day-num">${dateNum}</div>
      </div>`;
    }).join('');
    document.getElementById('day-strip').innerHTML=pillsHtml+`<div class="day-pill day-pick-trigger" onclick="toggleDatePicker(event)" title="Choisir une semaine">
      <div class="pick-cal">📅</div><div class="pick-arrow">▾</div>
    </div>`;
    return;
  }
  const dates=getWeekDates(currentWeekOffset);
  const wk=getWeekNum(dates[0]);
  document.getElementById('week-label').textContent=`Sem. ${wk} — ${MONTHS[dates[0].getMonth()]}`;
  const isos=dates.map(d=>udtIso(d));
  const {data}=await sb.from('sessions').select('date').eq('programme_id',currentProg.id).in('date',isos);
  const withContent=hasAccess(currentProg)?new Set((data||[]).map(s=>s.date)):new Set();
  const pillsHtml=dates.map(d=>{
    const iso=udtIso(d);
    return `<div class="day-pill ${iso===selectedDate?'active':''} ${withContent.has(iso)?'has-content':''}" onclick="selectDate('${iso}')">
      <div class="day-name">${DAYS[d.getDay()]}</div><div class="day-num">${d.getDate()}</div>
    </div>`;
  }).join('');
  document.getElementById('day-strip').innerHTML=pillsHtml+`<div class="day-pill day-pick-trigger" onclick="toggleDatePicker(event)" title="Choisir une date">
    <div class="pick-cal">📅</div><div class="pick-arrow">▾</div>
  </div>`;
}
function selectDate(iso){selectedDate=iso;renderDayStrip();renderSessions();}
function selectDateOneshot(weekNum,dow){selectedDate=`__w${weekNum}d${dow}`;renderDayStrip();renderSessions();}
function changeWeek(dir){
  if(isOneshotProg(currentProg)){
    const total=currentProg.total_weeks||8;
    currentWeekOffset=Math.max(0,Math.min(total-1,currentWeekOffset+dir));
  } else {
    currentWeekOffset+=dir;
  }
  renderDayStrip();renderSessions();
}

// ====================================================================
// SÉLECTEUR DE DATE RAPIDE (mini-calendrier déroulant)
// ====================================================================
let _dpState={year:null,month:null}; // mois affiché dans le picker

function toggleDatePicker(ev){
  if(ev){ev.stopPropagation();}
  const pop=document.getElementById('date-picker-pop');
  if(!pop)return;
  const isOpen=pop.style.display!=='none';
  if(isOpen){closeDatePicker();return;}
  // Init : mois affiché = celui de la semaine courante
  if(isOneshotProg(currentProg)){
    _dpState.year=null;_dpState.month=null;
  } else {
    const dates=getWeekDates(currentWeekOffset);
    const ref=dates[0];
    _dpState.year=ref.getFullYear();
    _dpState.month=ref.getMonth();
  }
  renderDatePicker();
  pop.style.display='';
  document.querySelectorAll('.day-pick-trigger').forEach(el=>el.classList.add('open'));
  // Fermeture au clic ailleurs
  setTimeout(()=>document.addEventListener('click',_dpOutsideClick),0);
}

function closeDatePicker(){
  const pop=document.getElementById('date-picker-pop');
  if(pop)pop.style.display='none';
  document.querySelectorAll('.day-pick-trigger').forEach(el=>el.classList.remove('open'));
  document.removeEventListener('click',_dpOutsideClick);
}

function _dpOutsideClick(e){
  const pop=document.getElementById('date-picker-pop');
  if(!pop)return;
  if(pop.contains(e.target))return;
  if(e.target.closest('.day-pick-trigger'))return;
  closeDatePicker();
}

function _dpPad(n){return n<10?'0'+n:''+n;}
function _dpIso(d){return d.getFullYear()+'-'+_dpPad(d.getMonth()+1)+'-'+_dpPad(d.getDate());}

function dpChangeMonth(dir){
  let m=_dpState.month+dir, y=_dpState.year;
  if(m<0){m=11;y--;}
  if(m>11){m=0;y++;}
  _dpState.month=m;_dpState.year=y;
  renderDatePicker();
}

function renderDatePicker(){
  const pop=document.getElementById('date-picker-pop');
  if(!pop)return;

  // ===== MODE ONE-SHOT : liste des semaines du programme =====
  if(isOneshotProg(currentProg)){
    const total=currentProg.total_weeks||8;
    const currentWeek=currentWeekOffset+1;
    let sel=null;
    if(typeof selectedDate==='string'&&selectedDate.startsWith('__w')){
      const m=selectedDate.match(/^__w(\d+)d(\d+)$/);
      if(m)sel=parseInt(m[1]);
    }
    let html=`<div class="dp-head"><div class="dp-title">${currentProg.name||'Programme'} — ${total} semaines</div></div>`;
    html+='<div class="dp-weeks">';
    for(let w=1;w<=total;w++){
      const isActive=(sel===w)||(!sel&&w===currentWeek);
      html+=`<button class="dp-week-btn ${isActive?'dp-active':''}" onclick="pickOneshotWeek(${w})">S${w}</button>`;
    }
    html+='</div>';
    pop.innerHTML=html;
    return;
  }

  // ===== MODE CALENDRIER NORMAL =====
  const y=_dpState.year,m=_dpState.month;
  const monthsLong=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const dow=['L','M','M','J','V','S','D'];
  const firstDow=new Date(y,m,1).getDay();
  const startOffset=(firstDow+6)%7; // Lundi = 0
  const daysInMonth=new Date(y,m+1,0).getDate();
  const todayIso=_dpIso(new Date());
  let html=`<div class="dp-head">
    <button class="dp-arrow" onclick="dpChangeMonth(-1)">‹</button>
    <div class="dp-title">${monthsLong[m]} ${y}</div>
    <button class="dp-arrow" onclick="dpChangeMonth(1)">›</button>
  </div>`;
  html+='<div class="dp-grid">';
  for(const d of dow)html+=`<div class="dp-dow">${d}</div>`;
  // Cases du mois précédent (greyed)
  for(let i=0;i<startOffset;i++){
    const d=new Date(y,m,1-(startOffset-i));
    html+=`<div class="dp-cell dp-other" onclick="pickCalendarDate('${_dpIso(d)}')">${d.getDate()}</div>`;
  }
  // Cases du mois courant
  for(let day=1;day<=daysInMonth;day++){
    const d=new Date(y,m,day);
    const iso=_dpIso(d);
    const isToday=iso===todayIso;
    const isActive=iso===selectedDate;
    html+=`<div class="dp-cell ${isToday?'dp-today':''} ${isActive?'dp-active':''}" onclick="pickCalendarDate('${iso}')">${day}</div>`;
  }
  // Cases du mois suivant (pour remplir la grille)
  const used=startOffset+daysInMonth;
  const trail=(7-(used%7))%7;
  for(let i=1;i<=trail;i++){
    const d=new Date(y,m+1,i);
    html+=`<div class="dp-cell dp-other" onclick="pickCalendarDate('${_dpIso(d)}')">${i}</div>`;
  }
  html+='</div>';
  html+=`<div class="dp-foot"><button class="dp-today-btn" onclick="pickCalendarDate('${todayIso}')">Aujourd'hui</button></div>`;
  pop.innerHTML=html;
}

function pickCalendarDate(iso){
  // Calcule l'offset de semaine entre aujourd'hui et la date choisie
  const today=new Date();
  const todayDay=today.getDay();
  const todayMon=new Date(today);
  todayMon.setDate(today.getDate()-(todayDay===0?6:todayDay-1));
  todayMon.setHours(0,0,0,0);

  const [yy,mm,dd]=iso.split('-').map(Number);
  const picked=new Date(yy,mm-1,dd);
  const pDay=picked.getDay();
  const pMon=new Date(picked);
  pMon.setDate(picked.getDate()-(pDay===0?6:pDay-1));
  pMon.setHours(0,0,0,0);

  const diffMs=pMon-todayMon;
  currentWeekOffset=Math.round(diffMs/(7*86400000));
  selectedDate=iso;
  closeDatePicker();
  renderDayStrip();
  renderSessions();
}

function pickOneshotWeek(weekNum){
  currentWeekOffset=weekNum-1;
  // Sélectionne le 1er jour de la semaine choisie (lundi = dow 0 côté one-shot)
  selectedDate=`__w${weekNum}d0`;
  closeDatePicker();
  renderDayStrip();
  renderSessions();
}

