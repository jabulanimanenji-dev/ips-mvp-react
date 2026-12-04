/* IPS Academic Services - browser journey helpers.
 * Uses ordinary rendered forms and authenticated APIs. Never touches real providers.
 */
export function createTourContext(roles,control) {
 const ctx={quoteId:'',commissionId:'',subject:'',payment:'synthetic_test_only',accountId:'',offerVersion:null,releasedFiles:[]};
 const roleMap=new Map(roles.map(x=>[x.key||x.role,x]));
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 ctx.wait=async(fn,ms=20000,expected='company action')=>{
  let remaining=ms,err;
  while(remaining>0){
   await control.gate();const started=Date.now();
   try{const item=await fn();if(item){await control.gate();return item}}catch(e){if(String(e?.message).includes('TOUR_STOPPED_BY_USER'))throw e;err=e}
   await sleep(220);remaining-=Math.max(1,Date.now()-started);
  }
  throw Error('Timed out waiting for real IPS result: '+expected+
   (err?': '+String(err.message||err).slice(0,100):''));
 };
 ctx.api=async(path,body)=>{
  await control.gate();const res=await fetch('/api'+path,{method:body===undefined?'GET':'POST',
   credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(16000),
   headers:body===undefined?{}:{'Content-Type':'application/json'},
   body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(data.error||'IPS returned '+res.status);
  return data;
 };
 // Negative demonstrations are read-only and use only a fictional reference
 // created by this run. A network error is never a successful denial.
 ctx.expectDenied=async(path,expected=403)=>{
  if(!(/^\/(?:academic\/files|support)\/[^/?#]+$/.test(path)||
     /^\/operations\/IPS-A-[A-F0-9]+\/research-data\/IPS-RDATA-[A-F0-9]+$/.test(path)||
     /^\/support\/IPS-S-[A-F0-9]+\/review-document$/.test(path)||
     /^\/administration\/people\/EMP-TOUR-WORKFORCE-[A-F0-9]{18}\/(?:history|workforce-change)$/.test(path)))
   throw Error('Unsupported denial demonstration');
  await control.gate();
  const res=await fetch('/api'+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(res.status!==expected)throw Error('Expected HTTP '+expected+' from isolated record; got '+res.status);
 };
 ctx.beforeAction=async()=>{await ctx.wait(()=>document.getElementById('app')?.dataset.ipsBusy!=='true',30000,'previous application action to settle');await control.gate()};
 ctx.clickNode=async(resolve,expected='live control')=>{
  await ctx.beforeAction();
  await ctx.wait(async()=>{
   await control.gate();
   if(document.getElementById('app')?.dataset.ipsBusy==='true')return false;
   const live=resolve();if(!live?.isConnected||live.disabled)return false;
   live.click();return true;
  },8000,expected);
 };
 ctx.click=async(selector)=>{
  // Real IPS is asynchronous. Requery after scrolling: a page render can
  // detach the original button before .click(), especially over cloud latency.
  const node=await ctx.wait(()=>document.querySelector(selector));
  node.scrollIntoView({block:'center'});
  node.classList.add('ips-tour-target');
  try{await sleep(control.visibleDelay?.()||220)}finally{node.classList.remove('ips-tour-target')}
  const live=await ctx.wait(()=>{
   const fresh=document.querySelector(selector);
   return fresh?.isConnected&&!fresh.disabled?fresh:false;
  },8000);
  await ctx.clickNode(()=>document.querySelector(selector),selector);return live;
 };
 ctx.set=(f,name,value)=>{
  const node=f.querySelector('[name="'+name+'"]');
  if(!node)throw Error('Missing IPS field '+name);
  if(node.type==='checkbox')node.checked=Boolean(value);
  else{
   node.value=String(value);
   if(node.value!==String(value))throw Error('IPS field '+name+' did not accept the requested value');
  }
  node.dispatchEvent(new Event('input',{bubbles:true}));
  node.dispatchEvent(new Event('change',{bubbles:true}));
 };
 ctx.submitForm=async(resolve,values={},prepare,expected='real form')=>{
  await ctx.beforeAction();
  const first=await ctx.wait(resolve,20000,expected);
  first.scrollIntoView({block:'center'});
  first.classList.add('ips-tour-target');
  try{
   for(const [name,value] of Object.entries(values))ctx.set(first,name,value);
   await sleep((control.visibleDelay?.()||220)+280);
  }finally{first.classList.remove('ips-tour-target')}
  await ctx.beforeAction();
  // Reacquire the exact live form after the final pause and any asynchronous render.
  // The actual requestSubmit executes once, only on the current form.
  await ctx.wait(async()=>{
   await control.gate();
   if(document.getElementById('app')?.dataset.ipsBusy==='true')return false;
   const f=resolve();if(!f?.isConnected||f.querySelector('button[type=submit]')?.disabled)return false;
   for(const [name,value] of Object.entries(values))ctx.set(f,name,value);
   if(prepare)prepare(f);
   if(!f.isConnected||f.querySelector('button[type=submit]')?.disabled)return false;
   if(!f.checkValidity())throw Error('IPS form is invalid: '+expected);
   f.requestSubmit();return true;
  },8000,expected+' submission');
 };
 ctx.submit=async(kind,values={})=>{
  await ctx.submitForm(()=>document.querySelector('form[data-form="'+kind+'"]'),values,undefined,kind);
 };
 ctx.go=async(key)=>{
  const expected=roleMap.get(key);
  if(!expected)throw Error('Unknown tour role '+key);
  const target='button[data-action="review-enter"][data-id="'+key+'"]';
  let last='';
  // Role entry alone is idempotent in fictional review; NEVER retry a quote,
  // upload, QA decision, email or other business write. Wait for a chooser
  // actually to render and safely re-try ignored Switch while a form settles.
  for(let attempt=0;attempt<3;attempt++){
   await ctx.wait(async()=>{
    await control.gate();
    if(document.getElementById('app')?.dataset.ipsBusy==='true')return false;
    const chooser=document.querySelector('.review-entry');
    if(!chooser){
     const sw=document.querySelector('button[data-action="review-switch"]');
     if(sw?.isConnected&&!sw.disabled){sw.click();await sleep(150)}
     return false;
    }
    const choice=chooser.querySelector(target);
    if(!choice?.isConnected||choice.disabled)return false;
    const details=choice.closest('details.review-dept-roles');
    if(details&&!details.open){details.querySelector('summary')?.click();return false}
    choice.scrollIntoView({block:'center'});
    choice.classList.add('ips-tour-target');
    try{await sleep(control.visibleDelay?.()||220)}finally{choice.classList.remove('ips-tour-target')}
    await control.gate();
    // A very fast handoff can repaint or close the chooser during highlighting.
    // Reopen only when it is absent; never toggle a chooser we already have.
    const live=document.querySelector(target);
    if(document.getElementById('app')?.dataset.ipsBusy==='true'||!live?.isConnected||live.disabled||live!==choice)return false;
    live.click();return true;
   },22000,'visible '+key+' review chooser and exact role control');
   try{
    await ctx.wait(async()=>{
     const account=(await ctx.api('/session')).account;
     const good=account?.role===expected.role&&
      (!expected.id||account.id===expected.id)&&
      (!expected.department||account.department===expected.department);
     const sidebar=document.querySelector('.workspace .sidebar');
     const expectedNav=expected.role==='student'?'My quotations':
      expected.role==='specialist'?'Assignments & files':
      expected.role==='root'?'Command centre':
      expected.role==='manager'?'My team':'My queue';
     return good&&sidebar?.textContent.includes(expectedNav)&&
      document.querySelector('.work-title')&&account;
    },attempt?8500:11000,'authenticated '+key+' workroom');
    const active=(await ctx.api('/session')).account;
    if(active.role!==expected.role||(expected.id&&active.id!==expected.id)||
     (expected.department&&active.department!==expected.department))throw Error('Review identity changed before handoff');
    ctx.accountId=active.id;
    return;
   }catch(error){
    last=String(error?.message||error).slice(0,200);
    const notice=document.querySelector('.review-entry .notice.error')?.textContent||'';
    if(/Too many|not available|unavailable|unauthorized/i.test(notice))
     throw Error('IPS fictional review role rejected: '+notice.slice(0,160));
    await sleep(350);
   }
  }
  throw Error('IPS could not visibly establish '+key+' after safe role-only retries: '+last);
 };
 ctx.tab=async(key)=>{
  await ctx.click('.sidebar button[data-tab="'+key+'"]');
  await ctx.wait(()=>{
   const work=document.querySelector('#workbody');
   if(work?.dataset.loadFailed==='true')throw Error('Workspace load failed: '+(work.querySelector('.notice.error')?.textContent||'unknown error').slice(0,160));
   return document.querySelector('.sidebar button.active[data-tab="'+key+'"]')&&
    work?.dataset.loadedTab===key&&work.dataset.loadedAccount===ctx.accountId;
  },20000,'loaded '+key+' for current authenticated identity');
 };
 ctx.record=async(id,action)=>{
  const resolve=()=>{
   const row=[...document.querySelectorAll('.record')].find(x=>x.textContent.includes(id)
    &&x.querySelector('button[data-action="'+action+'"]'));
   return row?.querySelector('button[data-action="'+action+'"]');
  };
  const button=await ctx.wait(resolve,20000,action+' '+id);
  button.scrollIntoView({block:'center'});await sleep(330);await ctx.clickNode(resolve,action+' '+id);
 };
 ctx.openQuote=async()=>{
  await ctx.tab('quotes');await ctx.record(ctx.quoteId,'quote-detail');
  await ctx.wait(()=>document.querySelector('.case-summary')?.textContent.includes(ctx.quoteId));
 };
 ctx.openCase=async(section='commissions')=>{
  await ctx.tab(section);await ctx.record(ctx.commissionId,'commission-open');
  await ctx.wait(()=>document.querySelector('form[data-form="commission-message"]'));
 };
 ctx.quote=async(status)=>ctx.wait(async()=>{
  const d=await ctx.api('/academic/quotes');
  return d.quotes.find(x=>x.id===ctx.quoteId&&x.status===status);
 });
 ctx.case=async(status)=>ctx.wait(async()=>{
  const d=await ctx.api('/academic/commissions');
  return d.commissions.find(x=>x.id===ctx.commissionId&&x.status===status);
 },30000,'commission '+ctx.commissionId+' reaches '+status);
 ctx.attach=async(name,text)=>{
  await ctx.submitForm(()=>document.querySelector('form[data-form="case-upload"]'),{purpose:'deliverable'},f=>{
   const input=f.querySelector('input[name="upload"]');
   const transfer=new DataTransfer();
   transfer.items.add(new File([text],name,{type:'text/plain'}));
   input.files=transfer.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
  },'private deliverable '+name);
 };
 ctx.fileVisible=async()=>{
  const p=(await ctx.api('/academic/commissions/'+encodeURIComponent(ctx.commissionId))).commission;
  const d=await ctx.api('/academic/commissions/'+encodeURIComponent(ctx.commissionId)+'/files');
  const latest=d.files?.find(f=>f.id===p.releasedFileId);
  if(!latest||!latest.sha256)throw Error('The exact approved academic file is not visible to Student');
  if(ctx.releasedFiles.includes(latest.id))throw Error('Revision did not release a distinct approved document');
  await control.gate();const r=await fetch('/api/academic/files/'+encodeURIComponent(latest.id),{
   credentials:'same-origin',cache:'no-store'});
  if(!r.ok)throw Error('Student cannot actually download the approved private document');
  const bytes=await r.arrayBuffer();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('');
  if(bytes.byteLength<30||sha!==latest.sha256||bytes.byteLength!==latest.byteLength)throw Error('Approved document bytes do not match persisted metadata');
  ctx.releasedFiles.push(latest.id);
  return latest.id;
 };
 ctx.date=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
 return ctx;
}
