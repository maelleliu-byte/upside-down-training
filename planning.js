// SESSIONS
function hasAccess(prog){
  if(!prog)return false;
  if(currentProfile?.role==='admin')return true;
  return myAccessIds.has(prog.id)||myAccess.has(prog.slug);
}

// ── DIFFUSION — aperçu semaine pour les non-abonnés ───────
const SESSION_TYPE_LABELS={
  wod:'WOD',strength:'Force',weightlifting:'Weightlifting',gymnastics:'Gymnastics',
  renforcement:'Renforcement',bodybuilding:'Bodybuilding',skill:'Skill',
  warmup:'Échauffement',mobility:'Mobilité',engine:'Engine',run:'Run'
};
const SESSION_TYPE_ICONS={
  wod:'🔥',strength:'🏋️',weightlifting:'⚡',gymnastics:'🤸',
  renforcement:'💪',bodybuilding:'💎',skill:'🎯',
  warmup:'🌀',mobility:'🧘',engine:'🚀',run:'🏃'
};

async function renderProgramWeekBroadcast(prog, area) {
  // Programmation de la vitrine : on affiche sa présentation complète (photo, textes, prix, essai)
  if (window.udtVitrine && udtVitrine.cfgOf(prog.slug)) {
    udtVitrine.css();
    area.innerHTML = '<div style="padding:16px">' + udtVitrine.cardHTML(prog, {
      ctaAction: (prog.is_free ? 'claimFreeAccess' : 'subscribeToProg') + "('" + prog.id + "')",
      staff: udtVitrine.isStaff()
    }) + '</div>';
    return;
  }
  // Charger les séances de la semaine courante (sans contenu — juste titre et type)
  const today = new Date();
  const dow = today.getDay();
  const mon = new Date(today);
  mon.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const toIso = d => d.toISOString().split('T')[0];

  const { data: sessions } = await sb.from('sessions')
    .select('date,title,type,color')
    .eq('programme_id', prog.id)
    .neq('type', 'separator')
    .gte('date', toIso(mon))
    .lte('date', toIso(sun))
    .order('date').order('sort_order', { ascending: true, nullsFirst: false });

  // Regrouper par jour
  const byDate = {};
  const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    byDate[toIso(d)] = { label: DAY_NAMES[i], sessions: [] };
  }
  for (const s of (sessions || [])) {
    if (byDate[s.date]) byDate[s.date].sessions.push(s);
  }

  const hasAny = (sessions || []).length > 0;
  const todayIso = toIso(today);

  const daysHtml = Object.entries(byDate).map(([iso, day]) => {
    const isToday = iso === todayIso;
    const hasSessions = day.sessions.length > 0;
    const isPast = iso < todayIso;
    return `<div style="
      flex:0 0 auto;min-width:72px;border-radius:12px;padding:8px 6px 10px;text-align:center;
      background:${isToday ? 'color-mix(in srgb,var(--accent) 8%,transparent)' : 'var(--card2)'};
      border:1.5px solid ${isToday ? 'var(--accent)' : 'var(--border)'};
      opacity:${isPast && !isToday ? '0.6' : '1'};
    ">
      <div style="font-size:9px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${isToday ? 'var(--accent)' : 'var(--muted)'};">${day.label}</div>
      <div style="font-size:10px;color:var(--muted);margin-bottom:6px">${new Date(iso + 'T12:00:00').getDate()}</div>
      ${hasSessions
        ? day.sessions.map(s => `
          <div style="
            padding:4px 3px;margin-bottom:3px;border-radius:6px;
            background:${s.color ? s.color + '22' : 'color-mix(in srgb,var(--accent) 8%,transparent)'};
            border:1px solid ${s.color ? s.color + '44' : 'color-mix(in srgb,var(--accent) 20%,transparent)'};
          ">
            <div style="font-size:14px;line-height:1">${SESSION_TYPE_ICONS[s.type] || '📋'}</div>
            <div style="font-size:8px;font-weight:700;color:var(--text2);line-height:1.2;margin-top:2px">${SESSION_TYPE_LABELS[s.type] || s.type || ''}</div>
          </div>`).join('')
        : `<div style="font-size:18px;opacity:0.25;margin-top:4px">—</div>`
      }
    </div>`;
  }).join('');

  area.innerHTML = `<div class="locked-screen">
    <div class="locked-icon">🔒</div>
    <div class="locked-title">${prog.name}</div>
    <div class="locked-desc">Abonne-toi pour accéder à la programmation complète et voir le détail de chaque séance.</div>

    ${hasAny ? `
    <div style="width:100%;margin-bottom:16px">
      <div style="font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted);margin-bottom:10px;text-align:center">Aperçu · Cette semaine</div>
      <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;-ms-overflow-style:none;scrollbar-width:none">
        ${daysHtml}
      </div>
    </div>` : ''}

    <button class="btn-unlock" onclick="goPage('abos')">Voir les abonnements</button>
  </div>`;
}

async function renderSessions(){
  if(!currentProg)return;
  const area=document.getElementById('sessions-area');
  if(!hasAccess(currentProg)){
    await renderProgramWeekBroadcast(currentProg, area);
    return;
  }

  area.innerHTML='<div class="spinner"></div>';
  // ONE-SHOT : selectedDate format "__wNdM" -> requête par week_number + day_of_week
  let sessionsQuery;
  if(isOneshotProg(currentProg)&&typeof selectedDate==='string'&&selectedDate.startsWith('__w')){
    const m=selectedDate.match(/^__w(\d+)d(\d+)$/);
    if(m){
      sessionsQuery=sb.from('sessions').select('*').eq('programme_id',currentProg.id)
        .eq('week_number',parseInt(m[1])).eq('day_of_week',parseInt(m[2]))
        .order('sort_order',{ascending:true,nullsFirst:false}).order('created_at');
    }
  }
  if(!sessionsQuery){
    sessionsQuery=sb.from('sessions').select('*').eq('programme_id',currentProg.id).eq('date',selectedDate).order('sort_order',{ascending:true,nullsFirst:false}).order('created_at');
  }
  const {data:sessions}=await sessionsQuery;
  if(!sessions||sessions.length===0){area.innerHTML='<div class="empty fade-up"><div class="empty-icon">🗓</div><p>Pas de séance<br>programmée ce jour.</p></div>';return;}
  area.innerHTML='';
  for(const s of sessions){
    if(s.type==='separator'){
      area.insertAdjacentHTML('beforeend',buildSeparatorCard(s));
    } else {
      area.insertAdjacentHTML('beforeend',await buildSessionCard(s));
    }
  }
}

async function buildSessionCard(s){
  try{if(window.udtAllure&&window.udtAllure.use)await window.udtAllure.use(s.athlete_id||null,s.title||'');}catch(e){}
  // Multi-vidéos (avec fallback legacy)
  let _vids=[];
  try{_vids=Array.isArray(s.videos)?s.videos:(typeof s.videos==='string'?JSON.parse(s.videos):[]);}catch(e){_vids=[];}
  if((!_vids||!_vids.length)&&s.youtube_url){_vids=[{url:s.youtube_url,label:s.youtube_label||''}];}
  const videoHtml=_vids.length?`<div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">${_vids.map((v,i)=>`<a href="${v.url}" target="_blank" rel="noopener" class="udt-vid">
    <span class="udt-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg></span>
    <div style="flex:1;min-width:0">
      <div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${v.label||'Voir la vidéo démo'}${_vids.length>1?` <span style="color:var(--muted);font-weight:400">· ${i+1}/${_vids.length}</span>`:''}</div>
      <div style="font-size:11px;color:var(--muted);margin-top:2px">Ouvrir sur YouTube</div>
    </div>
    <span class="udt-vid-go" aria-hidden="true">↗</span>
  </a>`).join('')}</div>`:'';
  const intensity=s.intensity;
  let intHtml='';
  if(intensity){const pct=intensity*10;const col=intensity<=4?'var(--blue)':intensity<=7?'var(--accent)':'var(--red)';intHtml=`<div class="intensity-bar"><div class="int-row"><span class="int-label">Intensité</span><span class="int-val" style="color:${col}">${intensity}/10</span></div><div class="int-track"><div class="int-fill" style="width:${pct}%;background:${col}"></div></div></div>`;}
  const targetHtml=s.target?`<div class="info-block"><div class="info-block-title"><span>🎯</span> Target</div><div class="info-block-text">${s.target}</div></div>`:'';
  const tipsHtml=typeof tipsWithRpeHtml==='function'?tipsWithRpeHtml(s):(s.tips?`<div class="info-block"><div class="info-block-title"><span>💡</span> Coaching Tips</div><div class="info-block-text">${s.tips}</div></div>`:'');

  // Scaling par niveau
  const scalingHtml=[
    s.scaling_inter?`<div class="scaling-block scaling-block-inter"><div class="scaling-label" style="color:var(--red)">Intermédiaire</div><div class="scaling-text">${s.scaling_inter}</div></div>`:'',
    s.scaling_scaled?`<div class="scaling-block scaling-block-scaled"><div class="scaling-label" style="color:var(--blue)">Scaled</div><div class="scaling-text">${s.scaling_scaled}</div></div>`:'',
    s.scaling_foundation?`<div class="scaling-block scaling-block-found"><div class="scaling-label" style="color:var(--purple)">Fondation</div><div class="scaling-text">${s.scaling_foundation}</div></div>`:''
  ].join('');

  // renderContentWithCharges normalise tout en <br> — pas besoin de test isHtml
  let contentHtml=(window.udtAllure&&window.udtAllure.renderAs)?window.udtAllure.renderAs(s.athlete_id||null,s.title||'',()=>renderContentWithCharges(s.content||'')):renderContentWithCharges(s.content||'');
  const isMulti=s.multi_score&&s.score_count>0;
  if(s.id){window.__ivCtx=window.__ivCtx||{};window.__ivCtx[s.id]=(s.title||'')+' '+(s.content||'');}
  const isText=s.score_type==='text';
  // Bloc FORCE en séries : une ligne par série, reps + charge + RPE
  const strl=(!isMulti&&!isText)?strengthSetSlots(s):null;
  const isStrength=!strl&&s.type==='strength'&&s.sets>0;
  const scoreLabels=s.score_labels?JSON.parse(s.score_labels):(s.score_label1?[s.score_label1,s.score_label2].filter(Boolean):[]);

  // « 5 ROUNDS FOR LOAD » : une charge par round (R1…R5), score = charge totale
  const fl=(!strl&&!isText&&!isStrength&&!isMulti)?forLoadSlots(s):0;
  // Bloc en charge découpé en parties (ex. WEIGHTLIFTING) : un score par partie
  const autoParts=(!fl&&!strl&&!isText&&!isStrength&&!isMulti&&s.score_type==='weight')?weightPartSlots(s.content):null;
  // Bloc ENGINE / RUN en intervalles (ex. 3x 8:00) : une ligne par intervalle, valeur + RPE
  const ivl=(!fl&&!strl&&!isStrength&&!isMulti&&!autoParts)?intervalScoring(s):null;

  // Score input
  let scoreInputHtml='';
  if(fl){
    scoreInputHtml=`<div class="multi-score-inputs" data-forload="${fl}">
      <div style="display:grid;grid-template-columns:repeat(${Math.min(fl,5)},minmax(0,1fr));gap:6px">${Array.from({length:fl},(_,i)=>`<div style="display:flex;flex-direction:column;gap:3px"><div class="multi-score-lbl" style="min-width:0;font-size:10px;text-align:center">R${i+1}</div><input class="multi-score-input" id="score-${i}-${s.id}" data-stype="weight" type="text" inputmode="decimal" placeholder="kg" oninput="forLoadTotal('${s.id}')" style="width:100%;min-width:0;box-sizing:border-box;text-align:center;padding:9px 4px"></div>`).join('')}</div>
      <div class="fl-total" id="fl-tot-${s.id}" style="display:flex;justify-content:space-between;align-items:baseline;margin-top:8px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:12px;color:var(--muted)"><span>CHARGE TOTALE · score</span><b style="font-size:16px;color:var(--text)">– kg</b></div>
    </div>`;
  } else if(strl){
    const rpeOpts=Array.from({length:19},(_,k)=>1+k/2).map(n=>`<option value="${n}">RPE ${String(n).replace('.',',')}</option>`).join('');
    let idx=0;
    scoreInputHtml=`<div class="multi-score-inputs" data-strsets="1">${strl.map((p,pi)=>`${strl.length>1||p.label?`<div class="iv-group-h">${escapeHtml(p.label||('PARTIE '+(pi+1)))}${p.n>1?' · '+p.n+' séries':''}</div>`:''}${Array.from({length:p.n},(_,j)=>{const i=idx++;
      return `<div class="multi-score-row">
        <div class="multi-score-lbl" style="min-width:30px">S${j+1}</div>
        <input class="multi-score-input" id="sreps-${i}-${s.id}" data-stype="reps" type="text" inputmode="numeric" aria-label="Reps" placeholder="reps" value="${(p.rs&&p.rs[j])||p.reps||''}" style="flex:0 0 58px;width:58px;min-width:0;padding:9px 4px;text-align:center">
        <input class="multi-score-input" id="score-${i}-${s.id}" data-stype="weight" data-spart="${pi}" data-sset="${j}" data-plbl="${escapeHtml(p.label||'')}" type="text" inputmode="decimal" placeholder="kg" style="flex:1 1 0;min-width:0">
        <select class="multi-score-input" id="rpe-${i}-${s.id}" data-stype="rpe" aria-label="RPE" style="flex:0 0 80px;width:80px;min-width:0;padding:9px 4px"><option value="">RPE</option>${rpeOpts}</select>
      </div>`;}).join('')}`).join('')}</div>`;
  } else if(ivl){
    const pace=ivl.unit==='/km';
    const _gStart={},_gOf=[],_gIdx=[];
    if(ivl.groups&&ivl.groups.length>1){let k=0;ivl.groups.forEach((g,gi)=>{_gStart[k]=`Série ${gi+1} · ${escapeHtml(g.label)}`;for(let j=0;j<g.n;j++){_gOf[k+j]=gi+1;_gIdx[k+j]=j+1;}k+=g.n;});}
    const _grp=ivl.groups&&ivl.groups.length>1?ivl.groups.map(g=>g.n).join(','):'';
    scoreInputHtml=`<div class="multi-score-inputs" data-intervals="${ivl.n}" data-unit="${ivl.unit}" data-stype="${ivl.stype}" data-groups="${_grp}">${Array.from({length:ivl.n},(_,i)=>`${_gStart[i]?`<div class="iv-group-h">${_gStart[i]}</div>`:''}
      <div class="multi-score-row">
        <div class="multi-score-lbl" style="min-width:48px">${ivl.labels&&ivl.labels[i]?escapeHtml(ivl.labels[i]):ivl.word+(ivl.n>1?' '+(_gIdx[i]||i+1):'')}</div>
        <input class="multi-score-input" id="score-${i}-${s.id}" data-stype="${ivl.stype}" type="text" style="flex:1 1 0;min-width:0" ${pace?'inputmode="text" placeholder="4:30 /km" pattern="\\d{1,2}:\\d{2}"':ivl.unit==='time'?'inputmode="text" placeholder="1:20" pattern="\\d{1,2}:\\d{2}"':'inputmode="decimal" placeholder="'+ivl.unit+'"'}>
        <select class="multi-score-input" id="rpe-${i}-${s.id}" data-stype="rpe" aria-label="RPE" style="flex:0 0 80px;width:80px;min-width:0;padding:9px 4px"><option value="">RPE</option>${Array.from({length:19},(_,k)=>1+k/2).map(n=>`<option value="${n}">RPE ${String(n).replace('.',',')}</option>`).join('')}</select>
      </div>`).join('')}</div>`;
  } else if(isText){
    scoreInputHtml=`<div class="score-input-row"><textarea class="score-input" id="score-input-${s.id}" style="height:60px;resize:none;line-height:1.5;font-size:13px" placeholder="Décris ta séance, tes sensations..."></textarea></div>`;
  } else if(isStrength){
    const setsArr=Array.from({length:s.sets},(_,i)=>`<div class="set-row"><div class="set-label">Série ${i+1}</div><input class="set-input" id="set-${s.id}-${i}" type="number" step="0.5" min="0" placeholder="kg"></div>`).join('');
    scoreInputHtml=`<div class="sets-inputs">${setsArr}</div>`;
  } else if(autoParts){
    let idx=0;
    scoreInputHtml=`<div class="multi-score-inputs" data-autoparts="1">${autoParts.map((p,pi)=>{
      const ins=Array.from({length:p.n},(_,j)=>{const i=idx++;
        return `<div class="multi-score-row" style="flex:1;min-width:52px;flex-direction:column;align-items:stretch;gap:3px">${p.n>1?`<div class="multi-score-lbl" style="min-width:0;font-size:10px;text-align:center">S${j+1}</div>`:''}<input class="multi-score-input" id="score-${i}-${s.id}" data-stype="weight" data-part="${p.pi}" data-set="${p.off+j}" data-plbl="${escapeHtml(p.label)}" type="text" inputmode="decimal" placeholder="kg" style="padding:9px 4px"></div>`;}).join('');
      return `<div><div class="multi-score-lbl" style="margin-bottom:4px">${escapeHtml(p.label)}${p.n>1?' · '+p.n+' séries':''}</div><div style="display:flex;gap:6px;flex-wrap:wrap">${ins}</div></div>`;
    }).join('')}</div>`;
  } else if(false&&ivl){
    scoreInputHtml=`<div class="multi-score-inputs" data-intervals="${ivl.n}" data-unit="${ivl.unit}">${Array.from({length:ivl.n},(_,i)=>`
      <div class="multi-score-row">
        <div class="multi-score-lbl" style="min-width:58px">${ivl.word} ${i+1}</div>
        <input class="multi-score-input" id="score-${i}-${s.id}" data-stype="${ivl.stype}" type="text" inputmode="decimal" placeholder="${ivl.unit}">
        <select class="multi-score-input" id="rpe-${i}-${s.id}" data-stype="rpe" aria-label="RPE" style="flex:0 0 84px;padding:9px 4px"><option value="">RPE</option>${Array.from({length:19},(_,k)=>1+k/2).map(n=>`<option value="${n}">RPE ${String(n).replace('.',',')}</option>`).join('')}</select>
      </div>`).join('')}</div>`;
  } else if(isMulti){
    const count=s.score_count||scoreLabels.length||2;
    scoreInputHtml=`<div class="multi-score-inputs">
      ${Array.from({length:count},(_,i)=>{
        const pl=scoreLblParse(scoreLabels[i]||`Score ${i+1}`),ty=pl.type||s.score_type;
        return `
        <div class="multi-score-row">
          <div class="multi-score-lbl">${pl.label}</div>
          <input class="multi-score-input" id="score-${i}-${s.id}" data-stype="${ty}" type="text" ${ty==='time'||ty==='pace'?`inputmode="text" placeholder="${ty==='pace'?'4:30 /km':'2:00'}" pattern="\\d{1,2}:\\d{2}" onblur="checkTimeInput(this)" oninput="this.classList.remove('bad-time')"`:`placeholder="${getScorePlaceholder(ty)}${ty==='weight'?' kg':''}"`}>
        </div>`;}).join('')}
    </div>`;
  } else if(s.score_type==='time'){
    // Temps : champs minutes + secondes séparés + option WOD non terminé → reps réalisées
    scoreInputHtml=`<div class="rounds-inputs">
        <div class="rounds-field"><div class="rounds-lbl">Minutes</div><input class="score-input" id="time-min-${s.id}" type="number" inputmode="numeric" min="0" placeholder="14"></div>
        <div class="rounds-plus">:</div>
        <div class="rounds-field"><div class="rounds-lbl">Secondes</div><input class="score-input" id="time-sec-${s.id}" type="number" inputmode="numeric" min="0" max="59" placeholder="32"></div>
      </div>
      <input type="hidden" id="score-input-${s.id}">
      <label class="dnf-toggle"><input type="checkbox" id="dnf-${s.id}" onchange="onDnfToggle('${s.id}')"> <span>WOD non terminé</span></label>
      <div class="score-input-row dnf-reps-row" id="dnf-reps-row-${s.id}" style="display:none"><input class="score-input" id="dnf-reps-${s.id}" type="number" inputmode="numeric" placeholder="Reps réalisées"></div>`;
  } else if(s.score_type==='rounds'){
    // Rounds + Reps : 2 champs séparés
    scoreInputHtml=`<div class="rounds-inputs">
        <div class="rounds-field"><div class="rounds-lbl">Rounds</div><input class="score-input" id="rounds-${s.id}" type="number" inputmode="numeric" placeholder="12"></div>
        <div class="rounds-plus">+</div>
        <div class="rounds-field"><div class="rounds-lbl">Reps</div><input class="score-input" id="reps-${s.id}" type="number" inputmode="numeric" placeholder="5"></div>
      </div>`;
  } else {
    scoreInputHtml=`<div class="score-input-row"><input class="score-input" id="score-input-${s.id}" data-stype="${s.score_type||''}" type="text" placeholder="${getScorePlaceholder(s.score_type)}"></div>`;
  }

  // Couleur de la séance
  const cardColor=sessColor(s.color);

  // Nb de scores déjà enregistrés pour cette séance (head:true → on récupère juste le count)
  let scoreCount=0;
  let myScore=null,myScoreElsewhere=false;
  try{
    const _ids=await _lbSessionIds(s.id);
    const {data:_rows}=await sb.from('wod_scores').select('athlete_id,session_id,score_text,score_value,level,sets_data,done_at,rpe').in('session_id',_ids);
    const _u=_dedupeByAthlete(_rows||[],s.id);
    scoreCount=_u.length;
    if(currentUser?.id){const m=_u.find(r=>r.athlete_id===currentUser.id);if(m){myScore=m;myScoreElsewhere=m.session_id!==s.id;}}
  }catch(e){}
  const scoreCountBadge=scoreCount>0
    ? `<span class="lb-cnt" data-n="${scoreCount}" data-c="${cardColor}" style="display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 7px;margin-left:8px;border-radius:11px;background:${cardColor};color:${isLightColor(cardColor)?'#000':'#fff'};font-size:12px;font-weight:700;line-height:1">${scoreCount}</span>`
    : `<span class="lb-cnt" data-n="0" data-c="${cardColor}" style="margin-left:8px;font-size:12px;color:var(--muted);font-weight:500">· 0 score</span>`;

  // Score déjà rentré : on pré-remplit la saisie avec les valeurs existantes (modifier sans tout retaper)
  if(myScore&&!myScoreElsewhere)schedulePrefillMyScore(s.id,myScore);
  return `<div class="session-card fade-up" id="sc-${s.id}" style="border-color:${cardColor}33">
    <div class="session-header" style="border-bottom-color:${cardColor}22">
      <span class="badge badge-${s.type}" style="background:${cardColor}18;color:${cardColor}">${TYPE_LABELS[s.type]||s.type}</span>
      <span style="display:flex;align-items:center;gap:10px">${typeof blockTimerPill==='function'?blockTimerPill(s):''}<span style="font-size:12px;color:var(--muted)">${formatDate(s.date)}</span></span>
    </div>
    <div class="session-body">
      <div class="session-title">${s.title}</div>
      <div class="session-content">${contentHtml}</div>
      ${scalingHtml}
      ${intHtml}${targetHtml}${tipsHtml}${videoHtml}
      <details class="ms-fold${myScore?' ms-done':''}" id="ms-${s.id}" ${myScore?'':'open'}>
        <summary class="ms-sum">${myScoreSummary(myScore,s.type==='wod')}</summary>
        <div class="ms-body">
${myScoreElsewhere?`        <div class="ms-elsewhere" style="font-size:12px;color:var(--muted);line-height:1.5;padding:4px 0 2px">Score déjà rentré sur la même séance ${currentProg&&currentProg.id==='__perso__'?'de ta programmation':'de ton espace perso'}. Il compte ici aussi, au classement compris.<br>Pour le modifier, passe par cette séance.</div>`:`
${s.type==='wod'?`        <div class="level-selector">
          <button class="level-btn rx active" onclick="selectLevel('${s.id}','rx',this)">RX</button>
          <button class="level-btn inter" onclick="selectLevel('${s.id}','intermediate',this)">INTER</button>
          <button class="level-btn scaled" onclick="selectLevel('${s.id}','scaled',this)">SCALED</button>
          <button class="level-btn found" onclick="selectLevel('${s.id}','foundation',this)">FOND.</button>
        </div>`:''}
        ${scoreInputHtml}
        ${(s.type==='wod'||/^(engine|run)$/i.test(s.type||''))&&!ivl&&!isStrength?`<div class="score-rpe-row"><label for="rpe-opt-${s.id}">RPE <small>(optionnel)</small></label><select id="rpe-opt-${s.id}"><option value="">—</option>${Array.from({length:19},(_,k)=>1+k/2).map(n=>`<option value="${n}">${String(n).replace('.',',')}</option>`).join('')}</select></div>`:''}
        <div class="score-done-at-row" style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--muted)">
          <label for="done-at-${s.id}" style="white-space:nowrap">Fait le</label>
          <input type="date" id="done-at-${s.id}" value="${s.date||''}" max="${new Date().toISOString().slice(0,10)}" style="flex:1;background:var(--card2);border:1px solid var(--border);color:var(--text);padding:6px 8px;border-radius:6px;font-size:12px">
        </div>
        <button class="btn-score" style="width:100%;margin-top:6px;background:${cardColor};color:${isLightColor(cardColor)?'#000':'#fff'}" onclick="submitScore('${s.id}','${s.score_type||'reps'}',${!!isStrength},${s.sets||0},${!!isMulti},${isText?'true':'false'},${s.score_count||0})">✓ Valider</button>`}
        </div>
      </details>
      <div id="ivr-${s.id}">${myScore&&typeof ivRecapHtml==='function'?ivRecapHtml(myScore.sets_data,{sid:s.id}):''}</div>
      <button class="btn-open-scores" onclick="openScoresModal('${s.id}','${s.score_type||'reps'}',${s.sets||0})">
        🏆 Voir le classement${scoreCountBadge}
      </button>
    </div>
  </div>`;
}

