/* =========================================================================
   PROFIL — sections pliables (Performances, Badges) + mise en page ordi
   - « Performances » (PR / WODs / Benchmarks) et « Badges » sont repliés par
     défaut ; l'état ouvert / fermé est mémorisé par appareil.
   - En-tête de Performances : chiffres cliquables (PR → page PR, WODs →
     calendrier, Benchmarks → page PR), même section fermée.
   - Ordi / tablette (>= 900 px) : colonne gauche (profil, sections) et
     colonne droite (suivi de charge puis menu : thème, abonnements, admin,
     déconnexion…), pour que le menu reste visible sans défiler. Téléphone : ordre inchangé.
   ========================================================================= */
(function(){
  if(window.__profilLayoutBound)return;
  window.__profilLayoutBound=true;

  const CSS=`
  .pf-fold{margin:0 20px 16px;background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden}
  .pf-fold-head{width:100%;display:flex;align-items:center;gap:10px;padding:12px 14px;background:transparent;border:0;
    color:var(--text);font:inherit;cursor:pointer;text-align:left}
  .pf-fold-head .pf-ic{font-size:15px}
  .pf-fold-head .pf-t{font-size:13px;font-weight:700;flex:1}
  .pf-fold-head .pf-sum{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
  .pf-chip{font-size:11px;color:var(--muted);padding:3px 8px;border:1px solid var(--border);border-radius:20px;white-space:nowrap}
  .pf-chip b{color:var(--text);font-weight:700}
  .pf-chip[data-go]{cursor:pointer}
  .pf-chip[data-go]:hover{border-color:var(--accent);color:var(--accent)}
  .pf-chip[data-go]:hover b{color:var(--accent)}
  .pf-fold-head .pf-chev{color:var(--muted);font-size:16px;transition:transform .2s;display:inline-block}
  .pf-fold.open .pf-chev{transform:rotate(90deg)}
  .pf-fold-body{display:none;padding:0 14px 14px}
  .pf-fold.open .pf-fold-body{display:block}
  .pf-fold .profil-stats{margin:0}
  #profil-badges-section [style*="grayscale(1)"]{display:none!important}
  #pf-fold-badges #profil-badges-section{margin:0!important;padding:0!important;border:0!important;background:transparent!important}
  #pf-fold-perf .stat-box[data-go]{cursor:pointer;position:relative}
  #pf-fold-perf .stat-box[data-go]:hover{background:var(--card2)}
  #pf-fold-perf .stat-box[data-go]::after{content:'›';position:absolute;top:6px;right:8px;font-size:12px;color:var(--muted)}
  .pf-grp{margin:0 0 6px}
  .pf-grp-h{display:flex;align-items:center;gap:10px;width:calc(100% - 40px);margin:18px 20px 12px;padding:4px 0 8px;background:none;border:0;
    border-bottom:2px solid color-mix(in srgb,var(--accent) 55%,transparent);
    color:var(--text);font:400 22px 'Bebas Neue',sans-serif;letter-spacing:2px;cursor:pointer;text-align:left}
  .pf-grp-h::before{content:'';width:4px;height:18px;border-radius:2px;background:var(--accent);flex:none}
  .pf-grp-h .pf-gt{flex:1}
  .pf-grp-h .pf-gn{font:600 12px 'DM Sans',sans-serif;letter-spacing:0;color:var(--muted)}
  .pf-grp-h .pf-chev{font-size:20px;color:var(--accent);transition:transform .2s;display:inline-block}
  .pf-grp:not(.open)>.pf-grp-h{border-bottom-color:var(--border)}
  .pf-grp.open>.pf-grp-h .pf-chev{transform:rotate(90deg)}
  .pf-grp>.pf-grp-b{display:none}
  .pf-grp.open>.pf-grp-b{display:block}
  .pf-grp-b>.udtf{margin-top:0}
  .pf-grp-b>#charge-section{margin-bottom:16px}
  @media (min-width:900px){#pf-top .pf-grp-h{width:100%;margin-left:0!important;margin-right:0!important}#pf-top .pf-grp-b>*{margin-left:0!important;margin-right:0!important}}
  @media (max-width:420px){.pf-fold-head .pf-sum{flex-wrap:nowrap;gap:4px}.pf-chip{font-size:10px;padding:2px 6px}.pf-fold-head{gap:8px}}
  @media (min-width:900px){
    #page-profil.active{display:grid!important;grid-template-columns:minmax(320px,380px) minmax(0,1fr);
      grid-template-rows:auto auto auto 1fr;column-gap:24px;align-content:start;
      padding-left:max(20px,calc((100vw - 1320px)/2));padding-right:max(20px,calc((100vw - 1320px)/2))}
    #page-profil.active>.topbar{grid-column:1/-1;grid-row:1;margin-left:0;margin-right:0;padding-left:0;padding-right:0}
    #page-profil.active>#charge-section{grid-column:1/-1;grid-row:2;margin:12px 0 20px;min-width:0}
    #page-profil.active>#pf-top{grid-column:1;grid-row:3;min-width:0}
    #page-profil.active>#pf-bottom{grid-column:2;grid-row:3;min-width:0;align-self:start;margin-bottom:16px}
    #page-profil.active>#charge-section:empty{display:none}
    #page-profil.active>#charge-section::before{content:'Suivi de la charge';display:block;font:400 22px 'Bebas Neue',sans-serif;letter-spacing:2px;color:var(--text);
      padding:4px 0 8px 14px;margin-bottom:12px;border-bottom:2px solid color-mix(in srgb,var(--accent) 55%,transparent);
      background:linear-gradient(var(--accent),var(--accent)) left 10px/4px 18px no-repeat}
    #page-profil.active>#charge-section .chg-card{max-width:none}
    #pf-top>*{margin-left:0!important;margin-right:0!important}
    #pf-top>.profil-header{padding-left:0;padding-right:0}
    #pf-bottom{background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden;padding-bottom:12px}
    #pf-bottom>.btn-logout{margin-left:14px;margin-right:14px;width:calc(100% - 28px)}
  }`;

  const store={
    get(k){try{return localStorage.getItem('pf-fold-'+k)==='1';}catch(e){return false;}},
    set(k,v){try{localStorage.setItem('pf-fold-'+k,v?'1':'0');}catch(e){}}
  };

  function makeFold(id,icon,title){
    const f=document.createElement('div');
    f.className='pf-fold'+(store.get(id)?' open':'');
    f.id='pf-fold-'+id;
    f.innerHTML=`<button type="button" class="pf-fold-head" aria-expanded="${store.get(id)}">
        <span class="pf-ic">${icon}</span><span class="pf-t">${title}</span><span class="pf-sum"></span><span class="pf-chev">›</span></button>
      <div class="pf-fold-body"></div>`;
    f.querySelector('.pf-fold-head').addEventListener('click',e=>{
      const go=e.target.closest('[data-go]');
      if(go){e.stopPropagation();goTo(go.dataset.go);return;}
      const open=!f.classList.contains('open');
      f.classList.toggle('open',open);
      f.querySelector('.pf-fold-head').setAttribute('aria-expanded',open);
      store.set(id,open);
    });
    return f;
  }

  function goTo(where){
    if(where==='wod'&&typeof openWodCalendar==='function'){openWodCalendar();return;}
    if(typeof goPage==='function')goPage('pr');
  }

  const txt=id=>{const e=document.getElementById(id);const t=e?e.textContent.trim():'';return t&&t!=='—'?t:'–';};
  function updatePerfSummary(){
    const sum=document.querySelector('#pf-fold-perf .pf-sum');if(!sum)return;
    const h=`<span class="pf-chip" data-go="pr"><b>${txt('stat-pr')}</b> PR</span>`
      +`<span class="pf-chip" data-go="wod"><b>${txt('stat-wod')}</b> WODs</span>`
      +`<span class="pf-chip" data-go="bench"><b>${txt('stat-bench')}</b> Bench.</span>`;
    if(sum.innerHTML!==h)sum.innerHTML=h;
  }
  function updateBadgeSummary(){
    const sum=document.querySelector('#pf-fold-badges .pf-sum');
    const sec=document.getElementById('profil-badges-section');
    if(!sum||!sec)return;
    // nombre de badges obtenus : data-count (rendu Supabase) sinon « X / Y » (ancien rendu)
    let n=sec.dataset.count;
    if(n===undefined){const m=(sec.textContent||'').match(/(\d+)\s*\/\s*(\d+)/);n=m?m[1]:null;}
    const fold=document.getElementById('pf-fold-badges');
    const empty=n===null||+n===0||!sec.textContent.trim();
    if(fold)fold.style.display=empty?'none':'';
    const h=empty?'':`<span class="pf-chip"><b>${n}</b> badge${+n>1?'s':''}</span>`;
    if(sum.innerHTML!==h)sum.innerHTML=h;
  }

  function ensure(){
    const page=document.getElementById('page-profil');if(!page)return;
    // 1) colonnes : haut (profil + sections) / bas (menu)
    let top=document.getElementById('pf-top'),bottom=document.getElementById('pf-bottom');
    const charge=document.getElementById('charge-section');
    if(!top&&charge){
      top=document.createElement('div');top.id='pf-top';
      bottom=document.createElement('div');bottom.id='pf-bottom';
      const kids=[...page.children];
      const ci=kids.indexOf(charge);
      kids.forEach((k,i)=>{
        if(k.classList.contains('topbar')||k===charge)return;
        (i<ci?top:bottom).appendChild(k);
      });
      const tb=page.querySelector(':scope>.topbar');
      if(tb)tb.insertAdjacentElement('afterend',top);else page.prepend(top);
      charge.insertAdjacentElement('afterend',bottom);
    }
    // éléments ajoutés plus tard directement dans la page → dans le bon bloc
    if(top&&bottom&&charge){
      [...page.children].forEach(k=>{
        if(k===top||k===bottom||k===charge||k.classList.contains('topbar'))return;
        const pos=k.compareDocumentPosition(charge);
        (pos&Node.DOCUMENT_POSITION_FOLLOWING?top:bottom).appendChild(k);
      });
    }
    // 2) Performances
    const stats=page.querySelector('.profil-stats');
    if(stats&&!stats.closest('#pf-fold-perf')){
      const f=document.getElementById('pf-fold-perf')||makeFold('perf','🏆','Performances');
      if(!f.parentNode)stats.insertAdjacentElement('beforebegin',f);
      f.querySelector('.pf-fold-body').appendChild(stats);
      const pr=document.getElementById('stat-pr'),bench=document.getElementById('stat-bench');
      [[pr,'pr'],[bench,'bench']].forEach(([el,go])=>{
        const box=el&&el.closest('.stat-box');
        if(box&&!box.dataset.go){box.dataset.go=go;box.addEventListener('click',()=>goTo(go));}
      });
    }
    // 3) Badges
    const badges=document.getElementById('profil-badges-section');
    if(badges&&!badges.closest('#pf-fold-badges')){
      const f=document.getElementById('pf-fold-badges')||makeFold('badges','🏅','Badges');
      const perf=document.getElementById('pf-fold-perf');
      if(!f.parentNode){if(perf)perf.insertAdjacentElement('afterend',f);else badges.insertAdjacentElement('beforebegin',f);}
      f.querySelector('.pf-fold-body').appendChild(badges);
    }
    updatePerfSummary();updateBadgeSummary();
    groupify();
  }

  /* Sous-catégories du Profil : regroupe les cartes par thème (chaque groupe se replie).
     L'ordre interne compte : « Mes profils » (tests) doit suivre Badges/Performances. */
  const GROUPS=[
    {id:'train',t:'Mon entraînement',open:true,ids:['pf-fold-perf','pf-fold-badges','pf-fold-tests']},
    {id:'coach',t:'Mon suivi avec le coach',open:true,ids:['charge-section','ob-card-a','dsp-card','wr-profil-block']},
    {id:'perso',t:'Personnalisation',open:false,ids:['anv-look']},
    {id:'famille',t:'Ma famille',open:false,ids:['udtf-box']}
  ];
  const gStore={
    get(k,d){try{const v=localStorage.getItem('pf-grp-'+k);return v===null?d:v==='1';}catch(e){return d;}},
    set(k,v){try{localStorage.setItem('pf-grp-'+k,v?'1':'0');}catch(e){}}
  };
  function groupify(){
    const top=document.getElementById('pf-top');if(!top)return;
    // Ordi : le suivi de charge sort de la colonne et prend toute la largeur sous le profil
    const desk=window.matchMedia('(min-width:900px)').matches;
    const page=document.getElementById('page-profil'),charge=document.getElementById('charge-section');
    if(desk&&charge&&page&&charge.parentNode!==page){const tb=page.querySelector(':scope>.topbar');if(tb)tb.insertAdjacentElement('afterend',charge);else page.prepend(charge);}
    GROUPS.forEach(g=>{
      const els=g.ids.filter(id=>!(desk&&id==='charge-section')).map(id=>document.getElementById(id)).filter(Boolean);
      let grp=document.getElementById('pf-grp-'+g.id);
      if(!grp){
        if(!els.length)return;
        grp=document.createElement('section');grp.id='pf-grp-'+g.id;
        grp.className='pf-grp'+(gStore.get(g.id,g.open)?' open':'');
        grp.innerHTML='<button type="button" class="pf-grp-h" aria-expanded="'+grp.classList.contains('open')+'"><span class="pf-gt">'+g.t+'</span><span class="pf-gn"></span><span class="pf-chev">›</span></button><div class="pf-grp-b"></div>';
        grp.querySelector('.pf-grp-h').addEventListener('click',()=>{
          const o=grp.classList.toggle('open');grp.querySelector('.pf-grp-h').setAttribute('aria-expanded',o);gStore.set(g.id,o);
        });
      }
      // groupes dans l'ordre, juste sous l'en-tête du profil
      if(grp.parentNode!==top)top.appendChild(grp);
      const body=grp.querySelector('.pf-grp-b');
      // ne déplace que si l'ordre diffère (évite les boucles avec le MutationObserver)
      const cur=[...body.children];
      if(cur.length!==els.length||els.some((e,i)=>cur[i]!==e))els.forEach(e=>body.appendChild(e));
      grp.style.display=els.length?'':'none';
      const n=grp.querySelector('.pf-gn'),t=grp.classList.contains('open')?'':String(els.length);
      if(n.textContent!==t)n.textContent=t;
    });
    // ordre des groupes : après tout autre contenu (en-tête), dans l'ordre défini
    const grps=GROUPS.map(g=>document.getElementById('pf-grp-'+g.id)).filter(Boolean);
    const kids=[...top.children],tail=kids.slice(kids.length-grps.length);
    if(grps.some((g,i)=>tail[i]!==g))grps.forEach(g=>top.appendChild(g));
    // menu du bas : titre de sous-catégorie
    const bottom=document.getElementById('pf-bottom');
    if(bottom&&!document.getElementById('pf-bottom-h')){
      const h=document.createElement('div');h.id='pf-bottom-h';h.className='pf-grp-h';h.style.cursor='default';
      h.innerHTML='<span class="pf-gt">Réglages et compte</span>';bottom.prepend(h);
    }
  }

  let pending=false;
  function schedule(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;ensure();});}

  window._pfBadgesRefresh=schedule;
  function init(){
    if(!document.getElementById('pf-layout-css')){
      const st=document.createElement('style');st.id='pf-layout-css';st.textContent=CSS;document.head.appendChild(st);
    }
    ensure();
    const page=document.getElementById('page-profil');
    if(page)new MutationObserver(schedule).observe(page,{childList:true,subtree:true,characterData:true});
    try{window.matchMedia('(min-width:900px)').addEventListener('change',schedule);}catch(e){}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
