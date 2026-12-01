/* IPS Academic Services - browser journey helpers.
 * Uses ordinary rendered forms and authenticated APIs. Never touches real providers.
 */
export function createTourContext(roles,control) {
 const ctx={quoteId:'',commissionId:'',subject:'',payment:'synthetic_test_only'};
 const roleMap=new Map(roles.map(x=>[x.key||x.role,x]));
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 ctx.wait=async(fn,ms=20000)=>{
  const limit=Date.now()+ms;let err;
  while(Date.now()<limit){
   await control.gate();
   try{const item=await fn();if(item)return item}catch(e){err=e}
   await sleep(220);
  }
  throw Error('Timed out waiting for real IPS result'+(err?': '+String(err.message||err).slice(0,100):''));
 };
 ctx.api=async(path,body)=>{
  const res=await fetch('/api'+path,{method:body===undefined?'GET':'POST',
   credentials:'same-origin',cache:'no-store',
   headers:body===undefined?{}:{'Content-Type':'application/json'},
   body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(data.error||'IPS returned '+res.status);
  return data;
 };
 ctx.click=async(selector)=>{
  // Real IPS is asynchronous. Requery after scrolling: a page render can
  // detach the original button before .click(), especially over cloud latency.
  const node=await ctx.wait(()=>document.querySelector(selector));
  node.scrollIntoView({block:'center'});
  await sleep(220);
  const live=await ctx.wait(()=>{
   const fresh=document.querySelector(selector);
   return fresh?.isConnected&&!fresh.disabled?fresh:false;
  },8000);
  live.click();return live;
 };
 ctx.set=(f,name,value)=>{
  const node=f.querySelector('[name="'+name+'"]');
  if(!node)throw Error('Missing IPS field '+name);
  if(node.type==='checkbox')node.checked=Boolean(value);
  else node.value=String(value);
  node.dispatchEvent(new Event('input',{bubbles:true}));
  node.dispatchEvent(new Event('change',{bubbles:true}));
 };
 ctx.submit=async(kind,values={})=>{
  const f=await ctx.wait(()=>document.querySelector('form[data-form="'+kind+'"]'));
  for(const [name,value] of Object.entries(values))ctx.set(f,name,value);
  await sleep(500);
  f.requestSubmit();
 };
 ctx.go=async(key)=>{
  const expected=roleMap.get(key);if(!expected)throw Error('Unknown tour role '+key);
  const target='button[data-action="review-enter"][data-id="'+key+'"]';
  let last='';
  // Role entry is explicitly idempotent in the isolated review. Retry only
  // this safe action if a preceding render detached its button or delayed
  // cookie/session stabilization. Never auto-retry a business write.
  for(let attempt=0;attempt<3;attempt++){
   if(!document.querySelector(target))await ctx.click('button[data-action="review-switch"]');
   await ctx.click(target);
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
      document.querySelector('.work-title');
    },attempt?8500:5000);
    return;
   }catch(error){
    last=String(error?.message||error).slice(0,200);
    const notice=document.querySelector('.review-entry .notice.error')?.textContent||'';
    if(/Too many|not available|unavailable|unauthorized/i.test(notice))
     throw Error('IPS fictional review role rejected: '+notice.slice(0,160));
    await sleep(350);
   }
  }
  throw Error('IPS did not visibly establish the '+key+' role after verified entry attempts: '+last);
 };
 ctx.tab=async(key)=>{
  await ctx.click('.sidebar button[data-tab="'+key+'"]');
  await ctx.wait(()=>document.querySelector('.sidebar button.active[data-tab="'+key+'"]')&&
   document.querySelector('#workbody')&&!document.querySelector('#workbody .boot'));
 };
 ctx.record=async(id,action)=>{
  const button=await ctx.wait(()=>{
   const row=[...document.querySelectorAll('.record')].find(x=>x.textContent.includes(id)
    &&x.querySelector('button[data-action="'+action+'"]'));
   return row?.querySelector('button[data-action="'+action+'"]');
  });
  button.scrollIntoView({block:'center'});await sleep(330);button.click();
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
 },30000);
 ctx.attach=async(name,text)=>{
  const f=await ctx.wait(()=>document.querySelector('form[data-form="case-upload"]'));
  ctx.set(f,'purpose','deliverable');
  const input=f.querySelector('input[name="upload"]');
  const transfer=new DataTransfer();
  transfer.items.add(new File([text],name,{type:'text/plain'}));
  input.files=transfer.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
  await sleep(550);f.requestSubmit();
 };
 ctx.fileVisible=async()=>{
  const d=await ctx.api('/academic/commissions/'+encodeURIComponent(ctx.commissionId)+'/files');
  if(!d.files?.length)throw Error('No approved academic file visible to Student');
  const latest=d.files[d.files.length-1];
  const r=await fetch('/api/academic/files/'+encodeURIComponent(latest.id),{
   credentials:'same-origin',cache:'no-store'});
  if(!r.ok)throw Error('Student cannot actually download the approved private document');
  const bytes=await r.arrayBuffer();
  if(bytes.byteLength<30)throw Error('Private approved document download is empty');
  return d.files.length;
 };
 ctx.date=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
 return ctx;
}