// Encart « Mon score » : déroulé tant que rien n'est saisi, rabattu en vert une fois le score rentré
function myScoreSummary(sc,isWod){
  if(!sc)return '<span class="score-title">📊 Mon score</span><span class="ms-chev">▾</span>';
  const v=escapeHtml(String(sc.score_text||sc.score_value||''));
  const lvl=isWod&&sc.level?' · '+(LEVEL_LABELS[sc.level]||sc.level):'';
  const rpe=sc.rpe!=null?' · RPE '+String(sc.rpe).replace('.',','):'';
  return '<span class="ms-ok">✓ Score rentré</span><span class="ms-val">'+v+lvl+rpe+'</span><span class="ms-chev">▾</span>';
}
function markMyScoreDone(sessionId,payload){
  const d=document.getElementById('ms-'+sessionId);if(!d)return;
  const isWod=!!d.querySelector('.level-selector');
  // premier score de l'athlète sur ce bloc : le compteur du classement prend +1 tout de suite
  if(!d.classList.contains('ms-done')){
    const cnt=document.querySelector('#sc-'+sessionId+' .btn-open-scores .lb-cnt');
    if(cnt){
      const n=(parseInt(cnt.dataset.n,10)||0)+1,c=cnt.dataset.c||'var(--accent)';
      cnt.dataset.n=n;cnt.textContent=n;
      cnt.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 7px;margin-left:8px;border-radius:11px;background:'+c+';color:'+(typeof isLightColor==='function'&&isLightColor(c)?'#000':'#fff')+';font-size:12px;font-weight:700;line-height:1';
    }
  }
  d.querySelector('.ms-sum').innerHTML=myScoreSummary({score_text:payload.score_text,score_value:payload.score_value,level:payload.level,rpe:payload.rpe},isWod);
  d.classList.add('ms-done');d.open=false;
  if(typeof window.chgPaintBand==='function')window.chgPaintBand(sessionId);
  const rb=document.getElementById('ivr-'+sessionId);if(rb&&typeof ivRecapHtml==='function')rb.innerHTML=ivRecapHtml(payload.sets_data,{sid:sessionId});
}

/* Pré-remplissage de « Mon score » avec le score déjà enregistré.
   Appelé après l'insertion de la carte dans la page (la carte est construite en texte HTML). */
function schedulePrefillMyScore(sessionId,sc){
  let tries=0;
  const run=()=>{
    if(document.getElementById('sc-'+sessionId)){try{prefillMyScore(sessionId,sc);}catch(e){console.warn('prefill score',e);}return;}
    if(++tries<20)setTimeout(run,50);
  };
  setTimeout(run,0);
}
function prefillMyScore(sessionId,sc){
  const card=document.getElementById('sc-'+sessionId);if(!card||!sc)return;
  const box=card.querySelector('.ms-body');if(!box||box.dataset.prefilled)return;
  box.dataset.prefilled='1';
  let sd=sc.sets_data;
  if(typeof sd==='string'){try{sd=JSON.parse(sd);}catch(e){sd=null;}}
  if(!Array.isArray(sd))sd=null;
  const txt=String(sc.score_text||'');
  const set=(el,v)=>{if(el&&v!=null&&v!=='')el.value=String(v);};
  const num=v=>v==null?'':String(v).replace(/\.0+$/,'');
  // Niveau (WOD)
  if(sc.level){
    const cls={rx:'rx',intermediate:'inter',scaled:'scaled',foundation:'found'}[sc.level];
    const btn=cls&&card.querySelector('.level-btn.'+cls);
    if(btn){card.querySelectorAll('.level-btn').forEach(b=>b.classList.remove('active'));btn.classList.add('active');}
  }
  // RPE optionnel (WOD)
  if(sc.rpe!=null){const rs=document.getElementById('rpe-opt-'+sessionId),v=String(sc.rpe);if(rs&&[...rs.options].some(o=>o.value===v))rs.value=v;}
  // Date « fait le »
  if(sc.done_at)set(document.getElementById('done-at-'+sessionId),String(sc.done_at).slice(0,10));

  const ivBox=card.querySelector('[data-intervals]');
  const apBox=card.querySelector('[data-autoparts]');
  const stBox=card.querySelector('[data-strsets]');
  const flBox=card.querySelector('[data-forload]');
  if(flBox){
    if(sd)sd.forEach(r=>{const i=(+r.set||0)-1;if(i>=0)set(document.getElementById(`score-${i}-${sessionId}`),r.value==null?'':num(r.value));});
    forLoadTotal(sessionId);
    return;
  }
  if(stBox){
    if(sd)sd.forEach(r=>{
      const el=stBox.querySelector(`input[data-spart="${(+r.part||1)-1}"][data-sset="${(+r.set||1)-1}"]`);if(!el)return;
      const i=el.id.split('-')[1];
      set(el,r.value==null?'':num(r.value));
      if(r.reps)set(document.getElementById(`sreps-${i}-${sessionId}`),r.reps);
      const rs=document.getElementById(`rpe-${i}-${sessionId}`);
      if(rs&&r.rpe!=null){const v=String(r.rpe);if([...rs.options].some(o=>o.value===v))rs.value=v;}
    });
    return;
  }
  if(ivBox){
    if(sd)sd.forEach(r=>{
      const i=(+r.set||0)-1;if(i<0)return;
      set(document.getElementById(`score-${i}-${sessionId}`),r.value==null?'':(r.unit==='/km'||r.unit==='time')?Math.floor(r.value/60)+':'+String(Math.round(r.value%60)).padStart(2,'0'):num(r.value));
      const rs=document.getElementById(`rpe-${i}-${sessionId}`);
      if(rs&&r.rpe!=null){const v=String(r.rpe);if([...rs.options].some(o=>o.value===v))rs.value=v;}
    });
    return;
  }
  if(apBox){
    if(sd)sd.forEach(r=>set(apBox.querySelector(`input[data-part="${(+r.part||1)-1}"][data-set="${(+r.set||1)-1}"]`),num(r.value)));
    return;
  }
  const ta=card.querySelector(`textarea#score-input-${sessionId}`);
  if(ta){ta.value=txt;return;}
  if(card.querySelector(`#set-${sessionId}-0`)){
    if(sd)sd.forEach(r=>{if(r.value)set(document.getElementById(`set-${sessionId}-${(+r.set||1)-1}`),num(r.value));});
    return;
  }
  const multi=card.querySelectorAll('.ms-body .multi-score-input[id^="score-"]');
  if(multi.length){
    const parts=txt.split(' | ');
    multi.forEach((el,i)=>{
      let v=parts[i];if(v==null)return;
      const lbl=(el.closest('.multi-score-row')?.querySelector('.multi-score-lbl')?.textContent||'').trim();
      if(lbl&&v.startsWith(lbl+' '))v=v.slice(lbl.length+1);
      set(el,v.replace(/\s*kg$/i,'').trim());
    });
    return;
  }
  const tm=document.getElementById('time-min-'+sessionId);
  if(tm){
    const dnf=txt.match(/^DNF\s*·\s*(\d+)/);
    if(dnf){const cb=document.getElementById('dnf-'+sessionId);if(cb){cb.checked=true;if(typeof onDnfToggle==='function')onDnfToggle(sessionId);}
      set(document.getElementById('dnf-reps-'+sessionId),dnf[1]);return;}
    const m=txt.match(/^(\d+):(\d{2})$/);
    if(m){set(tm,+m[1]);set(document.getElementById('time-sec-'+sessionId),+m[2]);}
    return;
  }
  const rd=document.getElementById('rounds-'+sessionId);
  if(rd){const m=txt.match(/^(\d+)\s*\+\s*(\d+)$/);if(m){set(rd,m[1]);set(document.getElementById('reps-'+sessionId),m[2]);}return;}
  set(document.getElementById('score-input-'+sessionId),txt);
}

function buildSeparatorCard(s){
  // séparateurs toujours en teal
  const c='#2dd4bf';
  const line=c?` style="background:${c}"`:'';
  const txt=c?` style="color:${c}"`:'';
  return`<div class="separator-block">
    <div class="separator-line"${line}></div>
    <div class="separator-title"${txt}>${s.title||'—'}</div>
    <div class="separator-line"${line}></div>
  </div>`;
}

// CALCUL AUTOMATIQUE DES CHARGES & ALLURES
function _kmhToPaceStr(kmh){
  if(!kmh||kmh<=0)return '';
  const secPerKm=Math.round(3600/kmh);
  const m=Math.floor(secPerKm/60);
  const s=secPerKm%60;
  return `${m}:${String(s).padStart(2,'0')}/km`;
}
function _extractRunDistanceKm(fmt){
  // Déduit une distance (en km) à partir du libellé de format PR (ex: "5K", "10km", "Semi", "Marathon")
  if(!fmt)return null;
  const f=fmt.toLowerCase();
  if(f.includes('marathon')&&!f.includes('semi'))return 42.195;
  if(f.includes('semi'))return 21.0975;
  const m=f.match(/(\d+(?:[.,]\d+)?)\s*k(m)?\b/);
  if(m)return parseFloat(m[1].replace(',','.'));
  return null;
}
function _formatChargeForMovement(mvt,bestPR,pct){
  // Détermine le mode (number/time/rounds/run) et calcule la valeur cible à pct%
  const fmt=bestPR?.format||null;
  const mode=getPRModeFor(mvt,fmt);
  if(mode==='run'){
    // bestPR.value stocké en km/h
    // séances en allure uniquement
    const pace=_kmhToPaceStr((parseFloat(pct)/100)*bestPR.value);
    return `<span style="color:#2dd4bf">${pace}</span>`;
  }
  if(mode==='watt'){
    const target=Math.round((parseFloat(pct)/100)*bestPR.value);
    return `${target} W`;
  }
  if(mode==='time'){
    // bestPR.value en secondes — % du temps n'a pas de sens classique → on l'applique quand même
    const target=Math.round((parseFloat(pct)/100)*bestPR.value);
    const timeStr=formatPRValue(target,'time');
    // Si le format correspond à une distance de course connue (5K, 10K, Semi, Marathon…),
    // on affiche aussi la vitesse (km/h) et l'allure (min/km) équivalentes
    const distKm=_extractRunDistanceKm(fmt);
    if(distKm&&target>0){
      const speedKmh=Math.round((distKm/(target/3600))*10)/10;
      const pace=_kmhToPaceStr(speedKmh);
      return `${timeStr} <span style="opacity:.7">(${speedKmh} km/h · ${pace})</span>`;
    }
    return timeStr;
  }
  if(mode==='rounds'){
    const r=Math.floor(bestPR.value/1000);
    const reps=bestPR.value%1000;
    const total=r*1000+reps;
    const targetTotal=Math.round((parseFloat(pct)/100)*total);
    return formatPRValue(targetTotal,'rounds');
  }
  // mode number — utilise l'unité du mouvement
  const unit=mvt.unit||'kg';
  const charge=Math.round((parseFloat(pct)/100)*bestPR.value*2)/2;
  return `${charge}${unit}`;
}
function openPRFromSession(mvtName,fmt){
  // Navigue vers la page PR et ouvre directement le modal sur le bon format
  const mvt=findMovementByName(mvtName);
  if(!mvt)return;
  goPage('pr');
  // Petit délai pour laisser la page s'afficher avant d'ouvrir le modal
  setTimeout(()=>openPRModal(mvt.id,fmt),200);
}

function _stripHtmlForRegex(html){
  // Extrait le texte brut d'un fragment HTML produit par contenteditable :
  // - supprime les balises mais conserve les sauts de ligne (<br>, </p>, </div>)
  // - décode les entités HTML courantes (&nbsp; &amp; &lt; &gt;)
  // - normalise les espaces multiples en un seul
  const tmp=html
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/p>/gi,'\n')
    .replace(/<\/div>/gi,'\n')
    .replace(/<[^>]+>/g,'')
    .replace(/&nbsp;/g,' ')
    .replace(/&amp;/g,'&')
    .replace(/&lt;/g,'<')
    .replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"')
    .replace(/&#39;/g,"'")
    .replace(/[ \t]+/g,' ');
  return tmp;
}

