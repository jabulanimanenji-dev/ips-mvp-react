/* IPS Academic Services: in-product, manual-start, connected company journey.
 * Available only on the fictional review; nothing runs without owner Start.
 */
import {createTourContext} from './academic-tour-core.js';
import {chapters,createChapterStages} from './academic-tour-chapters.js';
(async()=>{
 let gateData;
 try{
  const [a,b]=await Promise.all([
   fetch('/api/review/roles',{cache:'no-store'}),
   fetch('/api/health',{cache:'no-store'})
  ]);
  if(!a.ok||!b.ok)return;
  gateData=await a.json();
  const health=await b.json();
  gateData.sourceCommit=health.sourceCommit||null;
  if(!gateData.fictionalOnly||health.environment!=='ISOLATED_ACADEMIC_REVIEW'||
    health.payments!=='integration-pending')return;
 }catch{return}

 const dock=document.createElement('section');dock.id='ips-company-tour';dock.classList.add('collapsed');
 dock.setAttribute('aria-label','IPS Academic Services actual manual-start company tour');
 dock.innerHTML='<header><h2>IPS ACADEMIC SERVICES · COMPANY TOUR</h2>'+
 '<button data-tour-control="collapse" aria-label="Collapse or expand company tour">Tour ▴</button></header>'+
 '<p class="tiny">Manual start · Real company workspaces · Fictional test identities, no real payments or external messages</p>'+
 '<div id="ips-tour-state" class="state" role="status">IDLE — not started</div>'+
 '<div class="journey-details"><label for="ips-tour-select">Choose a demo chapter</label>'+
 '<select id="ips-tour-select">'+chapters.map(c=>'<option value="'+c.id+'">'+c.label+'</option>').join('')+'</select>'+
 '<p id="ips-tour-scope" class="tiny"></p><p id="ips-tour-suite" class="tiny"></p>'+
 '<div id="ips-tour-chapter" class="chapter">Press Start chapter. Nothing runs automatically.</div>'+
 '<div><button class="primary" data-tour-control="start">▶ START CHAPTER</button>'+
 '<button data-tour-control="pause">Pause</button><button data-tour-control="resume">Resume</button>'+
 '<button data-tour-control="stop">Stop</button><button data-tour-control="restart">Restart</button>'+
 '<button data-tour-control="previous">Previous</button><button data-tour-control="next">Next</button></div>'+
 '<p id="ips-tour-count" class="tiny">0 real company stages</p>'+
 '<div id="ips-tour-history" class="history" aria-live="polite"></div>'+
 '<button data-tour-control="export">Export source-bound results</button>'+
 '<p class="tiny">Previous does not undo a business action. Restart creates a new fictional case. No payment or provider receipt is ever claimed.</p></div>';
 document.body.append(dock);
 const el=id=>dock.querySelector('#'+id);
 const button=act=>dock.querySelector('button[data-tour-control="'+act+'"]');
 let activeRun=false;
 const chapterSelect=el('ips-tour-select'),finished=new Map();
 let activeChapter=chapters[0].id;
 let mode='IDLE',stopped=false,paused=false,oneStep=false,accelerate=false;
 let current=-1,view=-1,results=[],ctx=null,stages=[],runId='',failure='';
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const control={gate:async()=>{
  if(stopped)throw Error('TOUR_STOPPED_BY_USER');
  while(paused){if(stopped)throw Error('TOUR_STOPPED_BY_USER');await sleep(140)}
  if(stopped)throw Error('TOUR_STOPPED_BY_USER');
 }};
 const render=()=>{
  chapterSelect.disabled=activeRun;
  if(activeRun)chapterSelect.value=activeChapter;
  const selected=chapters.find(c=>c.id===chapterSelect.value)||chapters[0];
  el('ips-tour-scope').textContent=selected.summary;
  el('ips-tour-suite').textContent=finished.size+'/'+chapters.length+' available chapters completed here. These chapters do not cover the whole company register.';
  el('ips-tour-state').textContent=mode+(failure?' · '+failure:'');
  el('ips-tour-chapter').textContent=view>=0&&results[view]?
   results[view].label+' · '+results[view].status:
   current>=0?stages[current].label:'Press Start chapter to begin. Nothing runs automatically.';
  el('ips-tour-count').textContent=results.filter(x=>x.status==='PASS').length+
   '/'+stages.length+' actual stages passed; payment remains deferred';
  el('ips-tour-history').replaceChildren(...results.map((r,i)=>{
   const div=document.createElement('div');div.className=r.status.toLowerCase();
   div.textContent=String(i+1).padStart(2,'0')+' '+r.status+' · '+r.label;
   return div;
  }));
  const enabled={
   start:mode==='IDLE',pause:mode==='RUNNING',resume:mode==='PAUSED',
   stop:mode==='RUNNING'||mode==='PAUSED',
   restart:!activeRun&&['COMPLETE','FAILED','STOPPED'].includes(mode),
   previous:view>0,next:mode==='PAUSED'||view<results.length-1,
   export:results.length>0
  };
  for(const key of Object.keys(enabled))button(key).disabled=!enabled[key];
 };
 const hold=async()=>{
  for(let n=0;n<9;n++){
   await control.gate();
   if(accelerate){accelerate=false;break}
   await sleep(220);
  }
 };
 const start=async()=>{
  if(activeRun)return;activeRun=true;
  try{
  activeChapter=chapterSelect.value;
  mode='RUNNING';stopped=false;paused=false;oneStep=false;accelerate=false;
  results=[];failure='';current=-1;view=-1;
  runId='IPS-ACADEMIC-TOUR-'+Date.now().toString(36).toUpperCase();
  ctx=createTourContext(gateData.roles,control);
  stages=createChapterStages(activeChapter,ctx,gateData.roles);render();
  for(let i=0;i<stages.length;i++){
   try{
    await control.gate();current=i;view=-1;render();
    const started=Date.now();
    await stages[i].run();await control.gate();
    results.push({step:i+1,label:stages[i].label,actor:stages[i].actor,status:'PASS',
     at:new Date().toISOString(),durationMs:Date.now()-started,
     quoteId:ctx.quoteId||null,commissionId:ctx.commissionId||null,supportId:ctx.supportId||null,workforceId:ctx.workforceId||null,applicantId:ctx.applicantId||null,
     witnessedScenarioAspects:stages[i].witnesses||[]});
    view=results.length-1;render();
    if(oneStep){paused=true;oneStep=false;mode='PAUSED';render()}
    await hold();
   }catch(error){
    if(stopped||String(error?.message).includes('TOUR_STOPPED_BY_USER')){
     if(!results.some(r=>r.step===i+1))results.push({step:i+1,label:stages[i].label,actor:stages[i].actor,status:'BLOCKED',reason:'Stopped before confirmation',at:new Date().toISOString()});
     mode='STOPPING';render();return;
    }
    failure=String(error?.message||error).slice(0,320);
    results.push({step:i+1,label:stages[i].label,actor:stages[i].actor,status:'FAIL',
     at:new Date().toISOString(),error:failure});
    view=results.length-1;mode='FAILED';render();return;
   }
  }
  mode='COMPLETE';finished.set(activeChapter,{chapterId:activeChapter,runId,passed:results.length});render();
  }catch(error){
   failure=String(error?.message||error).slice(0,320);mode='FAILED';render();
  }finally{
   while(document.getElementById('app')?.dataset.ipsBusy==='true')await sleep(140);
   if(stopped)mode='STOPPED';activeRun=false;render();
  }
 };
 const exportResults=()=>{
  const evidence={product:'IPS Academic Services',runId,manualStart:true,chapterId:activeChapter,
   completedChapters:[...finished.values()],
   environment:'ISOLATED_ACADEMIC_REVIEW',sourceCommit:gateData.sourceCommit||null,realApplicationForms:true,
   authenticatedRoleHandoffs:true,actualPaymentsVerified:false,
   fictionalCommissioningOnly:true,realResendVerified:false,
   realTelegramVerified:false,entire409ScenarioRegisterAccepted:false,
   status:mode,quoteId:ctx?.quoteId||null,commissionId:ctx?.commissionId||null,supportId:ctx?.supportId||null,workforceId:ctx?.workforceId||null,applicantId:ctx?.applicantId||null,
   passed:results.filter(x=>x.status==='PASS').length,totalStages:stages.length,
   results:[...results,...stages.slice(results.length).map((s,i)=>({step:results.length+i+1,label:s.label,actor:s.actor,status:'NOT TESTED'}))],generatedAt:new Date().toISOString()};
  const url=URL.createObjectURL(new Blob([JSON.stringify(evidence,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;
  link.download=runId+'-evidence.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 };
 chapterSelect.addEventListener('change',()=>{
  if(activeRun){chapterSelect.value=activeChapter;return}
  mode='IDLE';current=-1;view=-1;stages=[];results=[];failure='';ctx=null;render();
 });
 document.addEventListener('ips-academic-tour-toggle',()=>{
  const collapsed=dock.classList.toggle('collapsed');
  document.body.classList.toggle('ips-tour-expanded',!collapsed);
 });
 dock.addEventListener('click',e=>{
  const b=e.target.closest('button[data-tour-control]');if(!b)return;
  const act=b.dataset.tourControl;
  if(act==='collapse'){
   const collapsed=dock.classList.toggle('collapsed');
   document.body.classList.toggle('ips-tour-expanded',!collapsed);
   return;
  }
  if(act==='start'&&mode==='IDLE'){void start();return}
  if(act==='pause'&&mode==='RUNNING'){paused=true;mode='PAUSED';render();return}
  if(act==='resume'&&mode==='PAUSED'){paused=false;mode='RUNNING';render();return}
  if(act==='stop'&&(mode==='RUNNING'||mode==='PAUSED')){
   stopped=true;paused=false;mode='STOPPING';render();return;
  }
  if(act==='restart'&&!activeRun&&['COMPLETE','FAILED','STOPPED'].includes(mode)){void start();return}
  if(act==='previous'&&view>0){view--;render();return}
  if(act==='next'){
   if(view<results.length-1)view++;
   else if(mode==='PAUSED'){paused=false;oneStep=true;accelerate=true;mode='RUNNING'}
   else accelerate=true;
   render();return;
  }
  if(act==='export'&&results.length)exportResults();
 });
 render();
})();
