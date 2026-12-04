/* Fictional IPS company review: real visible forms, explicit manual start,
 * one continuous review option and separate, non-authoritative feedback. */
import {createTourContext} from './academic-tour-core.js';
import {chapters,createChapterStages,createCompleteReviewPlan} from './academic-tour-chapters.js';
(async()=>{
 let gateData;
 try{
  const [a,b]=await Promise.all(['/api/review/roles','/api/health']
   .map(url=>fetch(url,{cache:'no-store',signal:AbortSignal.timeout(21000)})));
  if(!a.ok||!b.ok)return;
  gateData=await a.json();
  const health=await b.json();
  gateData.sourceCommit=health.sourceCommit||null;
  if(!gateData.fictionalOnly||health.environment!=='ISOLATED_ACADEMIC_REVIEW'||health.payments!=='integration-pending')return;
 }catch{return}
 const dock=document.createElement('section');dock.id='ips-company-tour';dock.classList.add('collapsed');
 dock.setAttribute('aria-label','IPS Academic Services actual manual-start company tour');
 dock.innerHTML='<header><h2>IPS ACADEMIC SERVICES · COMPANY TOUR</h2>'+
 '<button data-tour-control="collapse" aria-label="Collapse or expand company tour">Tour ▴</button></header>'+
 '<p class="tiny">Manual start · Real workspaces · Fictional records only</p>'+
 '<div id="ips-tour-state" class="state" role="status">IDLE</div>'+
 '<div class="journey-details"><button class="primary" data-tour-control="full">▶ START FULL TOUR</button>'+
 '<label for="ips-tour-pace">Playback pace</label><select id="ips-tour-pace"><option value="normal">Normal</option><option value="fast">Fast · same workflow checks</option></select>'+
 '<label for="ips-tour-select">Choose a demo chapter</label>'+
 '<select id="ips-tour-select">'+chapters.map(c=>'<option value="'+c.id+'">'+c.label+'</option>').join('')+'</select>'+
 '<button data-tour-control="start">▶ START CHAPTER</button>'+
 '<p id="ips-tour-scope" class="tiny"></p><p id="ips-tour-suite" class="tiny"></p>'+
 '<div id="ips-tour-chapter" class="chapter" aria-live="polite"></div>'+
 '<div><button data-tour-control="pause">Pause</button><button data-tour-control="resume">Resume</button>'+
 '<button data-tour-control="stop">Stop</button><button data-tour-control="restart">Restart</button>'+
 '<button data-tour-control="previous">Previous result</button><button data-tour-control="next">Next result</button></div>'+
 '<p id="ips-tour-count" class="tiny"></p>'+
 '<details><summary>Completed steps</summary><div id="ips-tour-history" class="history"></div></details>'+
 '<button data-tour-control="export">Export source-bound results</button>'+
 '<div id="ips-tour-decision" hidden><p>Record your assessment of this fictional sequence. This is not protected company acceptance or publishing approval.</p>'+
 '<button data-tour-control="accept-demo">Accept demo sequence</button><button data-tour-control="reject-demo">Flag changes needed</button>'+
 '<p id="ips-tour-decision-result" aria-live="polite"></p></div><p id="ips-tour-previous-feedback" class="tiny"></p>'+
 '<p class="tiny">Previous does not undo a business action. Restart makes fresh fictional records. No real payment or provider receipt is claimed.</p></div>';
 document.body.append(dock);
 const el=id=>dock.querySelector('#'+id),button=act=>dock.querySelector('button[data-tour-control="'+act+'"]');
 const chapterSelect=el('ips-tour-select'),paceSelect=el('ips-tour-pace'),finished=new Map();
 const storageKey='ips-2026-public-demo-review:'+gateData.sourceCommit;
 let activeRun=false,fullRun=false,reviewDecision=null,fastPlayback=false;
 let activeChapter=chapters[0].id,mode='IDLE',stopped=false,paused=false,oneStep=false,accelerate=false;
 let current=-1,view=-1,results=[],ctx=null,stages=[],runId='',failure='';
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const control={visibleDelay:()=>fastPlayback?50:fullRun?620:220,gate:async()=>{
  if(stopped)throw Error('TOUR_STOPPED_BY_USER');
  while(paused){if(stopped)throw Error('TOUR_STOPPED_BY_USER');await sleep(140)}
  if(stopped)throw Error('TOUR_STOPPED_BY_USER');
 }};
 const render=()=>{
  chapterSelect.disabled=activeRun;paceSelect.disabled=activeRun;
  if(activeRun&&!fullRun)chapterSelect.value=activeChapter;
  dock.classList.toggle('running',activeRun);
  const selected=chapters.find(c=>c.id===chapterSelect.value)||chapters[0];
  el('ips-tour-scope').textContent=fullRun?'Continuous fictional review; no live providers, payments or production changes.':selected.summary;
  el('ips-tour-suite').textContent=finished.size+'/'+chapters.length+' available chapters completed here. These chapters do not cover the whole company register.';
  el('ips-tour-state').textContent=mode+(failure?' · '+failure:'');
  const item=view>=0?results[view]:stages[current];
  el('ips-tour-chapter').textContent=item?(fullRun?item.chapter+': ':'')+item.label+
    (view>=0?' · '+item.status:''):'Nothing runs automatically. Start the sequence or choose a chapter.';
  el('ips-tour-count').textContent=results.filter(x=>x.status==='PASS').length+
   '/'+stages.length+' actual stages passed; payment remains deferred';
  el('ips-tour-history').replaceChildren(...results.map((r,i)=>{
   const div=document.createElement('div');div.className=r.status.toLowerCase();
   div.textContent=String(i+1).padStart(2,'0')+' '+r.status+' · '+r.label;return div;
  }));
  const finalFeedback=fullRun&&mode==='COMPLETE'&&!activeRun;
  el('ips-tour-decision').hidden=!finalFeedback;
  el('ips-tour-decision-result').textContent=reviewDecision?
   (reviewDecision.value==='accept_demo'?'Demo sequence accepted.':'Changes flagged.')+' Saved in this browser; included in the exported evidence.':'';
  let prior;try{prior=JSON.parse(localStorage.getItem(storageKey)||'null')}catch{}
  el('ips-tour-previous-feedback').textContent=!activeRun&&!finalFeedback&&prior?
   'Earlier review feedback on this build: '+(prior.value==='accept_demo'?'demo accepted':'changes needed')+'.':'';
  const launchAllowed=!activeRun&&document.getElementById('app')?.dataset.ipsBusy!=='true';
  const enabled={full:launchAllowed,start:launchAllowed&&mode==='IDLE',
   'accept-demo':finalFeedback&&!reviewDecision,'reject-demo':finalFeedback&&!reviewDecision,
   pause:mode==='RUNNING',resume:mode==='PAUSED',stop:mode==='RUNNING'||mode==='PAUSED',
   restart:launchAllowed&&['COMPLETE','FAILED','STOPPED'].includes(mode),
   previous:view>0,next:mode==='PAUSED'||view<results.length-1,export:results.length>0};
  for(const key of Object.keys(enabled))button(key).disabled=!enabled[key];
 };
 const hold=async()=>{
  for(let n=0;n<(fastPlayback?1:fullRun?19:9);n++){
   await control.gate();
   if(accelerate){accelerate=false;break}
   await sleep(220);
  }
 };
 const info=(stage,i)=>({step:i+1,chapterId:stage.chapterId,chapter:stage.chapter,chapterStep:stage.chapterStep,
  label:stage.label,actor:stage.actor});
 const start=async(runAll=false)=>{
  if(activeRun||document.getElementById('app')?.dataset.ipsBusy==='true')return;
  activeRun=true;
  try{
   fullRun=runAll;fastPlayback=paceSelect.value==='fast';activeChapter=runAll?'full':chapterSelect.value;reviewDecision=null;
   mode='RUNNING';stopped=false;paused=false;oneStep=false;accelerate=false;
   results=[];failure='';current=-1;view=-1;
   runId='IPS-ACADEMIC-TOUR-'+Date.now().toString(36).toUpperCase()+'-'+crypto.randomUUID().slice(0,8).toUpperCase();
   const createContext=()=>createTourContext(gateData.roles,control);
   if(runAll){
    finished.clear();stages=createCompleteReviewPlan(createContext,gateData.roles);
    const end=createContext();
    stages.push({chapterId:'home-recovery',chapter:'Return to public IPS',chapterStep:1,chapterTotal:1,
     label:'Sign out of the last fictional account and return to normal IPS Home',actor:'Public Visitor',ctx:end,run:async()=>{
      await end.click('#app button[data-action="logout"]');
      await end.wait(()=>document.querySelector('#app main.public-site .hero')&&!document.querySelector('#app .workspace'),
       18000,'usable signed-out IPS Home');
      const session=await fetch('/api/session',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(session.status!==401)throw Error('The previous employee session was not cleared');
     }});
   }else{
    const c=createContext();const chapter=chapters.find(x=>x.id===activeChapter);
    const single=createChapterStages(activeChapter,c,gateData.roles);
    stages=single.map((s,i)=>({...s,ctx:c,chapterId:activeChapter,chapter:chapter.label,chapterStep:i+1,chapterTotal:single.length}));
   }
   render();
   for(let i=0;i<stages.length;i++){
    const stage=stages[i],identity=info(stage,i);
    try{
     await control.gate();current=i;view=-1;ctx=stage.ctx;render();
     const started=Date.now();
     await stage.run();await control.gate();
     results.push({...identity,status:'PASS',
      at:new Date().toISOString(),durationMs:Date.now()-started,
      quoteId:ctx.quoteId||null,commissionId:ctx.commissionId||null,supportId:ctx.supportId||null,workforceId:ctx.workforceId||null,
      applicantId:ctx.applicantId||null,financeDisputeId:ctx.financeDisputeId||null,witnessedScenarioAspects:stage.witnesses||[]});
     if(stage.chapterStep===stage.chapterTotal&&stage.chapterId!=='home-recovery')
      finished.set(stage.chapterId,{chapterId:stage.chapterId,runId,passed:stage.chapterTotal});
     view=results.length-1;render();
     if(oneStep){paused=true;oneStep=false;mode='PAUSED';render()}
     await hold();
    }catch(error){
     if(stopped||String(error?.message).includes('TOUR_STOPPED_BY_USER')){
      if(!results.some(r=>r.step===i+1))results.push({...identity,status:'BLOCKED',reason:'Stopped before confirmation',at:new Date().toISOString()});
      mode='STOPPING';render();return;
     }
     failure=String(error?.message||error).slice(0,320);
     results.push({...identity,status:'FAIL',at:new Date().toISOString(),error:failure});
     view=results.length-1;mode='FAILED';render();return;
    }
   }
   mode='COMPLETE';render();
  }catch(error){failure=String(error?.message||error).slice(0,320);mode='FAILED';render()}
  finally{
   for(let settle=0;settle<90&&document.getElementById('app')?.dataset.ipsBusy==='true';settle++)await sleep(140);
   if(stopped)mode='STOPPED';activeRun=false;render();
  }
 };
 const exportResults=()=>{
  const evidence={product:'IPS Academic Services',runId,manualStart:true,chapterId:activeChapter,fullAvailableSequence:fullRun,playbackPace:fastPlayback?'fast':'normal',
   unverifiedBrowserDemoFeedback:reviewDecision,companyOwnerAccepted:false,
   completedChapters:[...finished.values()],
   environment:'ISOLATED_ACADEMIC_REVIEW',sourceCommit:gateData.sourceCommit||null,realApplicationForms:true,
   authenticatedRoleHandoffs:true,actualPaymentsVerified:false,fictionalCommissioningOnly:true,
   realResendVerified:false,realTelegramVerified:false,entire409ScenarioRegisterAccepted:false,
   status:mode,quoteId:ctx?.quoteId||null,commissionId:ctx?.commissionId||null,supportId:ctx?.supportId||null,workforceId:ctx?.workforceId||null,applicantId:ctx?.applicantId||null,
   financeDisputeId:ctx?.financeDisputeId||null,passed:results.filter(x=>x.status==='PASS').length,totalStages:stages.length,
   results:[...results,...stages.slice(results.length).map((s,i)=>({...info(s,results.length+i),status:'NOT TESTED'}))],generatedAt:new Date().toISOString()};
  const url=URL.createObjectURL(new Blob([JSON.stringify(evidence,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=runId+'-evidence.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 };
 chapterSelect.addEventListener('change',()=>{
  if(activeRun){if(!fullRun)chapterSelect.value=activeChapter;return}
  fullRun=false;reviewDecision=null;mode='IDLE';current=-1;view=-1;stages=[];results=[];failure='';ctx=null;render();
 });
 const toggle=()=>{
  const collapsed=dock.classList.toggle('collapsed');document.body.classList.toggle('ips-tour-expanded',!collapsed);render();
 };
 document.addEventListener('ips-academic-tour-toggle',toggle);
 dock.addEventListener('click',e=>{
  const b=e.target.closest('button[data-tour-control]');if(!b||!e.isTrusted)return;
  const act=b.dataset.tourControl;
  if(act==='collapse'){toggle();return}
  if(act==='full'&&!activeRun){void start(true);return}
  if(act==='start'&&mode==='IDLE'){void start(false);return}
  if(fullRun&&mode==='COMPLETE'&&!activeRun&&!reviewDecision&&['accept-demo','reject-demo'].includes(act)){
   const record={value:act==='accept-demo'?'accept_demo':'changes_needed',runId,sourceCommit:gateData.sourceCommit,
    recordedAt:new Date().toISOString(),verifiedOwner:false,companyAccepted:false};
   try{localStorage.setItem(storageKey,JSON.stringify(record));reviewDecision=record;render()}
   catch{el('ips-tour-decision-result').textContent='The browser could not save this decision. No outcome was recorded.'}
   return;
  }
  if(act==='pause'&&mode==='RUNNING'){paused=true;mode='PAUSED';render();return}
  if(act==='resume'&&mode==='PAUSED'){paused=false;mode='RUNNING';render();return}
  if(act==='stop'&&(mode==='RUNNING'||mode==='PAUSED')){
   stopped=true;paused=false;mode='STOPPING';render();return;
  }
  if(act==='restart'&&!activeRun&&['COMPLETE','FAILED','STOPPED'].includes(mode)){void start(fullRun);return}
  if(act==='previous'&&view>0){view--;render();return}
  if(act==='next'){
   if(view<results.length-1)view++;
   else if(mode==='PAUSED'){paused=false;oneStep=true;accelerate=true;mode='RUNNING'}
   render();return;
  }
  if(act==='export'&&results.length)exportResults();
 });
 render();
})();