function renderContentWithCharges(content,opts){
  // 3 syntaxes acceptées :
  //   80%|3RM|BACK SQUAT|   ← nouvelle avec format (préférée)
  //   80%|BACKSQUAT|        ← ancienne sans format (rétro-compat)
  //   @80%[BackSquat]       ← très ancienne (rétro-compat)
  //
  // Le contenu vient d'un contenteditable Quill-like (<p>…</p> ou <div>…</div>).
  // Stratégie :
  //   1. Normaliser la structure bloc en \n
  //   2. Nettoyer les balises parasites sur les lignes contenant %|
  //   3. Appliquer les regex de charges
  //   4. Convertir \n → <br>
  const BLOCK_SEP='\n';
  let out=content||'';

  // 1. Normaliser : <br> et fermetures de blocs → \n ; supprimer <p> <div> ouvrants
  out=out
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/(p|div|li)>/gi,'\n')
    .replace(/<(p|div|li)[^>]*>/gi,'')
    // Limiter à max 2 \n consécutifs (préserver les sauts de paragraphe)
    .replace(/\n{3,}/g,'\n\n')
    .trim();

  // 2. Traiter ligne par ligne — nettoyer le HTML parasite uniquement sur les lignes %|
  out=out.split('\n').map(line=>{
    if(!/%\|/.test(line)&&!/@\s*\d/.test(line)) return line;
    return line
      .replace(/<[^>]+>/g,'')
      .replace(/&nbsp;/g,' ')
      .replace(/&amp;/g,'&')
      .replace(/&lt;/g,'<')
      .replace(/&gt;/g,'>')
      .replace(/&quot;/g,'"')
      .replace(/&#39;/g,"'")
      .replace(/[ \t]+/g,' ')
      .trim();
  }).join('\n');

  // 3. Regex de charges
  // Syntaxe 1a : NN%|FORMAT|NOM|
  out=out.replace(/(\d+(?:\.\d+)?)%\|([^|\n]+)\|([^|\n]+)\|/g,(match,pct,fmt,mvtName)=>{
    // Ordre inversé « %|SKI|PUISSANCE CRITIQUE| » : on lit la PC / VC de la modalité (dernier test),
    // pas l'ancien PR saisi à la main sous « Puissance Critique » / format « Ski »
    const _lbl0=fmt.trim().toUpperCase();const _sw=_critSwap(fmt,mvtName);
    if(_sw){
      const pr2=findPRByName(_sw.mv,_sw.fmt),mvt2=findMovementByName(_sw.mv);
      if(pr2&&mvt2){fmt=_sw.fmt;mvtName=_sw.mv;}
    }
    const pr=findPRByName(mvtName.trim(),fmt.trim());
    const mvt=findMovementByName(mvtName.trim());
    if(pr&&mvt){
      const charge=_formatChargeForMovement(mvt,pr,pct);
      const fmtLabel=_sw?_lbl0:fmt.trim().toUpperCase();
      return `<span style="color:var(--muted)">${pct}% <span style="font-size:10px">${fmtLabel}</span></span> <span style="background:color-mix(in srgb,var(--accent) 15%,transparent);color:var(--accent);padding:1px 7px;border-radius:5px;font-weight:700;font-size:13px">${charge}</span>`;
    }
    if(mvt){
      const fmtLabel=fmt.trim().toUpperCase();
      return `<span style="color:var(--muted)">${pct}% <span style="font-size:10px">${escapeHtml(fmtLabel)}</span></span> <span data-pr-mv="${escapeHtml(mvtName.trim())}" data-pr-fmt="${escapeHtml(fmt.trim())}" style="background:rgba(255,255,255,.06);color:var(--muted);padding:1px 7px;border-radius:5px;font-size:11px;cursor:pointer;text-decoration:underline dotted">+ Entrer ${fmtLabel}</span>`;
    }
    return match;
  });
  // Syntaxe 1b : NN%|NOM|
  out=out.replace(/(\d+(?:\.\d+)?)%\|([^|\n]+)\|/g,(match,pct,mvtName)=>{
    const pr=findPRByName(mvtName.trim());
    const mvt=findMovementByName(mvtName.trim());
    if(pr&&mvt){
      const charge=_formatChargeForMovement(mvt,pr,pct);
      return `<span style="color:var(--muted)">${pct}%</span> <span style="background:color-mix(in srgb,var(--accent) 15%,transparent);color:var(--accent);padding:1px 7px;border-radius:5px;font-weight:700;font-size:13px">${charge}</span>`;
    }
    return `${pct}%|${mvtName}|`;
  });
  // Syntaxe 2 (rétro-compat)
  out=out.replace(/(@\s*(\d+(?:\.\d+)?)%\s*\[([^\]]+)\])/gi,(match,full,pct,mvtName)=>{
    const pr=findPRByName(mvtName.trim());
    const mvt=findMovementByName(mvtName.trim());
    if(pr&&mvt){
      const charge=_formatChargeForMovement(mvt,pr,pct);
      return `<span style="color:var(--muted)">@ ${pct}%</span> <span style="background:color-mix(in srgb,var(--accent) 15%,transparent);color:var(--accent);padding:1px 7px;border-radius:5px;font-weight:700;font-size:13px">${charge}</span>`;
    }
    return `@ ${pct}%`;
  });

  // 3bis. Ligne de 10 « _ » ou plus → séparateur de bloc pleine largeur
  const SEP='\u0001';
  if(!(opts&&opts.keepSep)){
    out=out.split('\n').map(l=>{const t=l.replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ');
      return /^\s*_{10,}\s*$/.test(t)?SEP:/^\s*_{5,9}\s*$/.test(t)?'\u0002':/^\s*(?:\.\s*){5,}$/.test(t)?'\u0003':l;}).join('\n');
  }
  // 4. \n → <br> (double saut = séparateur de bloc)
  out=out.replace(/\n\n/g,'<br><br>').replace(/\n/g,'<br>');
  // 4bis. « allure EF / tempo / seuil… » → plage personnelle de l'athlète (zones-seance.js)
  try{if(window.udtAllure)out=window.udtAllure.apply(out);}catch(e){}
  if(out.includes(SEP))out=out.replace(/(?:<br>)*\u0001(?:<br>)*/g,'<div class="blk-sep"></div>');
  if(out.includes('\u0002'))out=out.replace(/(?:<br>)*\u0002(?:<br>)*/g,'<div class="blk-sep sm"></div>');
  // ligne de 5 points ou plus → séparateur en pointillés (ex. séance / adaptations)
  if(out.includes('\u0003'))out=out.replace(/(?:<br>)*\u0003(?:<br>)*/g,'<div class="blk-sep dot"></div>');
  // Le contenu peut venir d'un athlète (séance perso) : on ne garde que la mise en forme.
  return safeHtml(out);
}

const _CRIT_MOD={ski:'Ski Erg',skierg:'Ski Erg',row:'Row',rameur:'Row',bike:'Bike Erg',bikeerg:'Bike Erg',assault:'Assault Bike',assaultbike:'Assault Bike',echo:'Echo Bike',echobike:'Echo Bike',run:'Run',course:'Run'};
function _critSwap(fmt,mvtName){
  const m=String(mvtName||'').toLowerCase().replace(/\s+/g,''),f=String(fmt||'').toLowerCase().replace(/\s+/g,'');
  if(m!=='puissancecritique'&&m!=='vitessecritique')return null;
  const mv=_CRIT_MOD[f];if(!mv)return null;
  return {mv,fmt:m==='vitessecritique'?'Vitesse Critique':'Puissance Critique'};
}
function findMovementByName(name){
  if(!movements||movements.length===0)return null;
  const norm=name.toLowerCase().replace(/\s+/g,'');
  // 1) Match exact normalisé (Squat Clean === SQUAT CLEAN === squatclean)
  const exact=movements.find(m=>m.name.toLowerCase().replace(/\s+/g,'')===norm);
  if(exact)return exact;
  // 2) Match par "mots" : tous les mots de la recherche doivent apparaître
  //    comme mots dans le mouvement (évite que "Squat Clean" tombe sur "Clean").
  const queryWords=name.toLowerCase().trim().split(/\s+/).filter(Boolean);
  let best=null,bestScore=-1;
  for(const m of movements){
    const mn=m.name.toLowerCase().replace(/\s+/g,'');
    const mWords=m.name.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let score=-1;
    // a) Tous les mots de la query sont dans le mouvement
    if(queryWords.every(w=>mWords.includes(w))){
      // Bonus pour les noms les plus spécifiques (le plus de mots match)
      // et pénalité légère pour les mots en trop côté mouvement
      score=1000+queryWords.length*10-(mWords.length-queryWords.length);
    } else if(mn===norm){
      score=900;
    } else if(mn.includes(norm)||norm.includes(mn)){
      // Fallback flou : on garde le candidat dont le nom est le plus long
      // (= le plus spécifique). "Squat Clean" (11) gagne sur "Clean" (5).
      score=mn.length;
    }
    if(score>bestScore){bestScore=score;best=m;}
  }
  return best;
}

function findPRByName(name,format){
  const mv=findMovementByName(name);
  if(!mv)return null;
  const prs=myPRs[mv.id]||[];
  if(!prs.length)return null;
  if(format){
    // Cherche le meilleur PR du format demandé (ex: 3RM, 5RM…)
    const normFmt=format.trim().toLowerCase().replace(/\s+/g,'');
    const fmtPRs=prs.filter(p=>(p.format||'').toLowerCase().replace(/\s+/g,'')===normFmt);
    if(fmtPRs.length){
      // Puissance / Vitesse critique : la référence est le DERNIER test (priorité aux PC/VC issues des tests)
      if(normFmt==='vitessecritique'||normFmt==='puissancecritique'){
        // Une « charge de travail » fixée par le coach, datée du dernier test ou après, reste la référence
        const last=l=>l.length?l.reduce((a,b)=>String(b.recorded_at||'')>String(a.recorded_at||'')?b:a):null;
        const auto=fmtPRs.filter(p=>/^auto:cp/.test(p.note||''));
        const est=last(fmtPRs.filter(p=>p.is_coach_estimate)), ref=last(auto.length?auto:fmtPRs);
        return (est&&String(est.recorded_at||'')>=String(ref.recorded_at||''))?est:ref;
      }
      // meilleur PR du format (max value)
      return fmtPRs.reduce((a,b)=>b.value>a.value?b:a);
    }
    return null; // format demandé mais aucun PR pour ce format → ne pas afficher
  }
  // Pas de format précisé : pour les mouvements de course, ne pas prendre le PR
  // le plus récent au hasard (ex: un "Test 3min") — privilégier la Vitesse Critique,
  // qui est la référence pour les calculs de % d'allure.
  const unit=(mv.unit||'').toLowerCase();
  const mvName=(mv.name||'').toLowerCase();
  const isRunMovement=unit.includes('km/h')||unit.includes('min/km')||unit.includes('pace')||unit.includes('allure')||unit.includes('vitesse')||mvName==='run'||mvName.includes('course')||mvName.includes('cours')||mvName.includes('jog')||mvName.includes('vma');
  if(isRunMovement){
    const vcPRs=prs.filter(p=>(p.format||'').toLowerCase().replace(/\s+/g,'').includes('vitessecritique'));
    if(vcPRs.length)return vcPRs.reduce((a,b)=>b.value>a.value?b:a);
  }
  return prs[0]||null;
}

function selectLevel(sessionId,level,btn){
  const card=document.getElementById(`sc-${sessionId}`);
  card.querySelectorAll('.level-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  btn.dataset.level=level;
}
function getSelectedLevel(sessionId){
  const card=document.getElementById(`sc-${sessionId}`);
  const active=card?.querySelector('.level-btn.active');
  if(!active)return'rx';
  if(active.classList.contains('rx'))return'rx';
  if(active.classList.contains('inter'))return'intermediate';
  if(active.classList.contains('scaled'))return'scaled';
  return'foundation';
}

async function loadScores(sessionId,scoreType,sets){
  const {data:_raw}=await sb.from('wod_scores').select('*,profiles:member_cards(full_name)').in('session_id',await _lbSessionIds(sessionId));
  const data=_raw?_dedupeByAthlete(_raw,sessionId):_raw;
  const el=document.getElementById(`scores-${sessionId}`);
  if(!el)return;
  if(!data||data.length===0){el.innerHTML='<div style="font-size:12px;color:var(--muted);text-align:center;padding:8px">Sois le premier à scorer !</div>';return;}

  // Sort: RX first, then intermediate, scaled, foundation, then by score
  const levelOrder={rx:0,intermediate:1,scaled:2,foundation:3};
  const sorted=[...data].sort((a,b)=>{
    if(levelOrder[a.level]!==levelOrder[b.level])return levelOrder[a.level]-levelOrder[b.level];
    return(b.score_value||0)-(a.score_value||0);
  });

  const rankIcons=['gold','silver','bronze'];
  el.innerHTML=sorted.map((sc,i)=>{
    const isMe=sc.athlete_id===currentUser?.id;
    const setsDetail=sc.sets_data?JSON.parse(typeof sc.sets_data==='string'?sc.sets_data:JSON.stringify(sc.sets_data)):null;
    const ivHtml=setsDetail&&typeof ivRecapHtml==='function'?ivRecapHtml(setsDetail,{noTitle:true,sid:sc.session_id||sessionId}):'';
    const setsHtml=!setsDetail?'':ivHtml?ivHtml:setsDetail.some(x=>x&&x.part)?'':`<div class="score-sets-detail">${setsDetail.map(s=>`S${s.set}: ${s.value}kg`).join(' · ')}</div>`;
    return `<div class="score-row" style="${isMe?'border:1px solid color-mix(in srgb,var(--accent) 20%,transparent)':''}" id="sr-${sc.id}">
      <div class="score-rank ${rankIcons[i]||''}">${i+1}</div>
      <div style="flex:1">
        <div style="display:flex;align-items:center;gap:6px">
          <span class="score-name">${escapeHtml(sc.profiles?.full_name||'Athlète')}${isMe?' 👈':''}</span>
          <span class="level-badge lbadge-${sc.level}">${LEVEL_LABELS[sc.level]||sc.level}</span>
        </div>
        ${setsHtml}
      </div>
      <div style="text-align:right">
        <div class="score-val">${escapeHtml(sc.score_text||sc.score_value||'—')}</div>
        ${sc.rpe!=null?`<div class="score-rpe">RPE ${String(sc.rpe).replace('.',',')}</div>`:''}
      </div>
    </div>
    <div class="score-actions">
      <button class="react-btn" id="react-${sc.id}" onclick="toggleReaction('${sc.id}')"><span class="heart">🤍</span> <span id="react-count-${sc.id}">0</span></button>
      <button class="react-btn comment-btn" onclick="toggleComments('${sc.id}')">💬 Commenter</button>
    </div>
    <div class="likers-line" id="likers-${sc.id}" style="display:none;font-size:11px;color:var(--muted);padding:2px 4px 4px"></div>
    <div class="comments-area" id="comments-${sc.id}">
      <div id="comments-list-${sc.id}"></div>
      <div class="comment-input-row">
        <input class="comment-input" id="comment-input-${sc.id}" placeholder="Écris un commentaire...">
        <button class="btn-comment-send" onclick="sendComment('${sc.id}')">↑</button>
      </div>
    </div>`;
  }).join('');

  // Load reactions & comments
  for(const sc of sorted){
    loadReactions(sc.id);
    loadComments(sc.id);
  }
}

/* Temps libres → secondes. Accepte 2:00, 2.00, 2,00, 2'00, 2'00'', 2m00, 2min, 2 (= 2:00), 1:02:30. */
function parseTimeLoose(v){
  let t=String(v||'').trim().toLowerCase().replace(/\s+/g,'').replace(/''|"|″|s$/g,'').replace(/min|mn|m|'|’|′|\.|,|h/g,':').replace(/:+$/,'');
  if(!t)return null;
  if(/^\d+$/.test(t))return parseInt(t,10)*60;
  if(!/^\d+(:\d{2}){1,2}$/.test(t))return null;
  const p=t.split(':').map(Number);
  if(p.length===2){if(p[1]>59)return null;return p[0]*60+p[1];}
  if(p[1]>59||p[2]>59)return null;return p[0]*3600+p[1]*60+p[2];
}
function fmtTimeSec(x){const h=Math.floor(x/3600),m=Math.floor(x%3600/60),s=x%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s).padStart(2,'0');}
function normTimeInput(el){const v=parseTimeLoose(el.value);if(el.value.trim()&&v!=null)el.value=fmtTimeSec(v);}
/* Strict : m:ss ou h:mm:ss uniquement */
function parseTimeStrict(v){const t=String(v||'').trim();if(!/^\d{1,2}(:\d{2}){1,2}$/.test(t))return null;return parseTimeLoose(t);}
function checkTimeInput(el){const v=el.value.trim().replace(/\s*\/?\s*km$/i,'');el.classList.toggle('bad-time',!!v&&parseTimeStrict(v)==null);}
(function(){if(document.getElementById('time-strict-css'))return;const st=document.createElement('style');st.id='time-strict-css';
  st.textContent='.multi-score-input.bad-time{border-color:var(--red)!important;box-shadow:0 0 0 2px rgba(255,68,68,.25)}';document.head.appendChild(st);})();

/* Bloc ENGINE / RUN en intervalles : nombre d'intervalles (ex. 3x 8:00, 2 SETS 12:00, 4x 800m)
   et unité du score (W si la séance est en watts). Une ligne par intervalle avec la valeur + le RPE. */
/* Ne garde que le corps de séance : on retire WARM UP / échauffement / activation / récup / cool down.
   Si une partie « SEANCE… » (ou MAIN, CORPS DE SÉANCE, PARTIE PRINCIPALE) existe, on ne garde qu'elle. */
function udtMainPart(txt){
  const lines=String(txt||'').split('\n');
  const head=l=>{const x=l.replace(/^[\s\-–—_=*•|]+|[\s:\-–—_=*•|]+$/g,'').trim();if(!x||x.length>40)return null;
    if(/^(WARM?P?[\s-]*UP|[ÉE]CHAUFFEMENT|ECHAUF|ACTIVATION|STRIDES|ACC[ÉE]L[ÉE]RATIONS?|GAMMES|[ÉE]DUCATIFS|PR[ÉE]PA(RATION)?|MOBILIT[ÉE]|R[ÉE]CUP([ÉE]RATION)?|COOL[\s-]*DOWN|RETOUR AU CALME|CALME)\b/i.test(x))return 'skip';
    if(/^(S[ÉE]ANCE|MAIN|CORPS DE S[ÉE]ANCE|PARTIE PRINCIPALE|BLOC|INTERVALLES|HAUTE INTENSIT)/i.test(x))return 'main';
    return null;};
  const secs=[];let cur={kind:'none',lines:[]};secs.push(cur);
  for(const l of lines){
    const h=head(l);
    if(h){cur={kind:h,lines:[]};secs.push(cur);continue;}
    if(/^\s*([-_=─]{3,})\s*$/.test(l)){if(cur.kind!=='none'){cur={kind:'none',lines:[]};secs.push(cur);}continue;}
    cur.lines.push(l);
  }
  const pick=k=>secs.filter(s=>s.kind===k).map(s=>s.lines.join('\n')).join('\n').trim();
  const main=pick('main');if(main)return main;
  const rest=pick('none');return rest||String(txt||'');
}
function intervalScoring(s){
  if(!s||!/^(engine|run)$/i.test(s.type||'')||s.ef||s.vbt)return null;
  // Temps par série + RPE (ex. MAX SETS OF / CAP) : nombre de lignes = score_count, libellés = score_labels
  if(s.score_type==='time'&&+s.score_count>=2&&!s.multi_score){
    let labs=[];try{labs=(s.score_labels?JSON.parse(s.score_labels):[]).map(l=>typeof scoreLblParse==='function'?scoreLblParse(l).label:String(l));}catch(e){}
    return {n:Math.min(30,+s.score_count),unit:'time',stype:'time',word:'SÉRIE',labels:labs};
  }
  const st=s.score_type||'';
  const txt=String(s.content||'').replace(/<br\s*\/?>/gi,'\n').replace(/<\/(div|p|li)>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ');
  const usesW=st==='watt'||/\d\s*W\b/.test(txt)||/PUISSANCE CRITIQUE/i.test(txt);
  const isRun=String(s.type).toLowerCase()==='run';
  let unit,stype,word='INT';
  // Tous les blocs ENGINE / RUN : une valeur par effort + RPE (même si le bloc est scoré en texte)
  if(st==='distance'){unit='m';stype='distance';}
  else if(st==='calories'){unit='cal';stype='calories';}
  else if(isRun&&st==='speed'){unit='km/h';stype='speed';}
  else if(isRun&&!(st==='watt'||usesW&&/\b(SKI|ROW|BIKE|ERG)/i.test(txt))){unit='/km';stype='pace';}
  else {unit='W';stype='watt';}
  // Toutes les séries du bloc sont additionnées (ex. 5 x 1'15'' puis 12 x 35'' → 17 efforts)
  const tq=udtMainPart(txt).replace(/[’‘′`]/g,"'").replace(/[″"]/g,"''");
  const groups=[],covered=[];let m;
  const inCov=i=>covered.some(c=>i>=c[0]&&i<c[1]);
  const add=(m,n,lab)=>{covered.push([m.index,m.index+m[0].length]);groups.push({at:m.index,n,label:lab||m[0].replace(/\s+/g,' ').trim()});};
  const TOK=String.raw`(?:\d{1,2}:\d{2}|\d+\s*m\b|\d+\s*'{1,2}(?:\s*\d+\s*'')?|\d+\s*MIN\b)`;
  // « 2 SERIES - 2:00 REPOS » puis « 10x 30''/30'' » → 20 efforts (« 10 à 12x » → 12)
  const reS=new RegExp(String.raw`(\d+)\s*(?:SETS?|S[EÉ]RIES?)\b[^\n]*?(?:REST|REPOS|R[ÉE]CUP)[^\n]*\n\s*(?:\d+\s*(?:à|a|-)\s*)?(\d+)\s*x\s*`+TOK,'gi');
  // Une ligne de saisie par intervalle, regroupées par série (Série 1 : INT 1…7, Série 2 : INT 1…7)
  while((m=reS.exec(tq))){const k=+m[1],r=+m[2],n=k*r;if(k<2||k>6||n<2||n>30)continue;
    covered.push([m.index,m.index+m[0].length]);
    const lab=(tq.slice(m.index).split('\n')[1]||m[0].split('\n').pop()).replace(/\s+/g,' ').trim();
    for(let j=0;j<k;j++)groups.push({at:m.index+j*0.001,n:r,label:lab,serie:true});}
  // « 6x 1:00 », « 4 SETS 3:00 », « 10x 500m », « 6 x 1' », « 12 x 30'' », « 5 x 2 MIN » (« 4 à 6x » → 6)
  const re=new RegExp(String.raw`(\d+)\s*(?:SETS?\s*|S[EÉ]RIES?\s*|x\s*)`+TOK,'gi');
  while((m=re.exec(tq))){if(inCov(m.index))continue;if(/^\d+\s*(?:SETS?|S[EÉ]RIES?)\s*\d+\s*m\b/i.test(m[0]))continue;const n=+m[1];if(n<2||n>12)continue;add(m,n);}
  // « 4 SETS EVERY 4:00 », « 6 À 10 SETS REST 1:00 » (un effort par série), seulement s'il n'y a rien d'autre
  // et pas sur un bloc chronométré (ex. 6 SETS EVERY 5:00 row + thrusters : on garde le score au temps)
  if(!groups.length&&!/^(time|rounds|reps)$/.test(st)){
    const reE=/(\d+)\s*SETS?\s*(?:EVERY|E|REST|ON)\s*(\d{1,2}):(\d{2})/gi;
    if((m=reE.exec(tq))&&+m[1]>=2&&+m[1]<=12){
      // Plusieurs efforts enchaînés dans chaque série (ex. « 800m » puis « 400m ») : une saisie par effort
      const k=+m[1],after=tq.slice(m.index+m[0].length).split(/\n\s*_{5,}/)[0];
      const segs=after.split('\n').map(l=>l.trim()).filter(l=>/^(\d+\s*m|\d{1,2}:\d{2}|\d+\s*'{1,2})$/i.test(l)).map(l=>l.replace(/\s+/g,''));
      if(segs.length>=2&&segs.length<=4&&k*segs.length<=30){
        covered.push([m.index,m.index+m[0].length]);
        for(let j=0;j<k;j++)groups.push({at:m.index+j*0.001,n:segs.length,label:segs.join(' + '),serie:true,segs});
      } else add(m,k);
    }
  }
  // Pas d'intervalles (ex. 40:00 footing) : une seule ligne valeur + RPE
  // (sauf bloc chronométré / rounds / reps : on garde ce score, avec le RPE optionnel à côté)
  if(!groups.length)return /^(time|rounds|reps)$/.test(st)?null:{n:1,unit,stype,word:'EFFORT'};
  groups.sort((x,y)=>x.at-y.at);
  const keep=[];let tot=0;
  for(const g of groups){if(tot+g.n>30)break;keep.push({n:g.n,label:g.label,serie:!!g.serie});tot+=g.n;}
  // libellé de chaque saisie quand une série enchaîne plusieurs efforts (800m / 400m)
  const labels=groups.some(g=>g.segs)?[].concat(...groups.slice(0,keep.length).map(g=>g.segs||Array(g.n).fill(''))):null;
  return labels?{n:tot,unit,stype,word,groups:keep,labels}:{n:tot,unit,stype,word,groups:keep};
}
/* Bloc FORCE (hors VBT) : une ligne de saisie par série avec reps + charge + RPE.
   Parties repérées par leur format (« 4 SETS EVERY 4:00 », « 5 SETS REST 2:00 », « 3 SETS TO FIND »),
   reps lues sur la 1re ligne mouvement (« 2 BACK SQUAT », « 3RM BACK SQUAT »). */
function strengthSetSlots(s){
  if(!s||String(s.type||'').toLowerCase()!=='strength'||s.vbt||s.ef)return null;
  if(/^(time|rounds|text)$/.test(s.score_type||''))return null;
  const txt=String(s.content||'').replace(/<br\s*\/?>/gi,'\n').replace(/<\/(div|p|li)>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ');
  const lines=txt.split('\n').map(l=>l.replace(/\s+/g,' ').trim());
  const parts=[];let cur=null,head=null,par=0,blk=[];
  // Supersets (une partie par mouvement) : séances à partir du 21/12/2026, l'historique garde son découpage
  const ss=String(s.date||'')>='2026-12-21';
  const movLbl=t=>t.replace(/\b(START|AT|FROM|TO|OR|RPE|RIR|UNBROKEN|ENTRE|\d+%).*$/i,'').replace(/\d+(?:[.,]\d+)?(?:\/\d+(?:[.,]\d+)?)?\s*(?:KG|"|''?)?\s*$/i,'').trim().toUpperCase().slice(0,32);
  for(const l of lines){
    if(!l)continue;
    if(/^_{5,}$/.test(l)){cur=null;head=null;blk=[];continue;}
    // « SETS IMPAIRS » / « SETS PAIRS » : alternance de deux mouvements dans le même bloc
    const sp=head&&l.match(/^(?:SETS?|S[EÉ]RIES?)\s+(IMPAIRE?S?|PAIRE?S?)\s*:?$/i);
    if(sp){par=/^IMP/i.test(sp[1])?1:2;continue;}
    // « 4x3 BACK SQUAT REPOS 2:30 » : séries, reps et mouvement sur la même ligne
    const hx=l.match(/^(\d+)\s*[x×]\s*(\d+)\s+([A-Za-zÀ-ÿ][^%@]*)/i);
    if(hx&&+hx[1]>=1&&+hx[1]<=12){cur={n:+hx[1],reps:hx[2],label:hx[3].replace(/\b(REPOS|REST|EVERY|START|AT|RPE)\b.*$/i,'').trim().toUpperCase().slice(0,32)};parts.push(cur);continue;}
    const h=l.replace(/^[^0-9A-Za-z]+/,'').match(/^(\d+)\s*(?:SETS?|S[EÉ]RIES?)\b/i);
    if(h){const n=+h[1];cur=(n>=1&&n<=12)?{n,reps:'',label:''}:null;head=cur?n:null;par=0;blk=[];if(cur)parts.push(cur);continue;}
    // « SET 1 : 2 BACK SQUAT … » / « SET 3 & 4 : 1 BACK SQUAT … » : reps propres à chaque série
    const ps=cur&&l.match(/^SETS?\s+(\d+)(?:\s*(?:&|ET|À|A|-|,)\s*(\d+))?\s*:\s*(\d+)\s+([A-Za-zÀ-ÿ][^%@]*)/i);
    if(ps){
      const a=+ps[1],b=ps[2]?+ps[2]:a;cur.rs=cur.rs||[];
      for(let k=a;k<=b&&k<=cur.n;k++)cur.rs[k-1]=ps[3];
      if(!cur.label)cur.label=ps[4].replace(/\b(START|AT|FROM|TO|OR|RPE|CHARGE|\d+%).*$/i,'').replace(/\d+(?:[.,]\d+)?\s*$/,'').trim().toUpperCase().slice(0,32);
      continue;
    }
    if(cur){
      // « 3 BACK SQUAT », « 1.1 BENCH PRESS » (cluster), « 2+1 CLEAN », « 8/8 … », « 12m SLED PUSH »
      const m=l.match(/^(\d+(?:\s*[.+\/]\s*\d+)*)\s*(RM\b|M\b|CAL\b)?\s*([A-Za-zÀ-ÿ][^%@]*)/i);
      if(m&&!/^(MIN|SEC|REST|REPOS|RIR|RPE|X)\b/i.test(m[3])){
        const reps=m[1].includes('/')?'':m[1].replace(/\s+/g,'')+(/^M$/i.test(m[2]||'')?'m':'');
        // Superset (mouvements enchaînés dans la même série) : une partie par mouvement
        if(cur.label&&head&&ss){const lb=movLbl(m[3]);if(!lb||blk.includes(lb))continue;const n=par?(par===1?Math.ceil(head/2):Math.floor(head/2)):head;cur={n,reps,label:lb};blk.push(lb);parts.push(cur);}
        else if(!cur.label){cur.reps=reps;cur.label=movLbl(m[3]);blk.push(cur.label);if(par&&head)cur.n=par===1?Math.ceil(head/2):Math.floor(head/2);}
      }
    }
  }
  const keep=parts.filter(p=>p.label);
  if(!keep.length)return null;
  let tot=0;const out=[];for(const p of keep){if(tot+p.n>24)break;out.push(p);tot+=p.n;}
  if(tot<2)return null;
  return out;
}
/* Bloc en charge à plusieurs parties (lu comme le timer) :
   un seul % dans la partie → une charge ; montée en charge (plusieurs %, From…to, à) → une charge par série */
/* « 5 ROUNDS FOR LOAD » / « 4 SETS FOR LOAD » : nombre de rounds (2 à 10), sinon 0 */
function forLoadSlots(s){
  if(!s||s.score_type!=='weight'||s.multi_score||s.vbt||s.ef)return 0;
  const t=String(s.content||'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ');
  const m=t.match(/(\d+)\s*(?:ROUNDS?|SETS?|TOURS?|S[ÉE]RIES?)\s*FOR\s*LOAD/i);
  const n=m?+m[1]:0;
  return n>=2&&n<=10?n:0;
}
function forLoadTotal(id){
  const box=document.querySelector(`#sc-${id} [data-forload]`);if(!box)return;
  let t=0,k=0;box.querySelectorAll('input[data-stype="weight"]').forEach(el=>{const v=parseFloat(String(el.value).replace(',','.').replace(/\s*kg$/i,''));if(!isNaN(v)){t+=v;k++;}});
  const b=document.querySelector(`#fl-tot-${id} b`);if(b)b.textContent=k?String(Math.round(t*10)/10).replace('.',',')+' kg':'– kg';
}
function weightPartSlots(content){
  if(typeof window.__blockTimerParts!=='function')return null;
  let parts;try{parts=window.__blockTimerParts(content)||[];}catch(e){return null;}
  if(!parts.length)return null;
  const out=parts.map((p,pi)=>{
    const nSets=p.kind==='int'?(p.phases||[]).filter(q=>!q.rest).length:p.kind==='rest'?(p.n||1):1;
    const txt=String(p.raw||'').replace(/<[^>]+>/g,' ').replace(/add\s+\d+(?:[.,]\d+)?\s*%[^\s]*/gi,' ');
    const pcts=new Set((txt.match(/\d+(?:[.,]\d+)?\s*%/g)||[]).map(x=>parseFloat(x.replace(',','.'))));
    const ramp=pcts.size>=2||/\bfrom\b[\s\S]*\bto\b/i.test(txt);
    let label=String(p.name||'').split(' · ').pop().replace(/^\d+\s*[.)]\s*/,'').trim();
    if(!label)label='PARTIE '+(pi+1);
    // Plusieurs mouvements avec chacun sa charge dans la partie (ex. superset 3 PUSH PRESS 55% + 3 CLEAN PULL 100%) :
    // un score par mouvement (une charge par série si ce mouvement monte en charge)
    const mvs=[];
    String(p.raw||'').split(/\n|<br\s*\/?>/i).map(l=>l.replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()).forEach(l=>{
      const m=l.match(/^(\d+(?:\/\d+)?)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ&' .\-]*?)\s+(?:(?:START\s+AT|FROM|@)\s*)?\d+(?:[.,]\d+)?\s*%/i);
      if(!m)return;
      const lp=new Set((l.match(/\d+(?:[.,]\d+)?\s*%/g)||[]).map(x=>parseFloat(x.replace(',','.'))));
      mvs.push({name:m[2].trim().toUpperCase().slice(0,32),ramp:lp.size>=2||/\bfrom\b[\s\S]*\bto\b/i.test(l)});
    });
    if(mvs.length>=2&&new Set(mvs.map(x=>x.name)).size>=2)
      return mvs.map(mv=>({label:label+' · '+mv.name,n:mv.ramp?Math.max(1,nSets):1,ramp:mv.ramp,pi}));
    return {label,n:ramp?Math.max(1,nSets):1,ramp,pi};
  }).flat();
  if(out.length<2&&out[0].n<2)return null;
  {const off={};out.forEach(o=>{o.off=off[o.pi]||0;off[o.pi]=o.off+o.n;});}
  return out;
}
async function submitScore(sessionId,scoreType,isStrength,sets,isMulti,isText,scoreCount){
  // Un seul score par athlète sur une même séance (prog + copies perso)
  try{
    const _ids=(await _lbSessionIds(sessionId)).filter(x=>x!==sessionId);
    if(_ids.length&&currentUser?.id){
      // Modification d'un score déjà rentré sur ce bloc : autorisée (la copie liée suit automatiquement)
      const{data:_mine}=await sb.from('wod_scores').select('id').eq('athlete_id',currentUser.id).eq('session_id',sessionId).limit(1);
      if(!(_mine&&_mine.length)){
      const{data:_o}=await sb.from('wod_scores').select('id').eq('athlete_id',currentUser.id).in('session_id',_ids).limit(1);
      if(_o&&_o.length){showToast('⚠️ Score déjà rentré sur la même séance ailleurs');return;}
      }
    }
  }catch(e){}
  let scoreText='',scoreValue=0,setsData=null;
  const level=getSelectedLevel(sessionId);

  const ivBox=document.querySelector(`#sc-${sessionId} [data-intervals]`);
  const apBox=document.querySelector(`#sc-${sessionId} [data-autoparts]`);
  const stBox=document.querySelector(`#sc-${sessionId} [data-strsets]`);
  const flBox=document.querySelector(`#sc-${sessionId} [data-forload]`);
  if(flBox){
    // FOR LOAD : une charge par round, score = charge totale
    const n=+flBox.dataset.forload||0,sd=[];let tot=0;
    for(let i=0;i<n;i++){
      const raw=String(document.getElementById(`score-${i}-${sessionId}`)?.value||'').trim().replace(/\s*kg$/i,'');if(!raw)continue;
      const v=parseFloat(raw.replace(',','.'));if(isNaN(v)){showToast('⚠️ Charge R'+(i+1)+' invalide');return;}
      sd.push({set:i+1,label:'R'+(i+1),value:v,unit:'kg'});tot+=v;
    }
    if(!sd.length){showToast('⚠️ Entre au moins la charge d\'un round');return;}
    const f=x=>String(Math.round(x*10)/10).replace('.',',');
    scoreValue=Math.round(tot*10)/10;scoreType='weight';setsData=sd;
    scoreText=`Total ${f(tot)} kg — ${sd.map(e=>e.label+' '+f(e.value)).join(' / ')}`;
  } else if(stBox){
    // Une ligne par série : reps + charge + RPE
    const sd=[],groups={},order=[];let best=0;
    stBox.querySelectorAll('input[data-spart]').forEach(el=>{
      const i=+el.id.split('-')[1];
      const raw=String(el.value||'').trim().replace(/\s*kg$/i,'');
      const kg=raw?parseFloat(raw.replace(',','.')):null;
      const rpe=parseFloat(document.getElementById(`rpe-${i}-${sessionId}`)?.value)||null;
      // reps : nombre, ou cluster / complexe gardé tel quel (« 1.1 », « 2+1 »)
      const rr=String(document.getElementById(`sreps-${i}-${sessionId}`)?.value||'').trim().replace(/\s+/g,'');
      const reps=/^\d+$/.test(rr)?parseInt(rr,10):(/^\d+(?:[.+]\d+)+$/.test(rr)?rr:null);
      if((kg==null||isNaN(kg))&&!rpe)return;
      const p=el.dataset.spart,lbl=el.dataset.plbl||('Partie '+(+p+1));
      if(!groups[p]){groups[p]={lbl,items:[]};order.push(p);}
      const e={kind:'str',set:+el.dataset.sset+1,part:+p+1,label:lbl,reps,value:(kg==null||isNaN(kg))?null:kg,rpe,unit:'kg'};
      sd.push(e);groups[p].items.push(e);if(e.value!=null)best=Math.max(best,e.value);
    });
    if(!sd.length){showToast('⚠️ Entre au moins une série (charge ou RPE)');return;}
    const f=x=>String(x).replace('.',',');
    scoreText=order.map(p=>`${groups[p].lbl} ${groups[p].items.map(e=>`${e.reps?e.reps+'×':''}${e.value!=null?f(e.value)+' kg':'–'}${e.rpe?' RPE '+f(e.rpe):''}`).join(' / ')}`).join(' | ');
    scoreValue=best;scoreType='weight';setsData=sd;
  } else if(ivBox){
    // Une ligne par intervalle : valeur (W, m, cal, km/h) + RPE
    const n=+ivBox.dataset.intervals||0,unit=ivBox.dataset.unit||'',sd=[],txt=[];
    const _gs=String(ivBox.dataset.groups||'').split(',').map(Number).filter(x=>x>0),_ser=[],_int=[];
    {let k=0;_gs.forEach((c,gi)=>{for(let j=0;j<c;j++){_ser[k]=gi+1;_int[k]=j+1;k++;}});}
    const pace=unit==='/km',tU=unit==='time';
    const mmss=x=>{x=Math.round(x);return Math.floor(x/60)+':'+String(x%60).padStart(2,'0');};
    if(ivBox.dataset.stype)scoreType=ivBox.dataset.stype;
    for(let i=0;i<n;i++){
      const raw=String(document.getElementById(`score-${i}-${sessionId}`)?.value||'').trim().replace(/\s*(w|m|cal|km\/h|\/km|min\/km)$/i,'');
      const rpe=parseFloat(document.getElementById(`rpe-${i}-${sessionId}`)?.value)||null;
      let v=null;
      if(raw){
        if(pace){const m=raw.match(/^(\d{1,2})[:'.,h](\d{1,2})$/);v=m?(+m[1]*60+ +m[2]):null;if(raw&&v==null){showToast('⚠️ Allure au format 4:30');return;}}
        else if(tU){const m=raw.match(/^(\d{1,2}):(\d{2})$/);v=m?(+m[1]*60+ +m[2]):null;if(v==null){showToast('⚠️ Temps au format 1:20 (minutes:secondes)');return;}}
        else v=parseFloat(raw.replace(',','.'));
      }
      if((v==null||isNaN(v))&&!rpe)continue;
      const _e={set:i+1,value:(v==null||isNaN(v))?null:v,rpe,unit};
      if(_ser[i]){_e.serie=_ser[i];_e.int=_int[i];}
      sd.push(_e);
      txt.push(`${(v==null||isNaN(v))?'–':pace?mmss(v)+' /km':tU?mmss(v):v+' '+unit}${rpe?' · RPE '+String(rpe).replace('.',','):''}`);
    }
    if(!sd.length){showToast(n>1?'⚠️ Entre au moins un intervalle':'⚠️ Entre ta valeur ou ton RPE');return;}
    const vals=sd.map(x=>x.value).filter(x=>x!=null);
    // moyenne pour la puissance / la vitesse / l'allure, total pour distance et calories
    scoreValue=!vals.length?0:(/^(m|cal)$/.test(unit)?vals.reduce((a,b)=>a+b,0):Math.round(vals.reduce((a,b)=>a+b,0)/vals.length*10)/10);
    scoreText=pace&&vals.length>1?`Moy. ${mmss(scoreValue)} /km — ${txt.join(' | ')}`:txt.join(' | ');setsData=sd;
  } else if(apBox){
    // Un score par partie : charge unique, ou une charge par série si montée en charge
    const groups={},order=[],sd=[];let best=0;
    apBox.querySelectorAll('input[data-part]').forEach(el=>{
      const raw=String(el.value||'').trim().replace(/\s*kg$/i,'');if(!raw)return;
      const n=parseFloat(raw.replace(',','.'));if(isNaN(n))return;
      const p=el.dataset.part,gk=p+'|'+(el.dataset.plbl||'');
      if(!groups[gk]){groups[gk]={lbl:el.dataset.plbl||('Partie '+(+p+1)),vals:[]};order.push(gk);}
      groups[gk].vals.push(n);best=Math.max(best,n);
      sd.push({part:+p+1,label:groups[gk].lbl,set:+el.dataset.set+1,value:n});
    });
    if(!order.length){showToast('⚠️ Entre au moins une charge');return;}
    scoreText=order.map(p=>`${groups[p].lbl} ${groups[p].vals.join('/')} kg`).join(' | ');
    scoreValue=best;setsData=sd;
  } else if(isText){
    const input=document.getElementById(`score-input-${sessionId}`);
    scoreText=input?.value?.trim()||input?.innerText?.trim()||'';
    if(!scoreText){showToast('⚠️ Entre ton retour');return;}
    scoreValue=0;
  } else if(isStrength&&sets>0){
    const setValues=[];
    for(let i=0;i<sets;i++){
      const v=parseFloat(document.getElementById(`set-${sessionId}-${i}`)?.value||0);
      setValues.push({set:i+1,value:v});
    }
    const maxVal=Math.max(...setValues.map(s=>s.value));
    scoreValue=maxVal;
    scoreText=setValues.map(s=>`S${s.set}:${s.value}kg`).join(' / ');
    setsData=setValues;
  } else if(isMulti&&scoreCount>0&&(()=>{const els=[...Array(scoreCount).keys()].map(i=>document.getElementById(`score-${i}-${sessionId}`));
      return els.some(el=>el&&el.dataset.stype&&el.dataset.stype!==scoreType);})()){
    // Multi-score à types mixtes (ex. ISABEL en temps + 1RM SNATCH en kg)
    const parts=[];let first=null;
    for(let i=0;i<scoreCount;i++){
      const el=document.getElementById(`score-${i}-${sessionId}`);if(!el)continue;
      const v=el.value.trim();if(!v)continue;
      const ty=el.dataset.stype||scoreType;
      const lbl=(el.closest('.multi-score-row')?.querySelector('.multi-score-lbl')?.textContent||`Score ${i+1}`).trim();
      let shown=v,num=parseFloat(v.replace(',','.'))||0;
      if(ty==='time'){const sec=parseTimeStrict(v);if(sec==null){checkTimeInput(el);showToast('⚠️ '+lbl+' : format minutes:secondes, ex. 4:32');return;}shown=fmtTimeSec(sec);num=sec;}
      else if(ty==='pace'){const sec=parseTimeStrict(v.replace(/\s*\/?\s*km$/i,''));if(sec==null){checkTimeInput(el);showToast('⚠️ '+lbl+' : allure en minutes:secondes par km, ex. 4:30');return;}shown=fmtTimeSec(sec)+' /km';num=sec;}
      else if(ty==='weight')shown=v.replace(/\s*kg$/i,'')+' kg';
      parts.push(`${lbl} ${shown}`);if(first==null)first=num;
    }
    if(!parts.length){showToast('⚠️ Entre au moins un score');return;}
    scoreText=parts.join(' | ');scoreValue=first||0;
  } else if(isMulti&&scoreCount>0){
    const values=[];
    for(let i=0;i<scoreCount;i++){
      const v=document.getElementById(`score-${i}-${sessionId}`)?.value.trim();
      if(v)values.push(v);
    }
    if(!values.length){showToast('⚠️ Entre au moins un score');return;}
    if(scoreType==='pace'){
      // allure min/km (ex. 4:30)
      const secs=values.map(v=>parseTimeStrict(String(v).replace(/\s*\/?\s*km$/i,'')));
      if(secs.some(x=>x==null)){
        for(let i=0;i<scoreCount;i++){const el=document.getElementById(`score-${i}-${sessionId}`);if(el)checkTimeInput(el);}
        showToast('⚠️ Allure en minutes:secondes par km, ex. 4:30');return;}
      scoreText=secs.map(x=>fmtTimeSec(x)+' /km').join(' | ');
      scoreValue=secs[0];
    } else if(scoreType==='time'){
      // format obligatoire minutes:secondes (ex. 1:47) — pas de 1'47, 1.47 ni 1,47
      const secs=values.map(parseTimeStrict);
      if(secs.some(x=>x==null)){
        for(let i=0;i<scoreCount;i++){const el=document.getElementById(`score-${i}-${sessionId}`);if(el)checkTimeInput(el);}
        showToast('⚠️ Format obligatoire minutes:secondes, ex. 1:47');return;}
      scoreText=secs.map(fmtTimeSec).join(' | ');
      scoreValue=secs.reduce((a,b)=>a+b,0);
    } else {
    scoreText=values.join(' | ');
    // Distance : on garde la meilleure distance (ex. D1…D8 sur des broad jumps)
    scoreValue=scoreType==='distance'
      ?Math.max(0,...values.map(v=>parseFloat(String(v).replace(',','.'))||0))
      :(parseFloat(values[0])||0);
    }
  } else if(scoreType==='time'){
    const dnf=document.getElementById(`dnf-${sessionId}`)?.checked;
    const mins=parseInt(document.getElementById(`time-min-${sessionId}`)?.value)||0;
    const secs=parseInt(document.getElementById(`time-sec-${sessionId}`)?.value)||0;
    if(dnf){
      const reps=parseInt(document.getElementById(`dnf-reps-${sessionId}`)?.value)||0;
      if(!reps){showToast('⚠️ Entre le nombre de reps réalisées');return;}
      scoreText=`DNF · ${reps} reps`;
      scoreValue=-1000+reps;
    } else {
      if(!mins&&!secs){showToast('⚠️ Entre ton temps (min/sec)');return;}
      const ss=String(secs).padStart(2,'0');
      scoreText=`${mins}:${ss}`;
      scoreValue=mins*60+secs;
    }
  } else if(scoreType==='rounds'){
    const rounds=parseInt(document.getElementById(`rounds-${sessionId}`)?.value)||0;
    const reps=parseInt(document.getElementById(`reps-${sessionId}`)?.value)||0;
    if(!rounds&&!reps){showToast('⚠️ Entre rounds + reps');return;}
    scoreText=`${rounds} + ${reps}`;
    // pour le tri : rounds*1000 + reps (assume max 999 reps/round)
    scoreValue=rounds*1000+reps;
  } else {
    const input=document.getElementById(`score-input-${sessionId}`);
    scoreText=input?.value.trim();
    if(!scoreText){showToast('⚠️ Entre ton score');return;}
    scoreValue=parseFloat(scoreText.replace(':','').replace('+','').replace(',','.'))||0;
  }

  // Date "fait le" choisie par l'athlète (défaut = date programmée de la séance)
  const doneAtEl=document.getElementById(`done-at-${sessionId}`);
  let doneAt=doneAtEl?.value||null;
  // Sécurité : pas de date future
  if(doneAt){
    const todayIso=new Date().toISOString().slice(0,10);
    if(doneAt>todayIso)doneAt=todayIso;
  }

  const payload={
    session_id:sessionId,athlete_id:currentUser.id,
    score_type:scoreType,score_value:scoreValue,score_text:scoreText,
    level,sets_data:setsData?JSON.stringify(setsData):null
  };
  // RPE global optionnel (WOD) : à côté du score, n'entre pas dans le score
  const _rpeOpt=document.getElementById(`rpe-opt-${sessionId}`);
  if(_rpeOpt)payload.rpe=_rpeOpt.value?parseFloat(_rpeOpt.value):null;
  if(doneAt)payload.done_at=doneAt;

  const {error}=await sb.from('wod_scores').upsert(payload,{onConflict:'session_id,athlete_id'});

  if(error){
    // Si la colonne done_at n'existe pas encore, on retry sans
    if(/done_at/.test(error.message||'')){
      delete payload.done_at;
      const r=await sb.from('wod_scores').upsert(payload,{onConflict:'session_id,athlete_id'});
      if(r.error){showToast('❌ '+r.error.message);return;}
    } else {
      showToast('❌ '+error.message);return;
    }
  }
  showToast('✅ Score enregistré !');
  try{markMyScoreDone(sessionId,payload);}catch(e){}
  if(typeof checkAutoBadges==='function')setTimeout(checkAutoBadges,1500);
  if(currentScoresSession?.sessionId===sessionId){
    await renderScoresModal(sessionId,scoreType,sets);
  }
}

// SCORES MODAL
let currentScoresSession=null;

window._leaderboardGender='all';
function setLeaderboardGender(g){
  window._leaderboardGender=g;
  document.querySelectorAll('.cls-gtab').forEach(b=>b.classList.toggle('active',b.dataset.g===g));
  if(currentScoresSession){
    renderScoresModal(currentScoresSession.sessionId,currentScoresSession.scoreType,currentScoresSession.sets);
  }
}

async function openScoresModal(sessionId, scoreType, sets){
  currentScoresSession={sessionId, scoreType, sets};
  // le classement s'ouvre toujours sur « Tous » (podium mixte)
  window._leaderboardGender='all';
  const _nf=document.getElementById('smodal-note');if(_nf)_nf.open=false;
  document.querySelectorAll('#smodal-gender-tabs .cls-gtab').forEach(b=>b.classList.toggle('active',b.dataset.g==='all'));
  document.getElementById('smodal-title').textContent='🏆 Classement';
  document.getElementById('smodal-sub').textContent='Résultats de la séance';
  document.getElementById('session-note-input').value='';
  document.getElementById('scores-modal').classList.add('open');
  await renderScoresModal(sessionId, scoreType, sets);
  loadSessionNotes(sessionId);
}

// Ouverture depuis une notification (like / commentaire) : on ouvre le classement
// de la séance du score, on défile jusqu'à lui et on le met en évidence.
async function openScoreFromNotif(scoreId, kind){
  if(!scoreId||!currentUser)return;
  try{
    const {data:sc}=await sb.from('wod_scores').select('id,session_id').eq('id',scoreId).maybeSingle();
    if(!sc||!sc.session_id){showToast('Ce score n’existe plus');return;}
    let {data:sess}=await sb.from('sessions').select('*').eq('id',sc.session_id).maybeSingle();
    if(!sess)({data:sess}=await sb.from('personal_sessions').select('*').eq('id',sc.session_id).maybeSingle());
    await openScoresModal(sc.session_id,(sess&&sess.score_type)||'reps',(sess&&sess.sets)||0);
    let row=null;
    for(let i=0;i<20&&!row;i++){row=document.getElementById(`sr-${scoreId}`);if(!row)await new Promise(r=>setTimeout(r,150));}
    if(!row)return;
    const card=row.closest('.sc-card')||row;
    if(kind==='comment'){
      const area=document.getElementById(`comments-${scoreId}`);
      if(area&&!area.classList.contains('open')){area.classList.add('open');loadComments(scoreId);}
    }
    card.scrollIntoView({behavior:'smooth',block:'center'});
    card.style.transition='box-shadow .4s';
    card.style.boxShadow='0 0 0 2px var(--accent,#e8ff47)';
    setTimeout(()=>{card.style.boxShadow='';},2500);
  }catch(e){console.error('openScoreFromNotif',e);}
}

function closeScoresModal(){
  document.getElementById('scores-modal').classList.remove('open');
  currentScoresSession=null;
}

// Lignée d'une séance : la séance de prog, ses copies (autres progs + espaces perso).
// Un athlète n'a qu'un score par lignée ; le classement regroupe toute la lignée.
const _lineageCache={};
async function _lbSessionIds(sessionId){
  if(_lineageCache[sessionId])return _lineageCache[sessionId];
  let ids=[sessionId];
  try{const{data,error}=await sb.rpc('score_lineage_ids',{p_session:sessionId});
    if(!error&&data)ids=[...new Set([sessionId,...data.map(r=>typeof r==='string'?r:(r.score_lineage_ids||r.id)).filter(Boolean)])];}
  catch(e){}
  _lineageCache[sessionId]=ids;return ids;
}
// Un seul score par athlète dans le classement (priorité au score rentré sur cette séance)
function _dedupeByAthlete(rows,sessionId){
  const by={};
  (rows||[]).forEach(r=>{const k=r.athlete_id;if(!by[k]||(r.session_id===sessionId&&by[k].session_id!==sessionId))by[k]=r;});
  return Object.values(by);
}
async function renderScoresModal(sessionId, scoreType, sets){
  const el=document.getElementById('smodal-leaderboard');
  el.innerHTML='<div class="spinner"></div>';
  const _ids=await _lbSessionIds(sessionId);
  const [scoresRes, notesRes, sessRes] = await Promise.all([
    sb.from('wod_scores').select('*,profiles:member_cards(full_name,gender,avatar_url)').in('session_id',_ids),
    sb.from('session_notes').select('*,profiles:member_cards(full_name)').eq('session_id',sessionId).order('created_at',{ascending:false}),
    sb.from('sessions').select('type').eq('id',sessionId).maybeSingle()
  ]);
  let _sType=(sessRes&&sessRes.data&&sessRes.data.type)||'';
  // Programmation individuelle (espace perso) : graphique déplié ; programmation générale : replié
  let _isPerso=false;
  if(!_sType){try{const r=await sb.from('personal_sessions').select('type').eq('id',sessionId).maybeSingle();_sType=(r&&r.data&&r.data.type)||'';_isPerso=!!(r&&r.data);}catch(e){}}
  const isWodBlock=_sType==='wod';
  const data=scoresRes.data?_dedupeByAthlete(scoresRes.data,sessionId):scoresRes.data;
  const allNotes=notesRes.data||[];

  if(!data||data.length===0){
    el.innerHTML='<div class="empty"><div class="empty-icon">📋</div><p>Pas encore de scores.</p></div>';
    return;
  }

  // Filtre genre (Homme / Femme / Tous)
  const g=window._leaderboardGender||'all';
  let filtered=data;
  if(g!=='all'){
    filtered=data.filter(d=>{
      const gv=(d.profiles?.gender||'').toLowerCase();
      if(g==='male')return gv==='male'||gv==='m'||gv==='homme';
      if(g==='female')return gv==='female'||gv==='f'||gv==='femme';
      return true;
    });
  }

  if(filtered.length===0){
    el.innerHTML='<div class="empty"><div class="empty-icon">👥</div><p>Aucun score pour ce genre.</p><p style="font-size:11px;color:var(--muted);margin-top:4px">Définis le genre dans le profil athlète pour activer le filtre.</p></div>';
    return;
  }

  // notes par athlète : on garde la plus récente
  const noteByAth={};
  allNotes.forEach(n=>{if(!noteByAth[n.athlete_id])noteByAth[n.athlete_id]=n;});

  const levelOrder={rx:0,intermediate:1,scaled:2,foundation:3};
  // Tri intelligent par type de score
  // - time : ASC (lowest = best), DNF (score_value < 0) toujours en bas, triés par reps DESC
  // - tous les autres : DESC
  const isTime = scoreType==='time'||scoreType==='pace'||(filtered.length>0&&filtered.every(x=>x.score_type==='pace')); // allure : plus petite = meilleure
  const sorted=[...filtered].sort((a,b)=>{
    if(isWodBlock&&levelOrder[a.level]!==levelOrder[b.level])return levelOrder[a.level]-levelOrder[b.level];
    if(isTime){
      const aDnf=(a.score_value||0)<0, bDnf=(b.score_value||0)<0;
      if(aDnf!==bDnf)return aDnf?1:-1; // DNF en bas
      if(aDnf&&bDnf)return (b.score_value||0)-(a.score_value||0); // plus de reps = mieux
      return (a.score_value||Infinity)-(b.score_value||Infinity); // moins de temps = mieux
    }
    return(b.score_value||0)-(a.score_value||0);
  });

  const rankIcons=['gold','silver','bronze'];
  el.innerHTML=''+`<div class="scores-list">
    ${sorted.map((sc,i)=>{
      const isMe=sc.athlete_id===currentUser?.id;
      const setsDetail=sc.sets_data?JSON.parse(typeof sc.sets_data==='string'?sc.sets_data:JSON.stringify(sc.sets_data)):null;
      const ivHtml=setsDetail&&typeof ivRecapHtml==='function'?ivRecapHtml(setsDetail,{noTitle:true,sid:sc.session_id||sessionId}):'';
      const isEffort=Array.isArray(setsDetail)&&setsDetail.some(x=>x&&'rpe' in x);
      const setsHtml=ivHtml?(_isPerso?`<div class="sc-ivr">${ivHtml}</div>`:`<details class="sc-ivr"><summary>📈 Graphique de séance</summary>${ivHtml}</details>`)
        :(!setsDetail||isEffort||setsDetail.some(x=>x&&x.part))?'':`<div class="score-sets-detail">${setsDetail.map(s=>`S${s.set}: ${s.value}kg`).join(' · ')}</div>`;
      const rpeHtml=sc.rpe!=null?`<div class="score-rpe">RPE ${String(sc.rpe).replace('.',',')}</div>`:'';
      const isDnf=isTime&&(sc.score_value||0)<0;
      const note=noteByAth[sc.athlete_id];
      const noteHtml=note?`<div class="score-note-attached"><div class="nlbl">📝 Note de séance</div><div class="nctt">${escapeHtml(note.content)}</div></div>`:'';
      // affichage score : si DNF → "DNF" en grand + reps en dessous ; sinon score_text classique
      let scoreDisplay;
      if(isDnf){
        const reps=(sc.score_value||0)+1000;
        scoreDisplay=`<div class="score-val">DNF</div><div class="score-val-sub">${reps} reps</div>`;
      } else {
        scoreDisplay=`<div class="score-val">${escapeHtml(sc.score_text||sc.score_value||'—')}</div>`;
      }
      scoreDisplay+=rpeHtml;
      return `<div class="sc-card${isMe?' sc-me':''}${i<3?' sc-r'+(i+1):''}">
        <div class="score-row ${isDnf?'score-row-dnf':''}" id="sr-${sc.id}">
          <div class="score-rank ${!isDnf?(rankIcons[i]||''):''}">${i+1}</div>
          ${avatarHtml(sc.profiles)}
          <div style="flex:1">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span class="score-name">${escapeHtml(sc.profiles?.full_name||'Athlète')}${isMe?' 👈':''}</span>
              ${isWodBlock?`<span class="level-badge lbadge-${sc.level}">${LEVEL_LABELS[sc.level]||sc.level}</span>`:''}
            </div>
            ${setsHtml}
          </div>
          <div style="text-align:right">${scoreDisplay}</div>
        </div>
        ${noteHtml}
        <div class="score-actions">
          <button class="react-btn" id="react-${sc.id}" onclick="toggleReactionModal('${sc.id}')"><span class="heart">🤍</span> <span id="react-count-${sc.id}">0</span></button>
          <button class="react-btn comment-btn" id="comment-btn-${sc.id}" onclick="toggleComments('${sc.id}')">💬 <span id="comment-label-${sc.id}">Commenter</span></button>
          ${isMe?`<button class="react-btn" onclick="deleteOwnScore('${sc.id}')" title="Supprimer" style="margin-left:auto;color:var(--red)">🗑️</button>`:''}
        </div>
        <div class="likers-line" id="likers-${sc.id}" style="display:none;font-size:11px;color:var(--muted);padding:2px 4px 4px"></div>
        <div class="comments-area" id="comments-${sc.id}">
          <div id="comments-list-${sc.id}"></div>
          <div class="comment-input-row">
            <input class="comment-input" id="comment-input-${sc.id}" placeholder="Écris un commentaire...">
            <button class="btn-comment-send" onclick="sendComment('${sc.id}')">↑</button>
          </div>
        </div>
      </div>`;
    }).join('')}
  </div>`;

  for(const sc of sorted){loadReactions(sc.id);loadComments(sc.id);}
}

/* Podium des blocs WOD : top 3 du classement tel quel (RX > Inter > Scaled > Fondation,
   puis score ; un RX en DNF reste devant un Inter qui a fini), avec la photo de profil.
   Suit le filtre Tous / Hommes / Femmes. */
function podiumHtml(sorted,isTime,g){
  const top=sorted.slice(0,3);
  if(!top.length)return '';
  const first=n=>escapeHtml(String(n||'Athlète').split(' ')[0]);
  const step=(sc,rank)=>{
    if(!sc)return `<div class="pod-col pod-r${rank} pod-empty"><div class="pod-step">${rank}</div></div>`;
    const dnf=isTime&&(sc.score_value||0)<0;
    const val=dnf?`DNF<small>${(sc.score_value||0)+1000} reps</small>`:escapeHtml(String(sc.score_text||sc.score_value||'—'));
    return `<div class="pod-col pod-r${rank}">
      ${rank===1?'<div class="pod-crown">★</div>':''}
      <div class="pod-av">${avatarHtml(sc.profiles,{cls:'pod-avatar'})}</div>
      <div class="pod-name">${first(sc.profiles&&sc.profiles.full_name)}</div>
      <div class="pod-score${dnf?' pod-dnf':''}">${val}</div>
      <span class="level-badge lbadge-${sc.level}">${LEVEL_LABELS[sc.level]||sc.level}</span>
      <div class="pod-step">${rank}</div></div>`;
  };
  const lbl=g==='male'?'Podium hommes':g==='female'?'Podium femmes':'Podium mixte';
  return `<div class="pod-wrap"><div class="pod-title">🏆 ${lbl}</div>
    <div class="pod">${step(top[1],2)}${step(top[0],1)}${step(top[2],3)}</div></div>`;
}
(function(){
  if(document.getElementById('pod-css'))return;
  const st=document.createElement('style');st.id='pod-css';
  st.textContent=`
  /* Classement : chaque athlète dans sa carte (score + j'aime / commentaires) */
  #smodal-leaderboard .scores-list{gap:10px}
  .sc-card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:4px 12px 8px;position:relative;overflow:hidden}
  .sc-card.sc-me{border-color:color-mix(in srgb,var(--accent) 55%,var(--border))}
  .sc-card.sc-r1::before,.sc-card.sc-r2::before,.sc-card.sc-r3::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px}
  .sc-card.sc-r1::before{background:#F5C542}.sc-card.sc-r2::before{background:#C9CED6}.sc-card.sc-r3::before{background:#CD8A4E}
  .sc-card .score-row{background:transparent;padding:8px 0;border-radius:0}
  .sc-card .score-actions{margin-top:2px;padding-top:8px;border-top:1px dashed var(--border2)}
  .sc-card .react-btn{flex:0 0 auto;width:auto;background:var(--card2);border:1px solid var(--border);border-radius:20px;padding:4px 12px}
  .sc-card .likers-line{padding:6px 0 0!important}
  .sc-card .comments-area{margin-top:6px}
  .sc-card .score-note-attached{margin:2px 0 6px}
  .smodal-note{margin-top:10px}
  .smodal-note>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;
    font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted)}
  .smodal-note>summary::-webkit-details-marker{display:none}
  .smodal-note>summary span{font-size:16px;letter-spacing:0;transition:transform .2s}
  .smodal-note[open]>summary{margin-bottom:8px}
  .smodal-note[open]>summary span{transform:rotate(90deg)}
  .pod-wrap{margin:6px 0 16px;padding:14px 10px 0;border:1px solid var(--border);border-radius:14px;background:var(--card);overflow:hidden}
  .pod-title{font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted);text-align:center;margin-bottom:10px}
  .pod{display:grid;grid-template-columns:1fr 1.1fr 1fr;align-items:end;gap:8px}
  .pod-col{display:flex;flex-direction:column;align-items:center;text-align:center;min-width:0}
  .pod-crown{color:#F5C542;font-size:16px;line-height:1;margin-bottom:2px}
  .pod-av .pod-avatar{width:54px;height:54px;border-radius:50%;background:var(--card2) center/cover no-repeat;display:flex;align-items:center;justify-content:center;
    font-weight:700;font-size:16px;color:var(--text);border:3px solid var(--border2)}
  .pod-r1 .pod-av .pod-avatar{width:66px;height:66px;border-color:#F5C542;font-size:19px}
  .pod-r2 .pod-av .pod-avatar{border-color:#C9CED6}
  .pod-r3 .pod-av .pod-avatar{border-color:#CD8A4E}
  .pod-name{font-size:12px;font-weight:700;color:var(--text);margin-top:6px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pod-score{font-family:'Bebas Neue',sans-serif;font-size:20px;letter-spacing:1px;color:var(--text);line-height:1.1}
  .pod-col .level-badge{margin:2px 0 8px;transform:scale(.9)}
  .pod-step{width:100%;border-radius:10px 10px 0 0;display:flex;align-items:flex-start;justify-content:center;padding-top:8px;
    font-family:'Bebas Neue',sans-serif;font-size:30px;color:var(--text);background:var(--card2);border:1px solid var(--border2);border-bottom:0}
  .pod-r1 .pod-step{height:86px;background:var(--accent);color:var(--accent-ink,#000);border-color:var(--accent)}
  .pod-r2 .pod-step,.pod-r3 .pod-step{background:#3a3a3a;border-color:#4a4a4a}
  [data-theme="light"] .pod-r2 .pod-step,[data-theme="light"] .pod-r3 .pod-step{background:#d9d9d2;border-color:#c6c6bc}
  .pod-score small{display:block;font-family:'DM Sans',sans-serif;font-size:10px;color:var(--muted);letter-spacing:0}
  .pod-dnf{color:var(--orange)}
  .pod-r2 .pod-step{height:62px}
  .pod-r3 .pod-step{height:46px}
  .pod-empty .pod-step{opacity:.35}`;
  document.head.appendChild(st);
})();

async function toggleReactionModal(scoreId){
  await toggleReaction(scoreId);
  if(currentScoresSession)loadReactions(scoreId);
}

// ── Garantit une session JWT valide avant toute lecture RLS ──────────
// Sur tablette/PWA laissée ouverte, le token expire (1h) ; sans session
// valide auth.uid()=NULL et les policies score_reactions/score_comments
// renvoient 0 ligne → on ne voit plus qui a liké/commenté.
async function ensureAuth(){
  try{
    const {data:{session}}=await sb.auth.getSession();
    if(!session)return false;
    // expires_at en secondes epoch ; refresh proactif si <60s de marge
    const now=Math.floor(Date.now()/1000);
    if(session.expires_at && session.expires_at - now < 60){
      const {data,error}=await sb.auth.refreshSession();
      if(error||!data?.session)return false;
      if(data.session.user)currentUser=data.session.user;
    }
    return true;
  }catch(e){return false;}
}

// Recharge l'affichage des likes/commentaires du modal ouvert après un
// refresh de token (sinon les listes restent vides post-réveil PWA).
if(!window.__scoreAuthListenerBound){
  window.__scoreAuthListenerBound=true;
  sb.auth.onAuthStateChange((event,session)=>{
    if((event==='TOKEN_REFRESHED'||event==='SIGNED_IN')&&session?.user){
      currentUser=session.user;
      if(typeof currentScoresSession!=='undefined'&&currentScoresSession){
        renderScoresModal(currentScoresSession.sessionId,currentScoresSession.scoreType,currentScoresSession.sets);
      }
    }
  });
}

// REACTIONS
async function loadReactions(scoreId){
  if(!(await ensureAuth()))return;
  const {data,count}=await sb.from('score_reactions').select('athlete_id,profiles:member_cards(full_name,avatar_url)',{count:'exact'}).eq('score_id',scoreId);
  const countEl=document.getElementById(`react-count-${scoreId}`);
  const btn=document.getElementById(`react-${scoreId}`);
  const likersEl=document.getElementById(`likers-${scoreId}`);
  if(countEl)countEl.textContent=count||0;
  // On garde nom + avatar pour pouvoir afficher la liste complète au clic
  const likers=(data||[]).map(r=>({name:r.profiles?.full_name||'Athlète',avatar_url:r.profiles?.avatar_url||null}));
  const names=likers.map(l=>l.name);
  if(likersEl){
    if(names.length){
      likersEl.style.display='block';
      likersEl.style.cursor='pointer';
      likersEl.onclick=(e)=>showLikers(scoreId,e);
      const MAX=3;
      if(names.length<=MAX){
        likersEl.innerHTML='❤️ '+escapeHtml(names.join(', '));
      } else {
        const shown=escapeHtml(names.slice(0,MAX).join(', '));
        const rest=names.length-MAX;
        likersEl.innerHTML=`❤️ ${shown} <span style="text-decoration:underline">+${rest} autre${rest>1?'s':''}</span>`;
      }
    } else {
      likersEl.style.display='none';
      likersEl.onclick=null;
      likersEl.textContent='';
    }
  }
  if(btn){
    btn.dataset.likers=JSON.stringify(likers);
    if(currentUser){
      const liked=(data||[]).some(r=>r.athlete_id===currentUser.id);
      btn.classList.toggle('liked',liked);
      const heart=btn.querySelector('.heart');
      if(heart)heart.textContent=liked?'❤️':'🤍';
    }
  }
}
// ---- Liste complète des likers (modal dédiée, scrollable) ----------
function ensureLikersModal(){
  let ov=document.getElementById('likers-modal');
  if(ov)return ov;
  ov=document.createElement('div');
  ov.id='likers-modal';
  ov.className='modal-overlay';
  // au-dessus du modal classement (#scores-modal = z-index 10000 dans styles.css)
  ov.style.zIndex='10050';
  ov.onclick=(e)=>{if(e.target===ov)closeLikersModal();};
  ov.innerHTML=`<div class="modal" style="display:flex;flex-direction:column;max-height:80vh">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px">
      <div>
        <div class="modal-title" style="margin-bottom:0">❤️ J'aime</div>
        <div class="modal-sub" id="likers-modal-sub" style="margin-bottom:0">—</div>
      </div>
      <button onclick="closeLikersModal()" aria-label="Fermer" style="background:none;border:none;color:var(--muted);font-size:20px;cursor:pointer;padding:4px">✕</button>
    </div>
    <div id="likers-modal-list" style="flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;margin-bottom:12px"></div>
    <button class="btn-modal-cancel" onclick="closeLikersModal()">Fermer</button>
  </div>`;
  document.body.appendChild(ov);
  return ov;
}
function closeLikersModal(){
  document.getElementById('likers-modal')?.classList.remove('open');
}
function showLikers(scoreId,ev){
  if(ev){ev.stopPropagation();ev.preventDefault();}
  const btn=document.getElementById(`react-${scoreId}`);
  if(!btn)return;
  let likers=[];
  try{likers=JSON.parse(btn.dataset.likers||'[]');}catch(e){}
  // Rétro-compat : ancien format = tableau de chaînes
  likers=likers.map(l=>typeof l==='string'?{name:l,avatar_url:null}:l);
  if(!likers.length){showToast('Personne n\'a encore liké');return;}
  const ov=ensureLikersModal();
  const sub=document.getElementById('likers-modal-sub');
  if(sub)sub.textContent=`${likers.length} personne${likers.length>1?'s':''} ${likers.length>1?'ont':'a'} aimé ce score`;
  const list=document.getElementById('likers-modal-list');
  if(list){
    list.innerHTML=likers.map(l=>{
      const av=(typeof avatarHtml==='function')
        ? avatarHtml({full_name:l.name,avatar_url:l.avatar_url})
        : '';
      const isMe=currentProfile&&currentProfile.full_name===l.name;
      return `<div style="display:flex;align-items:center;gap:10px;padding:10px 2px;border-bottom:1px solid rgba(255,255,255,.05)">
        ${av}
        <span style="font-size:14px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(l.name)}${isMe?' \ud83d\udc48':''}</span>
        <span style="font-size:14px">❤️</span>
      </div>`;
    }).join('');
  }
  ov.classList.add('open');
}
async function toggleReaction(scoreId){
  const btn=document.getElementById(`react-${scoreId}`);
  if(!btn||!currentUser)return;
  // Lock anti-double-clic (l'aller-retour DB peut prendre 200-500ms en 4G)
  if(btn.dataset.pending==='1')return;
  btn.dataset.pending='1';
  btn.disabled=true;
  const wasLiked=btn.classList.contains('liked');
  const countEl=document.getElementById(`react-count-${scoreId}`);
  const heart=btn.querySelector('.heart');
  const prevCount=parseInt(countEl?.textContent||'0',10)||0;
  // === UI OPTIMISTE : on bascule l'état immédiatement ===
  const nextLiked=!wasLiked;
  btn.classList.toggle('liked',nextLiked);
  if(heart)heart.textContent=nextLiked?'❤️':'🤍';
  if(countEl)countEl.textContent=Math.max(0,prevCount+(nextLiked?1:-1));
  // Animation cœur uniquement quand on ajoute un like
  if(nextLiked){
    btn.classList.remove('pop');
    void btn.offsetWidth; // reflow pour rejouer l'animation
    btn.classList.add('pop');
    setTimeout(()=>btn.classList.remove('pop'),450);
  }
  // === Sync DB en arrière-plan ===
  let dbErr=null;
  if(wasLiked){
    const {error}=await sb.from('score_reactions').delete().eq('score_id',scoreId).eq('athlete_id',currentUser.id);
    dbErr=error;
  } else {
    const {error}=await sb.from('score_reactions').insert({score_id:scoreId,athlete_id:currentUser.id});
    // L'erreur 23505 (doublon) = like déjà présent côté serveur, on l'ignore : l'état optimiste est correct
    if(error&&error.code!=='23505')dbErr=error;
  }
  btn.dataset.pending='';
  btn.disabled=false;
  if(dbErr){
    // Revert UI
    btn.classList.toggle('liked',wasLiked);
    if(heart)heart.textContent=wasLiked?'❤️':'🤍';
    if(countEl)countEl.textContent=prevCount;
    showToast('❌ '+dbErr.message);
    return;
  }
  // Resync silencieuse pour récupérer la liste à jour des likers (tooltip / showLikers)
  loadReactions(scoreId);
  // Notif push au propriétaire du score (uniquement quand on ajoute un like)
  if(nextLiked){
    const fromName=currentUser.user_metadata?.full_name||currentUser.email?.split('@')[0]||'Un athlète';
    fetch('/.netlify/functions/notify-score-interaction',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({scoreId,type:'like',fromName,fromUserId:currentUser.id})
    }).catch(()=>{});
  }
}

async function deleteOwnScore(scoreId){
  if(!confirm('Supprimer définitivement ce score ?'))return;
  const {error}=await sb.from('wod_scores').delete().eq('id',scoreId).eq('athlete_id',currentUser.id);
  if(error){showToast('❌ '+error.message);return;}
  showToast('🗑️ Score supprimé');
  if(currentScoresSession)await renderScoresModal(currentScoresSession.sessionId,currentScoresSession.scoreType,currentScoresSession.sets);
}

async function deleteOwnSessionNote(){
  if(!currentScoresSession||!currentUser)return;
  if(!confirm('Supprimer ta note de séance ?'))return;
  const {error}=await sb.from('session_notes').delete().eq('session_id',currentScoresSession.sessionId).eq('athlete_id',currentUser.id);
  if(error){showToast('❌ '+error.message);return;}
  const ta=document.getElementById('session-note-input');if(ta)ta.value='';
  showToast('🗑️ Note supprimée');
  await renderScoresModal(currentScoresSession.sessionId,currentScoresSession.scoreType,currentScoresSession.sets);
}

// COMMENTS
function toggleComments(scoreId){
  const area=document.getElementById(`comments-${scoreId}`);
  area?.classList.toggle('open');
  if(area?.classList.contains('open'))loadComments(scoreId);
}
async function loadComments(scoreId){
  if(!(await ensureAuth()))return;
  const {data}=await sb.from('score_comments').select('*,profiles:member_cards(full_name)').eq('score_id',scoreId).order('created_at');
  const listEl=document.getElementById(`comments-list-${scoreId}`);
  const count=(data||[]).length;
  // Indicateur sur le bouton : nombre de commentaires (visible au premier coup d'œil)
  const labelEl=document.getElementById(`comment-label-${scoreId}`);
  if(labelEl)labelEl.textContent=count?`${count} commentaire${count>1?'s':''}`:'Commenter';
  const btnEl=document.getElementById(`comment-btn-${scoreId}`);
  if(btnEl)btnEl.classList.toggle('has-comments',count>0);
  // Si des commentaires existent, on ouvre la zone par défaut (on voit ceux des autres sans cliquer)
  if(count>0){
    const area=document.getElementById(`comments-${scoreId}`);
    if(area)area.classList.add('open');
  }
  if(!listEl)return;
  if(count===0){listEl.innerHTML='<div style="font-size:12px;color:var(--muted);padding:8px 0">Pas encore de commentaire.</div>';return;}
  listEl.innerHTML=data.map(c=>{
    const isMine=c.athlete_id===currentUser?.id;
    const delBtn=isMine?`<button onclick="deleteComment('${c.id}','${scoreId}')" title="Supprimer" style="background:transparent;border:none;color:var(--muted);cursor:pointer;font-size:12px;margin-left:6px;opacity:.6">🗑️</button>`:'';
    return `<div class="comment-item" style="display:flex;align-items:flex-start;gap:6px">
      <div style="flex:1;min-width:0">
        <div class="comment-author">${escapeHtml(c.profiles?.full_name||'Athlète')}</div>
        <div class="comment-text">${escapeHtml(c.content||'')}</div>
      </div>
      ${delBtn}
    </div>`;
  }).join('');
}
async function deleteComment(commentId,scoreId){
  if(!confirm('Supprimer ce commentaire ?'))return;
  const {error}=await sb.from('score_comments').delete().eq('id',commentId).eq('athlete_id',currentUser.id);
  if(error){showToast('❌ '+error.message);return;}
  loadComments(scoreId);
}
async function sendComment(scoreId){
  const input=document.getElementById(`comment-input-${scoreId}`);
  const content=input?.value.trim();
  if(!content)return;
  const {error}=await sb.from('score_comments').insert({score_id:scoreId,athlete_id:currentUser.id,content});
  if(error){showToast('\u274c '+error.message);return;}
  input.value='';
  loadComments(scoreId);
  const area=document.getElementById(`comments-${scoreId}`);
  if(!area?.classList.contains('open'))area?.classList.add('open');
  // Notif push au propriétaire du score
  const fromName=currentUser.user_metadata?.full_name||currentUser.email?.split('@')[0]||'Un athlète';
  fetch('/.netlify/functions/notify-score-interaction',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({scoreId,type:'comment',fromName,fromUserId:currentUser.id})
  }).catch(()=>{});
}

// PR
async function loadMovements(){const {data}=await sb.from('movements').select('*').eq('is_active',true).order('name');movements=data||[];}
async function loadMyPRs(){
  if(!currentUser)return;
  const {data}=await sb.from('athlete_prs').select('*').eq('athlete_id',currentUser.id).order('recorded_at',{ascending:false});
  myPRs={};
  (data||[]).forEach(pr=>{if(!myPRs[pr.movement_id])myPRs[pr.movement_id]=[];myPRs[pr.movement_id].push(pr);});
  if(window.udtAllure)await window.udtAllure.load();
  if(document.getElementById('page-pr')?.classList.contains('active'))renderAll();
}
function filterCat(cat,btn){
  currentCat=cat;
  currentSub='all';
  document.querySelectorAll('.cat-btn[data-cat]').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderSubcats();
  renderAll();
}
function filterSub(sub,btn){
  currentSub=sub;
  document.querySelectorAll('#pr-subcats .subcat-btn').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  renderAll();
}
// Barre des sous-catégories : visible seulement sur une famille de mouvements,
// et seulement pour les sous-catégories qui contiennent au moins un mouvement.
function renderSubcats(){
  const box=document.getElementById('pr-subcats');
  if(!box)return;
  const subs=PR_SUBCATS[currentCat];
  if(!subs){box.style.display='none';box.innerHTML='';return;}
  const movs=(movements||[]).filter(m=>m.category===currentCat);
  const counts={};
  movs.forEach(m=>{const k=prSubKey(m);counts[k]=(counts[k]||0)+1;});
  const avail=subs.filter(s=>counts[s.key]>0);
  if(avail.length<2){box.style.display='none';box.innerHTML='';return;}
  if(!avail.some(s=>s.key===currentSub))currentSub='all';
  box.style.display='flex';
  box.innerHTML=`<button class="subcat-btn ${currentSub==='all'?'active':''}" onclick="filterSub('all',this)">Tout<span class="sc-count">${movs.length}</span></button>`
    +avail.map(s=>`<button class="subcat-btn ${currentSub===s.key?'active':''}" onclick="filterSub('${s.key}',this)">${s.label}<span class="sc-count">${counts[s.key]}</span></button>`).join('');
}
function filterAll(){searchQuery=document.getElementById('pr-search-input').value.toLowerCase();renderAll();}
function filterMovements(){renderAll();}

const BENCH_CATS=['girl','test','hero','custom'];

function renderAll(){
  const list=document.getElementById('movements-list');
  renderSubcats();
  const isBenchCat=BENCH_CATS.includes(currentCat);
  const isAll=currentCat==='all';

  let html='';

  // --- MOUVEMENTS ---
  // Helper: render a single movement (returns HTML string)
  const renderMovementCard=(m)=>{
    const prs=myPRs[m.id]||[];
    const formats=[...new Set((m.available_formats||'').split(',').map(f=>f.trim()).filter(Boolean))];
    if(formats.length>0){
      // Une seule carte par mouvement : on affiche le PR du format primaire (1RM si présent, sinon le 1er format)
      // FALLBACK : si le format primaire n'a pas de PR mais qu'un autre format en a, on affiche celui-là.
      const primary=formats.find(f=>/^1\s*RM$/i.test(f))||formats[0];
      // Normalise la comparaison (casse + espaces) + traite les PR sans format comme appartenant au primaire
      const _norm=s=>(s||'').toString().trim().toLowerCase().replace(/\s+/g,'');
      const matchFmt=(prFmt,targetFmt)=>{
        const pn=_norm(prFmt);
        const tn=_norm(targetFmt);
        // PR sans format → on l'attribue au format primaire (legacy)
        if(!pn)return _norm(targetFmt)===_norm(primary);
        return pn===tn;
      };
      let displayFmt=primary;
      let primaryPRs=prs.filter(p=>matchFmt(p.format,primary));
      if(primaryPRs.length===0){
        // Cherche le format renseigné le plus récent
        const filledFmt=formats
          .map(f=>{const fp=prs.filter(p=>matchFmt(p.format,f));return fp.length?{f,last:fp.reduce((a,b)=>((a.recorded_at||'')>(b.recorded_at||'')?a:b)).recorded_at||''}:null;})
          .filter(Boolean)
          .sort((a,b)=>(b.last||'').localeCompare(a.last||''))[0];
        if(filledFmt){displayFmt=filledFmt.f;primaryPRs=prs.filter(p=>matchFmt(p.format,displayFmt));}
      }
      const mode=getPRModeFor(m,displayFmt);
      // Compteur : nombre de formats avec au moins 1 PR
      const filledFmts=formats.filter(f=>prs.some(p=>matchFmt(p.format,f))).length;
      const fmtBadge=`<span style="color:var(--muted);font-size:10px;font-weight:600;letter-spacing:.5px">· ${filledFmts}/${formats.length} formats</span>`;
      let prHtml;
      if(primaryPRs.length>0){
        const best=mode==='time'?primaryPRs.reduce((a,b)=>b.value<a.value?b:a):primaryPRs.reduce((a,b)=>b.value>a.value?b:a);
        const display=mode==='number'?best.value:formatPRValue(best.value,mode);
        const unitDisplay=mode==='time'?'temps':(mode==='rounds'?'rounds + reps':(mode==='run'?'km/h':(mode==='watt'?'W':m.unit)));
        prHtml=`<div style="text-align:right"><div class="mv-pr-val">${display}</div><div class="mv-pr-unit">${displayFmt} · ${unitDisplay}</div><div class="mv-pr-date">${formatDate(best.recorded_at)}</div></div>`;
      } else {
        prHtml=`<div class="mv-no-pr">+ Ajouter</div>`;
      }
      return`<div class="movement-item" onclick="openPRModal('${m.id}')">
        <div><div class="mv-name">${m.name}</div><div class="mv-cat">${CAT_LABELS[m.category]||m.category} ${fmtBadge}</div></div>${prHtml}
      </div>`;
    }
    if(prs.length===0){
      return`<div class="movement-item" onclick="openPRModal('${m.id}')">
        <div><div class="mv-name">${m.name}</div><div class="mv-cat">${CAT_LABELS[m.category]||m.category}</div></div>
        <div class="mv-no-pr">+ Ajouter</div>
      </div>`;
    }
    const sample=prs[0];
    const mode=getPRModeFor(m,sample.format);
    const best=mode==='time'?prs.reduce((a,b)=>b.value<a.value?b:a):prs.reduce((a,b)=>b.value>a.value?b:a);
    const display=mode==='number'?best.value:formatPRValue(best.value,mode);
    const unitDisplay=mode==='time'?'temps':(mode==='rounds'?'rounds + reps':m.unit);
    const prHtml=`<div><div class="mv-pr-val">${display}</div><div class="mv-pr-unit">${unitDisplay}</div><div class="mv-pr-date">${formatDate(best.recorded_at)}</div></div>`;
    return`<div class="movement-item" onclick="openPRModal('${m.id}')">
      <div><div class="mv-name">${m.name}</div><div class="mv-cat">${CAT_LABELS[m.category]||m.category}</div></div>${prHtml}
    </div>`;
  };

  const subHeader=(label)=>`<div style="padding:10px 20px 4px;font-family:'Bebas Neue',sans-serif;font-size:13px;letter-spacing:2px;color:var(--accent);opacity:.85;border-top:1px dashed var(--border);margin-top:6px">${label}</div>`;

  if(isAll||!isBenchCat){
    let filtered=movements;
    if(!isAll)filtered=filtered.filter(m=>m.category===currentCat);
    if(!isAll&&PR_SUBCATS[currentCat]&&currentSub!=='all')filtered=filtered.filter(m=>prSubKey(m)===currentSub);
    if(searchQuery)filtered=filtered.filter(m=>m.name.toLowerCase().includes(searchQuery));
    if(filtered.length>0){
      if(isAll)html+=`<div style="padding:12px 20px 4px;font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:2px;color:var(--muted)">RECORDS PERSONNELS</div>`;

      // Une sous-catégorie précise est sélectionnée → liste à plat, pas de sous-titres
      const flat=(!isAll&&PR_SUBCATS[currentCat]&&currentSub!=='all');

      // Groupement par famille puis par sous-catégorie (colonne movements.subcategory)
      const FAM_ORDER=['haltero','force','gymnastic','cardio','autre'];
      const fams=FAM_ORDER.filter(f=>filtered.some(m=>m.category===f))
        .concat([...new Set(filtered.map(m=>m.category))].filter(f=>FAM_ORDER.indexOf(f)===-1));

      fams.forEach(fam=>{
        const movs=filtered.filter(m=>m.category===fam);
        if(!movs.length)return;
        if(isAll)html+=`<div style="padding:8px 20px 2px;font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1.5px;color:var(--muted)">${(CAT_LABELS[fam]||fam).toUpperCase()}</div>`;
        const subs=PR_SUBCATS[fam];
        if(!subs||flat){html+=movs.map(renderMovementCard).join('');return;}
        const grouped={};
        movs.forEach(m=>{const k=prSubKey(m);(grouped[k]=grouped[k]||[]).push(m);});
        subs.forEach(sc=>{
          const list=grouped[sc.key];
          if(!list||!list.length)return;
          delete grouped[sc.key];
          html+=subHeader(sc.label.toUpperCase());
          html+=list.map(renderMovementCard).join('');
        });
        // Filet de sécurité : mouvement rangé dans une sous-catégorie inconnue
        Object.keys(grouped).forEach(k=>{
          html+=subHeader(prSubLabel(fam,k).toUpperCase());
          html+=grouped[k].map(renderMovementCard).join('');
        });
      });
    }
  }

  // --- BENCHMARKS ---
  if(isAll||isBenchCat){
    let filteredB=benchmarks;
    if(isBenchCat)filteredB=filteredB.filter(b=>b.category===currentCat);
    if(searchQuery)filteredB=filteredB.filter(b=>b.name.toLowerCase().includes(searchQuery));
    if(filteredB.length>0){
      if(isAll)html+=`<div style="padding:16px 20px 4px;font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:2px;color:var(--muted);border-top:1px solid var(--border);margin-top:8px">BENCHMARKS</div>`;
      html+=filteredB.map(b=>{
        const scores=myBenchScores[b.id]||[];const best=scores[0];
        const scoreHtml=best?`<div><div class="mv-pr-val">${escapeHtml(best.score_text||best.score_value)}</div><div class="mv-pr-unit">${LEVEL_LABELS[best.level]||best.level}</div><div class="mv-pr-date">${formatDate(best.recorded_at)}</div></div>`:`<div class="mv-no-pr">+ Score</div>`;
        return`<div class="movement-item" onclick="openBenchModal('${b.id}')">
          <div><div class="mv-name">${b.name}</div><div class="mv-cat">${b.category==='girl'?'Girl WOD':b.category==='test'?'Test force':b.category==='hero'?'Hero WOD':'Custom'}</div></div>${scoreHtml}
        </div>`;
      }).join('');
    }
  }

  if(!html)html='<div class="empty"><div class="empty-icon">🔍</div><p>Aucun résultat</p></div>';
  list.innerHTML=html;
}
function openPRModal(movementId,preselectFormat){
  currentModalMovement=movements.find(m=>m.id===movementId);if(!currentModalMovement)return;
  document.getElementById('modal-mv-name').textContent=currentModalMovement.name;

  // Sélecteur de format
  const formats=(currentModalMovement.available_formats||'').split(',').map(f=>f.trim()).filter(Boolean);
  const formatEl=document.getElementById('modal-pr-format');
  if(formats.length>=1){
    formatEl.style.display='block';
    formatEl.innerHTML=`<div style="font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted);margin-bottom:8px">Format</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">${formats.map((f,i)=>{
        const sel=preselectFormat?(f===preselectFormat):(i===0);
        return `<button class="format-btn ${sel?'active':''}" data-format="${f}" onclick="selectFormat(this)">${f}</button>`;
      }).join('')}</div>`;
  } else {
    formatEl.style.display='none';
  }

  renderPRInputArea();
  document.getElementById('modal-pr-date').value=new Date().toISOString().split('T')[0];
  const noteEl=document.getElementById('modal-pr-note');if(noteEl)noteEl.value='';
  document.querySelector('.btn-modal-save').textContent='Enregistrer';
  editingPRId=null;
  togglePRForm(false);
  renderPRAnalysis();
  renderPRHistory(movementId);
  document.getElementById('pr-modal').classList.add('open');
}

// Formulaire d'ajout : replié par défaut, la fiche s'ouvre sur l'analyse
function togglePRForm(force){
  const form=document.getElementById('pr-add-form');
  const btn=document.getElementById('pr-add-btn');
  if(!form)return;
  const open=(force===undefined)?(form.style.display==='none'):!!force;
  form.style.display=open?'block':'none';
  if(btn)btn.classList.toggle('open',open);
  if(open){
    setTimeout(()=>{try{const first=form.querySelector('input,textarea');if(first)first.focus();}catch(e){}},60);
  }else{
    editingPRId=null;
    const save=document.querySelector('.btn-modal-save');
    if(save)save.textContent='Enregistrer';
  }
}

function selectFormat(btn){
  document.querySelectorAll('#modal-pr-format .format-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderPRInputArea();
  renderPRAnalysis();
  if(currentModalMovement)renderPRHistory(currentModalMovement.id);
}

// PR du mouvement correspondant au format sélectionné.
// Les PR legacy sans format sont rattachés au format primaire (1RM si présent).
function prsForFormat(movementId,fmt){
  const prs=myPRs[movementId]||[];
  const formats=(currentModalMovement?.available_formats||'').split(',').map(f=>f.trim()).filter(Boolean);
  if(!formats.length||!fmt)return prs.slice();
  const norm=s=>(s||'').toString().trim().toLowerCase().replace(/\s+/g,'');
  const primary=formats.find(f=>/^1\s*RM$/i.test(f))||formats[0];
  return prs.filter(p=>{
    const pn=norm(p.format);
    if(!pn)return norm(fmt)===norm(primary);
    return pn===norm(fmt);
  });
}

const PR_PCT_STEPS=[100,95,90,85,80,75,70,65,60,55,50];

function renderPRAnalysis(){
  const box=document.getElementById('pr-analysis');
  if(!box||!currentModalMovement)return;
  const fmt=getSelectedFormat();
  const mode=getPRModeFor(currentModalMovement,fmt);
  const list=prsForFormat(currentModalMovement.id,fmt)
    .slice().sort((a,b)=>String(a.recorded_at||'').localeCompare(String(b.recorded_at||'')));
  if(!list.length){
    box.innerHTML=`<div class="pr-note-empty">Aucun PR${fmt?' en '+fmt:''} pour l'instant — appuie sur + pour en ajouter un.</div>`;
    return;
  }
  const best=mode==='time'
    ? list.reduce((a,b)=>b.value<a.value?b:a)
    : list.reduce((a,b)=>b.value>a.value?b:a);
  const unit=(mode==='number')?' '+(currentModalMovement.unit||''):'';
  const disp=v=>mode==='number'?(v+unit):formatPRValue(v,mode);

  let html=`<div class="pr-best">
      <div class="pr-best-val">${disp(best.value)}</div>
      <div class="pr-best-meta">${fmt?fmt+' · ':''}${formatDate(best.recorded_at)}${best.is_coach_estimate?' · <span class="pr-est-badge">charge de travail</span>':''}</div>
    </div>`;
  html+=buildPRChart(list,mode);

  // Tableau des % : uniquement sur une charge, calculé sur le PR actuel
  if(mode==='number'&&/kg|lb/i.test(currentModalMovement.unit||'')){
    html+=`<div class="pr-pct-title">% du PR (${disp(best.value)})</div><div class="pr-pct-grid">`
      +PR_PCT_STEPS.map(p=>{
        const v=Math.round(best.value*p/100*2)/2;
        return `<div class="pr-pct-cell"><span class="pr-pct-p">${p}%</span><span class="pr-pct-v">${v}</span></div>`;
      }).join('')
      +`</div>`;
  }
  box.innerHTML=html;
}

// Courbe de progression — 12 derniers PR du format, points tapables
let _prChartPts=[];
function buildPRChart(list,mode){
  if(list.length<2)return '<div class="pr-note-empty">La courbe apparaît dès le 2ᵉ PR enregistré.</div>';
  const pts=list.slice(-12);
  _prChartPts=pts.map(p=>({v:p.value,d:p.recorded_at,mode,est:!!p.is_coach_estimate}));
  const vals=pts.map(p=>p.value);
  const min=Math.min(...vals),max=Math.max(...vals),range=(max-min)||1;
  const w=300,h=108,padX=12,padTop=12,padBot=20;
  const X=i=>padX+(i/(pts.length-1))*(w-padX*2);
  const Y=v=>padTop+(1-(v-min)/range)*(h-padTop-padBot);
  const line=pts.map((p,i)=>`${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(' ');
  const dots=pts.map((p,i)=>{
    const cx=X(i).toFixed(1),cy=Y(p.value).toFixed(1);
    const inner=p.is_coach_estimate
      ? `<circle cx="${cx}" cy="${cy}" r="3.5" fill="var(--dark)" stroke="var(--accent)" stroke-width="1.5" pointer-events="none"/>`
      : `<circle cx="${cx}" cy="${cy}" r="3.5" fill="var(--accent)" pointer-events="none"/>`;
    return `<circle class="pr-chart-dot" cx="${cx}" cy="${cy}" r="9" fill="transparent" onclick="prPickPoint(${i})"/>`+inner;
  }).join('');
  const first=formatDateShortSafe(pts[0].recorded_at);
  const last=formatDateShortSafe(pts[pts.length-1].recorded_at);
  return `<div class="pr-chart"><svg viewBox="0 0 ${w} ${h}">
      <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      <text x="${padX}" y="${h-5}" fill="#777" font-size="9">${first}</text>
      <text x="${w-padX}" y="${h-5}" fill="#777" font-size="9" text-anchor="end">${last}</text>
    </svg></div>
    <div class="pr-point" id="pr-point">Appuie sur un point de la courbe</div>`;
}
function formatDateShortSafe(iso){
  try{
    if(typeof formatDateShort==='function')return formatDateShort(iso);
    const d=new Date(iso+'T12:00:00');
    return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  }catch(e){return iso||'';}
}
function prPickPoint(i){
  const p=_prChartPts[i];
  const el=document.getElementById('pr-point');
  if(!p||!el)return;
  const unit=(p.mode==='number')?' '+(currentModalMovement?.unit||''):'';
  const val=p.mode==='number'?(p.v+unit):formatPRValue(p.v,p.mode);
  const prev=i>0?_prChartPts[i-1]:null;
  let delta='';
  if(prev&&p.mode==='number'){
    const d=Math.round((p.v-prev.v)*10)/10;
    if(d!==0)delta=` · ${d>0?'+':''}${d}${unit}`;
  }
  el.innerHTML=`<b>${val}</b> — ${formatDate(p.d)}${delta}${p.est?' · <span class="pr-est-badge">charge de travail</span>':''}`;
}

function getPRModeFor(movement,format){
  const fmt=(format||'').toLowerCase().trim();
  const unit=(movement?.unit||'').toLowerCase();
  const name=(movement?.name||'').toLowerCase();
  const cat=(movement?.category||'').toLowerCase();
  // ERG (Row, Ski, Bike, Assault Bike) — mode watt si format Test xmin / FTP / Puissance Critique
  const isErg=name.includes('row')||name.includes('ski')||name.includes('bike')||name.includes('abike')||name.includes('assault');
  if(isErg){
    if(fmt.includes('ftp')||fmt.includes('puissance critique')||fmt.includes('puissance')||!!fmt.match(/test\s*\d+\s*'?\s*min?/)||!!fmt.match(/test\s*\d+\s*'/)){
      return 'watt';
    }
    // Distances/cal sur erg → temps
    if(fmt.match(/\d+\s*k\b/)||fmt.match(/\d+\s*km/)||fmt.match(/\d+\s*m\b/)||fmt.includes('cal')||fmt.includes('acid'))return 'time';
  }
  // RUN — détection large : unité, format, nom du mouvement
  const runUnit=unit.includes('km/h')||unit.includes('min/km')||unit.includes('pace')||unit.includes('allure')||unit.includes('vitesse');
  const runFmt=(fmt.includes('run')||fmt.includes('pace')||fmt.includes('marathon')||fmt.includes('semi')||fmt.includes('vma')||fmt.includes('vitesse critique')||fmt.includes('allure')||fmt.includes('cooper')||!!fmt.match(/test\s*\d+\s*'?\s*min?/)||!!fmt.match(/^\d+\s*min$/));
  const runName=(name==='run'||name.includes('course')||name.includes('cours')||name.includes('jog')||name.includes('vma')||name.includes('marathon')||name.includes('cooper')||name.includes('fartlek')||name.includes('sprint'))&&!isErg;
  const isRunCtx=(runUnit||runName||(runFmt&&!isErg))&&!isErg;
  if(isRunCtx){
    if(fmt.match(/\d+\s*k\b/)||fmt.match(/\d+\s*km/)||fmt.includes('marathon')||fmt.includes('semi'))return 'time';
    return 'run';
  }
  if(fmt.includes('time')||fmt==='for time'||unit==='sec'||unit==='temps'||unit.includes('min:sec')||unit.includes('time')){return 'time';}
  if(fmt.includes('amrap')||fmt.includes('round')||unit.includes('round')||unit.includes('amrap')){return 'rounds';}
  return 'number';
}
function getPRMode(){
  return getPRModeFor(currentModalMovement,getSelectedFormat());
}
function renderPRInputArea(){
  const mode=getPRMode();
  const wrap=document.getElementById('pr-input-wrap');
  if(!wrap)return;
  if(mode==='time'){
    wrap.innerHTML=`<div class="modal-sub">Temps (h / min / s)</div>
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <input class="modal-input" id="pr-h" type="number" min="0" placeholder="h" style="margin:0;text-align:center">
        <input class="modal-input" id="pr-m" type="number" min="0" max="59" placeholder="min" style="margin:0;text-align:center">
        <input class="modal-input" id="pr-s" type="number" min="0" max="59" placeholder="sec" style="margin:0;text-align:center">
      </div>`;
  } else if(mode==='rounds'){
    wrap.innerHTML=`<div class="modal-sub">Rounds + Reps</div>
      <div style="display:flex;gap:8px;margin-bottom:14px;align-items:center">
        <input class="modal-input" id="pr-rounds" type="number" min="0" placeholder="rounds" style="margin:0;text-align:center">
        <span style="font-size:18px;font-weight:700;color:var(--muted)">+</span>
        <input class="modal-input" id="pr-reps" type="number" min="0" placeholder="reps" style="margin:0;text-align:center">
      </div>`;
  } else if(mode==='run'){
    wrap.innerHTML=`<div class="modal-sub">Vitesse / Allure (au choix)</div>
      <div style="display:flex;gap:6px;margin-bottom:8px">
        <button type="button" class="run-tab active" data-runtab="kmh" onclick="switchRunTab('kmh')" style="flex:1;background:color-mix(in srgb,var(--accent) 15%,transparent);border:1px solid color-mix(in srgb,var(--accent) 40%,transparent);color:var(--accent);padding:6px;border-radius:6px;font-size:11px;font-weight:700;letter-spacing:1px;cursor:pointer">KM/H</button>
        <button type="button" class="run-tab" data-runtab="pace" onclick="switchRunTab('pace')" style="flex:1;background:transparent;border:1px solid var(--border2);color:var(--muted);padding:6px;border-radius:6px;font-size:11px;font-weight:700;letter-spacing:1px;cursor:pointer">MIN/KM</button>
      </div>
      <div id="run-input-kmh">
        <input class="modal-input" id="pr-kmh" type="number" step="0.1" min="0" placeholder="ex: 13.3" oninput="onRunInputChange()">
      </div>
      <div id="run-input-pace" style="display:none">
        <div style="display:flex;gap:8px;align-items:center">
          <input class="modal-input" id="pr-pace-m" type="number" min="0" placeholder="min" style="margin:0;text-align:center" oninput="onRunInputChange()">
          <span style="font-size:18px;font-weight:700;color:var(--muted)">:</span>
          <input class="modal-input" id="pr-pace-s" type="number" min="0" max="59" placeholder="sec" style="margin:0;text-align:center" oninput="onRunInputChange()">
          <span style="font-size:11px;color:var(--muted);font-weight:700">/km</span>
        </div>
      </div>
      <div id="run-preview" style="font-size:12px;color:var(--muted);margin-bottom:12px;min-height:18px"></div>`;
  } else if(mode==='watt'){
    wrap.innerHTML=`<div class="modal-sub">Puissance moyenne (watts)</div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px">
        <input class="modal-input" id="pr-watt" type="number" min="0" step="1" placeholder="ex: 285" style="margin:0">
        <span style="font-size:11px;color:var(--muted);font-weight:700">W</span>
      </div>`;
  } else {
    wrap.innerHTML=`<div class="modal-sub" id="modal-mv-unit">Valeur en ${currentModalMovement?.unit||''}</div>
      <input class="modal-input" id="modal-pr-val" type="number" step="0.5" min="0" placeholder="0">`;
  }
}
function readPRValue(){
  // Retourne {value:number, displayText:string} ou null si invalide
  const mode=getPRMode();
  if(mode==='time'){
    const h=parseInt(document.getElementById('pr-h')?.value)||0;
    const m=parseInt(document.getElementById('pr-m')?.value)||0;
    const s=parseInt(document.getElementById('pr-s')?.value)||0;
    const total=h*3600+m*60+s;
    if(total<=0)return null;
    return {value:total};
  }
  if(mode==='rounds'){
    const r=parseInt(document.getElementById('pr-rounds')?.value)||0;
    const reps=parseInt(document.getElementById('pr-reps')?.value)||0;
    if(r<=0&&reps<=0)return null;
    return {value:r*1000+reps};
  }
  if(mode==='run'){
    const kmh=_readRunAsKmh();
    if(!kmh||kmh<=0)return null;
    return {value:kmh};
  }
  if(mode==='watt'){
    const w=parseFloat(document.getElementById('pr-watt')?.value)||0;
    if(w<=0)return null;
    return {value:w};
  }
  const v=parseFloat(document.getElementById('modal-pr-val')?.value);
  if(!v||v<=0)return null;
  return {value:v};
}
function setPRValue(value){
  const mode=getPRMode();
  if(mode==='time'){
    const v=parseFloat(value)||0;
    const h=Math.floor(v/3600);
    const m=Math.floor((v%3600)/60);
    const s=Math.floor(v%60);
    const hEl=document.getElementById('pr-h');if(hEl)hEl.value=h||'';
    const mEl=document.getElementById('pr-m');if(mEl)mEl.value=m||'';
    const sEl=document.getElementById('pr-s');if(sEl)sEl.value=s||'';
  } else if(mode==='rounds'){
    const v=parseInt(value)||0;
    const r=Math.floor(v/1000);
    const reps=v%1000;
    const rEl=document.getElementById('pr-rounds');if(rEl)rEl.value=r||'';
    const repsEl=document.getElementById('pr-reps');if(repsEl)repsEl.value=reps||'';
  } else if(mode==='run'){
    // value stocké en km/h
    const kmh=parseFloat(value)||0;
    const kmhEl=document.getElementById('pr-kmh');if(kmhEl)kmhEl.value=kmh||'';
    if(kmh>0){
      const secPerKm=3600/kmh;
      const m=Math.floor(secPerKm/60);
      const s=Math.round(secPerKm%60);
      const pmEl=document.getElementById('pr-pace-m');if(pmEl)pmEl.value=m||'';
      const psEl=document.getElementById('pr-pace-s');if(psEl)psEl.value=s||'';
    }
    onRunInputChange();
  } else if(mode==='watt'){
    const el=document.getElementById('pr-watt');if(el)el.value=value||'';
  } else {
    const el=document.getElementById('modal-pr-val');if(el)el.value=value||'';
  }
}
function formatPRValue(value,mode){
  const v=parseFloat(value)||0;
  if(mode==='time'){
    const h=Math.floor(v/3600);
    const m=Math.floor((v%3600)/60);
    const s=Math.floor(v%60);
    if(h>0)return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    return `${m}:${String(s).padStart(2,'0')}`;
  }
  if(mode==='rounds'){
    const r=Math.floor(v/1000);
    const reps=v%1000;
    return `${r} + ${reps}`;
  }
  if(mode==='run'){
    // v en km/h
    const secPerKm=v>0?3600/v:0;
    const m=Math.floor(secPerKm/60);
    const s=Math.round(secPerKm%60);
    return `${v.toFixed(1)} km/h · ${m}:${String(s).padStart(2,'0')}/km`;
  }
  if(mode==='watt'){
    return `${Math.round(v)} W`;
  }
  return String(value);
}

function _readRunAsKmh(){
  // Lit l'onglet actif et retourne la vitesse en km/h
  const tab=document.querySelector('.run-tab.active')?.dataset.runtab||'kmh';
  if(tab==='kmh'){
    return parseFloat(document.getElementById('pr-kmh')?.value)||0;
  }
  if(tab==='pace'){
    const m=parseInt(document.getElementById('pr-pace-m')?.value)||0;
    const s=parseInt(document.getElementById('pr-pace-s')?.value)||0;
    const totalSec=m*60+s;
    if(totalSec<=0)return 0;
    return 3600/totalSec;
  }
  if(tab==='dt'){
    const km=parseFloat(document.getElementById('pr-dt-km')?.value)||0;
    const m=parseInt(document.getElementById('pr-dt-m')?.value)||0;
    const s=parseInt(document.getElementById('pr-dt-s')?.value)||0;
    const totalSec=m*60+s;
    if(km<=0||totalSec<=0)return 0;
    return km/(totalSec/3600);
  }
  return 0;
}
function switchRunTab(tab){
  document.querySelectorAll('.run-tab').forEach(b=>{
    const active=b.dataset.runtab===tab;
    b.classList.toggle('active',active);
    if(active){
      b.style.background='color-mix(in srgb,var(--accent) 15%,transparent)';
      b.style.borderColor='color-mix(in srgb,var(--accent) 40%,transparent)';
      b.style.color='var(--accent)';
    } else {
      b.style.background='transparent';
      b.style.borderColor='var(--border2)';
      b.style.color='var(--muted)';
    }
  });
  ['kmh','pace','dt'].forEach(k=>{
    const el=document.getElementById('run-input-'+k);
    if(el)el.style.display=(k===tab?'':'none');
  });
  onRunInputChange();
}
function onRunInputChange(){
  const kmh=_readRunAsKmh();
  const prev=document.getElementById('run-preview');
  if(!prev)return;
  if(kmh<=0){prev.textContent='';return;}
  const secPerKm=3600/kmh;
  const m=Math.floor(secPerKm/60);
  const s=Math.round(secPerKm%60);
  prev.innerHTML=`<span style="color:var(--accent);font-weight:700">${kmh.toFixed(1)} km/h</span> · ${m}:${String(s).padStart(2,'0')}/km`;
}
function onRunDistChange(){
  const m=parseFloat(document.getElementById('pr-rd-m')?.value)||0;
  const prev=document.getElementById('run-dist-preview');
  if(!prev)return;
  if(m<=0){prev.textContent='';return;}
  // Calcul vitesse moyenne d'après format
  const fmt=getSelectedFormat()||'';
  const minMatch=fmt.match(/(\d+)\s*min/i);
  const dur=minMatch?parseInt(minMatch[1]):(fmt.toLowerCase().includes('cooper')?12:0);
  if(dur<=0){prev.innerHTML=`<span style="color:var(--accent);font-weight:700">${m>=1000?(m/1000).toFixed(2)+' km':m+' m'}</span>`;return;}
  const kmh=(m/1000)/(dur/60);
  const secPerKm=kmh>0?3600/kmh:0;
  const pm=Math.floor(secPerKm/60);
  const ps=Math.round(secPerKm%60);
  prev.innerHTML=`<span style="color:var(--accent);font-weight:700">${m>=1000?(m/1000).toFixed(2)+' km':m+' m'}</span> · ${kmh.toFixed(1)} km/h · ${pm}:${String(ps).padStart(2,'0')}/km`;
}

function getSelectedFormat(){
  const active=document.querySelector('#modal-pr-format .format-btn.active');
  return active?active.dataset.format:null;
}

function renderPRHistory(movementId){
  const histEl=document.getElementById('modal-history');
  if(!histEl)return;
  // Historique du format sélectionné uniquement — la courbe au-dessus montre le même jeu de PR
  const selFmt=getSelectedFormat();
  const entries=prsForFormat(movementId,selFmt)
    .slice().sort((a,b)=>String(b.recorded_at||'').localeCompare(String(a.recorded_at||'')));
  if(entries.length===0){histEl.innerHTML='';return;}

  let html='<div class="pr-hist-title">Historique'+(selFmt?' · '+selFmt:'')+'</div>';
  {
    const mode=getPRModeFor(currentModalMovement,selFmt);
    // Pour time, le PR est le MIN; sinon le MAX
    const best=mode==='time'?Math.min(...entries.map(p=>p.value)):Math.max(...entries.map(p=>p.value));
    const unitLabel=(mode==='number')?' '+(currentModalMovement.unit||''):'';
    html+=entries.slice(0,8).map(p=>{
      const noteEsc=p.note?String(p.note).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\n/g,'\\n'):'';
      const noteHtml=p.note?String(p.note).replace(/</g,'&lt;').replace(/>/g,'&gt;'):'';
      return `
      <div class="pr-hist-item" style="flex-direction:column;align-items:stretch;gap:6px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div style="display:flex;align-items:center;gap:8px">
            <span class="pr-hist-val">${mode==='number'?p.value:formatPRValue(p.value,mode)}${unitLabel}</span>
            ${p.value===best?'<span class="pr-hist-new">PR</span>':''}
            ${p.is_coach_estimate?'<span class="pr-est-badge">charge de travail</span>':''}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="pr-hist-date">${formatDate(p.recorded_at)}</span>
            <button onclick="editPR('${p.id}','${p.value}','${p.recorded_at}','${p.format||''}','${noteEsc}')" style="background:rgba(71,200,255,.1);border:1px solid rgba(71,200,255,.3);color:var(--blue);border-radius:5px;padding:2px 7px;font-size:11px;cursor:pointer">✏️</button>
            <button onclick="deletePR('${p.id}')" style="background:rgba(255,68,68,.1);border:1px solid rgba(255,68,68,.3);color:var(--red);border-radius:5px;padding:2px 7px;font-size:11px;cursor:pointer">✕</button>
          </div>
        </div>
        ${p.note?`<div style="font-size:12px;line-height:1.5;color:#bbb;background:rgba(255,255,255,.03);border-left:2px solid var(--accent);padding:6px 10px;border-radius:4px;white-space:pre-wrap">${noteHtml}</div>`:''}
      </div>`;}).join('');
  }
  histEl.innerHTML=html;
}

function closePRModal(){document.getElementById('pr-modal').classList.remove('open');currentModalMovement=null;editingPRId=null;}

let editingPRId=null;
function editPR(id,value,date,format,note){
  editingPRId=id;
  // Sélectionner le bon format AVANT de re-render l'input area
  if(format){
    document.querySelectorAll('#modal-pr-format .format-btn').forEach(b=>{
      b.classList.toggle('active',b.dataset.format===format);
    });
  }
  togglePRForm(true);
  renderPRInputArea();
  setPRValue(value);
  document.getElementById('modal-pr-date').value=date;
  const noteEl=document.getElementById('modal-pr-note');if(noteEl)noteEl.value=note||'';
  document.querySelector('.btn-modal-save').textContent='💾 Modifier';
}
async function deletePR(id){
  const {error}=await sb.from('athlete_prs').delete().eq('id',id);
  if(error){showToast('❌ '+error.message);return;}
  showToast('🗑 PR supprimé');
  await loadMyPRs();
  if(currentModalMovement){renderPRAnalysis();renderPRHistory(currentModalMovement.id);}
}
async function savePR(){
  if(!currentModalMovement)return;
  const date=document.getElementById('modal-pr-date').value;
  const format=getSelectedFormat();
  const r=readPRValue();
  if(!r){showToast('⚠️ Entre une valeur valide');return;}
  const val=r.value;

  const noteEl=document.getElementById('modal-pr-note');
  const note=noteEl?(noteEl.value.trim()||null):null;
  if(editingPRId){
    const {error}=await sb.from('athlete_prs').update({value:val,recorded_at:date,format:format||null,note}).eq('id',editingPRId);
    if(error){showToast('❌ '+error.message);return;}
    showToast('✅ PR modifié !');
    editingPRId=null;
    document.querySelector('.btn-modal-save').textContent='Enregistrer';
  } else {
    // Lire le meilleur PR AVANT insertion pour détecter un nouveau record
    const _movId=currentModalMovement.id;
    const _oldBest=(myPRs[_movId]||[]).reduce((m,p)=>Math.max(m,p.value),-Infinity);
    const {error}=await sb.from('athlete_prs').insert({athlete_id:currentUser.id,movement_id:currentModalMovement.id,value:val,recorded_at:date,format:format||null,note});
    if(error){showToast('❌ '+error.message);return;}
    showToast('🏆 PR enregistré !');
    // Confettis si nouveau record absolu
    await loadMyPRs();
    const _newBest=(myPRs[_movId]||[]).reduce((m,p)=>Math.max(m,p.value),-Infinity);
    if(_newBest>_oldBest&&typeof triggerPRCelebration==='function'){
      let _disp=String(_newBest);
      try{const _fmt=document.querySelector('.pr-format-btn.active')?.dataset?.fmt||null;const _mode=getPRModeFor(currentModalMovement,_fmt);_disp=_mode==='number'?_newBest+'':formatPRValue(_newBest,_mode);}catch(e){}
      triggerPRCelebration(currentModalMovement.name,_disp);
    }
    // Vérifier badges auto
    if(typeof checkAutoBadges==='function')setTimeout(checkAutoBadges,1500);
    renderPRInputArea();
    if(noteEl)noteEl.value='';
    renderPRAnalysis();
    renderPRHistory(currentModalMovement.id);
    return;
  }
  if(noteEl)noteEl.value='';
  renderPRInputArea();
  await loadMyPRs();
  renderPRAnalysis();
  renderPRHistory(currentModalMovement.id);
}
function buildMiniChart(prs){
  if(prs.length<2)return'';
  const vals=prs.map(p=>p.value);const min=Math.min(...vals);const max=Math.max(...vals);const range=max-min||1;
  const w=280,h=60,pad=8;
  const pts=vals.map((v,i)=>`${pad+(i/(vals.length-1))*(w-pad*2)},${h-pad-((v-min)/range)*(h-pad*2)}`).join(' ');
  return`<div class="mini-chart"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${vals.map((v,i)=>{const x=pad+(i/(vals.length-1))*(w-pad*2);const y=h-pad-((v-min)/range)*(h-pad*2);return`<circle cx="${x}" cy="${y}" r="3" fill="var(--accent)"/>`;}).join('')}</svg></div>`;
}

// BENCHMARKS
async function loadBenchmarks(){const {data}=await sb.from('benchmarks').select('*').order('category,name');benchmarks=data||[];}
let myBenchScores={};
async function loadMyBenchScores(){
  if(!currentUser)return;
  const {data}=await sb.from('benchmark_scores').select('*').eq('athlete_id',currentUser.id).order('recorded_at',{ascending:false});
  myBenchScores={};
  (data||[]).forEach(s=>{if(!myBenchScores[s.benchmark_id])myBenchScores[s.benchmark_id]=[];myBenchScores[s.benchmark_id].push(s);});
  renderAll();
}
function openBenchModal(benchmarkId){
  currentBenchmark=benchmarks.find(b=>b.id===benchmarkId);if(!currentBenchmark)return;
  document.getElementById('bmodal-name').textContent=currentBenchmark.name;
  document.getElementById('bmodal-desc').textContent=currentBenchmark.description||'';
  document.getElementById('bmodal-content').textContent=currentBenchmark.content||'';
  document.getElementById('bmodal-score-val').value='';
  document.getElementById('bmodal-date').value=new Date().toISOString().split('T')[0];
  document.getElementById('bmodal-score-hint').textContent=SCORE_HINTS[currentBenchmark.score_type]||'';
  document.querySelector('#bench-modal .level-btn.active')?.classList.remove('active');
  document.querySelector('#bench-modal .level-btn.rx')?.classList.add('active');
  currentBLevel='rx';
  const scores=myBenchScores[benchmarkId]||[];
  const histEl=document.getElementById('bmodal-history');
  if(scores.length>0){histEl.innerHTML=`<div class="pr-hist-title">Mon historique</div>`+scores.slice(0,3).map(s=>`<div class="pr-hist-item"><span class="pr-hist-val">${escapeHtml(s.score_text||s.score_value)}</span> <span class="level-badge lbadge-${s.level}">${LEVEL_LABELS[s.level]}</span><span class="pr-hist-date">${formatDate(s.recorded_at)}</span></div>`).join('');}
  else{histEl.innerHTML='';}
  loadBenchLeaderboard(benchmarkId);
  document.getElementById('bench-modal').classList.add('open');
}
function closeBenchModal(){document.getElementById('bench-modal').classList.remove('open');currentBenchmark=null;}
function selectBLevel(level,btn){
  currentBLevel=level;
  document.querySelectorAll('#bench-modal .level-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
}
async function saveBenchScore(){
  if(!currentBenchmark)return;
  const val=document.getElementById('bmodal-score-val').value.trim();
  const date=document.getElementById('bmodal-date').value;
  if(!val){showToast('⚠️ Entre ton score');return;}
  const numVal=parseFloat(val.replace(':',''))||0;
  const {error}=await sb.from('benchmark_scores').insert({benchmark_id:currentBenchmark.id,athlete_id:currentUser.id,level:currentBLevel,score_value:numVal,score_text:val,recorded_at:date});
  if(error){showToast('❌ '+error.message);return;}
  showToast('🏆 Score enregistré !');closeBenchModal();await loadMyBenchScores();
}
async function loadBenchLeaderboard(benchmarkId){
  const {data}=await sb.from('benchmark_scores').select('*,profiles:member_cards(full_name,avatar_url)').eq('benchmark_id',benchmarkId).order('level').order('score_value',{ascending:false});
  const el=document.getElementById('bmodal-leaderboard');
  if(!data||data.length===0){el.innerHTML='';return;}
  const levelOrder={rx:0,intermediate:1,scaled:2,foundation:3};
  const sorted=[...data].sort((a,b)=>levelOrder[a.level]-levelOrder[b.level]||(b.score_value-a.score_value));
  el.innerHTML=`<div class="pr-hist-title">Leaderboard</div>`+sorted.slice(0,10).map((s,i)=>`<div class="pr-hist-item">
    <div style="display:flex;align-items:center;gap:8px"><span style="font-family:'Bebas Neue';font-size:16px;color:var(--muted)">${i+1}</span>${avatarHtml(s.profiles)}<span style="font-size:13px;font-weight:600">${escapeHtml(s.profiles?.full_name||'Athlète')}</span><span class="level-badge lbadge-${s.level}">${LEVEL_LABELS[s.level]}</span></div>
    <span class="pr-hist-val" style="font-size:16px">${escapeHtml(s.score_text||s.score_value)}</span>
  </div>`).join('');
}

// STATS WOD : niveaux pratiqués + podiums (classement mixte des blocs WOD)
function wodStatsHTML(d){
  if(!d||!d.wods)return '<div class="ws"><div class="ws-empty">Aucun WOD enregistré pour l\'instant.</div></div>';
  const pct=n=>Math.round(n/d.wods*100);
  const L=[['rx','RX',d.rx,'#f0f0f0'],['inter','Inter',d.inter,'#ff7a7a'],['scaled','Scaled',d.scaled,'#7ad6ff'],['found','Fond.',d.found,'#c847ff']];
  return `<div class="ws">
    <div class="ws-head"><span>Niveau des WODs</span><b>${d.wods} WOD${d.wods>1?'s':''}</b></div>
    <div class="ws-bar">${L.map(([k,l,n,c])=>n?`<i style="flex:${n};background:${c}" title="${l} : ${n}"></i>`:'').join('')}</div>
    <div class="ws-leg">${L.map(([k,l,n,c])=>`<span><i style="background:${c}"></i>${l} <b>${pct(n)} %</b></span>`).join('')}</div>
    <div class="ws-pods">
      <div><b>${d.podiums}</b><span>podium${d.podiums>1?'s':''}</span></div>
      <div><b>${pct(d.podiums)} %</b><span>des WODs sur le podium</span></div>
      <div><b>${d.wins}</b><span>victoire${d.wins>1?'s':''}</span></div>
    </div></div>`;
}
async function loadWodStatsInto(el,athleteId){
  if(!el||!athleteId)return;
  try{const {data}=await sb.rpc('athlete_wod_stats',{p_athlete:athleteId});el.innerHTML=data?wodStatsHTML(data):'';}
  catch(e){el.innerHTML='';}
}
window.loadWodStatsInto=loadWodStatsInto;
(function(){if(document.getElementById('ws-css'))return;const st=document.createElement('style');st.id='ws-css';st.textContent=`
  .ws{margin-top:12px;padding:12px;border:1px solid var(--border);border-radius:14px;background:var(--card2)}
  .ws-head{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:8px;margin-bottom:10px;border-bottom:1px dashed var(--border2)}
  .ws-head span{font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted)}
  .ws-head b{font-size:13px;color:var(--text)}
  .ws-bar{display:flex;height:12px;border-radius:6px;overflow:hidden;background:var(--dark)}
  .ws-bar i{display:block;height:100%}
  .ws-leg{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;font-size:11px;color:var(--muted)}
  .ws-leg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
  .ws-leg b{color:var(--text)}
  .ws-pods{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:12px}
  .ws-pods div{border:1px solid var(--border);border-radius:10px;padding:8px 4px;text-align:center}
  .ws-pods b{display:block;font-family:'Bebas Neue',sans-serif;font-size:22px;letter-spacing:1px;color:var(--accent)}
  .ws-pods span{font-size:10px;color:var(--muted)}
  .ws-empty{font-size:12px;color:var(--muted)}`;document.head.appendChild(st);})();

// PROFIL STATS
async function loadProfilStats(){
  if(!currentUser)return;
  const [prs,scores,bench]=await Promise.all([
    sb.from('athlete_prs').select('id',{count:'exact'}).eq('athlete_id',currentUser.id),
    sb.from('wod_scores').select('id',{count:'exact'}).eq('athlete_id',currentUser.id),
    sb.from('benchmark_scores').select('id',{count:'exact'}).eq('athlete_id',currentUser.id)
  ]);
  document.getElementById('stat-pr').textContent=prs.count||0;
  document.getElementById('stat-wod').textContent=scores.count||0;
  document.getElementById('stat-bench').textContent=bench.count||0;
  const stats=document.querySelector('#page-profil .profil-stats');
  if(stats){
    let box=document.getElementById('pf-wodstats');
    if(!box){box=document.createElement('div');box.id='pf-wodstats';stats.insertAdjacentElement('afterend',box);}
    loadWodStatsInto(box,currentUser.id);
  }
}

