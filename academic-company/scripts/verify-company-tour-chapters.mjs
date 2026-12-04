/* Qualification of actual owner-visible chapters. Use a disposable loopback MongoDB.
 * Does not touch hosted, staging, payment or real-provider services. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';

// Match the existing fail-closed localhost tour contract exactly.
const origin='http://127.0.0.1:18122';
const env={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 IPS_ACADEMIC_LOCAL_TOUR_TEST:'true',IPS_ACADEMIC_TEST_SETTLEMENT:'false',
 IPS_REVIEW_PERSISTENT_ATLAS:'false',IPS_REVIEW_PUBLIC_ENTRY:'false',
 PORT:'18122',PUBLIC_APP_URL:origin,MONGODB_URI:'mongodb://127.0.0.1:27017/ips_academic_sandbox',
 ROOT_EMAIL:'nyoro.tour-chapters@example.org',ROOT_PASSWORD:'TourChaptersRoot2026!',
 SESSION_SECRET:'test-only-tour-review-isolated-cookie-signature-2026-chapters',
 IPS_REVIEW_STUDENT_PASSWORD:'IsolatedTourStudent2026!',IPS_REVIEW_SPECIALIST_PASSWORD:'IsolatedTourSpecialist2026!',
 IPS_REVIEW_MANAGER_PASSWORD:'IsolatedTourManager2026!',IPS_REVIEW_STAFF_PASSWORD:'IsolatedTourStaff2026!',
 RESEND_API_KEY:'',TELEGRAM_BOT_TOKEN:'',STRIPE_SECRET_KEY:'',IPS_CLAMAV_HOST:'',R2_ENDPOINT:'',
 RENDER_GIT_COMMIT:process.env.GITHUB_SHA||''};
assert.match(env.RENDER_GIT_COMMIT,/^[0-9a-f]{40}$/,'Specify the exact candidate SHA for qualification');

const output=process.env.IPS_TOUR_EVIDENCE_DIRECTORY||'academic-tour-chapter-evidence';
await mkdir(output,{recursive:true});
const run=(file)=>spawn(process.execPath,[file],{env,stdio:['ignore','pipe','pipe']});
const server=run('src/app.mjs');let logs='';
for(const stream of [server.stdout,server.stderr])stream.on('data',d=>logs=(logs+String(d)).slice(-3000));
let browser;
try{
 let healthy;
 for(let i=0;i<120&&!healthy;i++){
  try{const r=await fetch(origin+'/api/health');healthy=r.ok&&(await r.json()).ready}catch{}
  if(!healthy)await delay(200);
 }
 assert.ok(healthy,'Local tour application did not become ready: '+logs);
 const requestMail=(path,body,{cookie='',site=origin}={})=>fetch(origin+'/api/review/tour-mailbox'+path,
  {method:'POST',headers:{Origin:site,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 assert.equal((await requestMail('',{})).status,401,'Public callers cannot mint fixture mailboxes');
 assert.equal((await requestMail('/link',{email:'unrelated-person@example.org',kind:'verify'})).status,403);
 assert.equal((await requestMail('/link',{kind:'verify'},{site:'https://example.invalid'})).status,403);
 const gates=await fetch(origin+'/api/review/roles');
 assert.equal(gates.status,200,'The local fictional tour contract is not active');
 const rootEntry=await fetch(origin+'/api/review/enter',{method:'POST',
  headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'root'})});
 assert.equal(rootEntry.status,200);
 const cookie=rootEntry.headers.get('set-cookie').split(';')[0];
 const openBox=async()=>{const r=await requestMail('',{},{cookie});assert.equal(r.status,201);return r.json()};
 const [a,b]=await Promise.all([openBox(),openBox()]);
 assert.notEqual(a.email,b.email);
 assert.equal((await requestMail('/link',{...a,email:b.email,kind:'verify'})).status,403);
 assert.equal((await requestMail('/link',{...a,kind:'verify',expires:Date.now()-1})).status,403);
 assert.equal((await requestMail('/link',{...a,kind:'unrecognized'})).status,400);
 const empty=await requestMail('/link',{...a,kind:'verify'});
 assert.equal(empty.status,200);assert.equal((await empty.json()).fragment,null);

 const seed=run('scripts/seed-review.mjs');let seedLogs='';
 for(const stream of [seed.stdout,seed.stderr])stream.on('data',d=>seedLogs=(seedLogs+String(d)).slice(-1100));
 assert.equal(await new Promise(resolve=>seed.once('close',resolve)),0,'Fictional seeding failed: '+seedLogs);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 const channel=process.env.IPS_TOUR_BROWSER_CHANNEL??'chrome';
 assert.ok(['chrome','msedge'].includes(channel),'Choose Chrome or native Microsoft Edge');
 if(channel==='msedge'){
  assert.equal(process.platform,'win32','Native Edge proof requires Windows');
  assert.equal(executablePath,undefined,'An arbitrary executable cannot be relabelled as Microsoft Edge');
 }
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel}),headless:true,args:['--no-sandbox']});
 const expected={connected:21,corrections:19,support:7,accounts:2,administration:17,privacy:6,workforce:5,guest:6,onboarding:8,finance:26,incidents:9,'account-security':4,full:116};
 const validate=async(chapter)=>{
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage();const writes=[];
  if(process.env.IPS_TOUR_TRACE==='true')await page.exposeFunction('traceTour',(status,stage)=>console.log('TOUR TRACE '+chapter+' '+status+' '+stage));
  page.on('request',req=>{
   const url=new URL(req.url());if(url.origin===origin&&url.pathname.startsWith('/api/')&&req.method()!=='GET')writes.push(url.pathname);
  });
  try{
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'Company tour',exact:true}).click();
   if(chapter!=='full')await page.locator('#ips-tour-select').selectOption(chapter);
   const pace=process.env.IPS_TOUR_TEST_PACE==='fast'?'fast':'normal';
   await page.locator('#ips-tour-pace').selectOption(pace);
   if(process.env.IPS_TOUR_TRACE==='true')await page.evaluate(()=>{
    let last='';const trace=()=>{const status=document.querySelector('#ips-tour-state')?.textContent,
     step=document.querySelector('#ips-tour-chapter')?.textContent;const next=status+' '+step;
     if(next!==last){last=next;window.traceTour(status,step)}};
    new MutationObserver(trace).observe(document.querySelector('#ips-company-tour'),{subtree:true,childList:true});
   });
   await page.waitForFunction(()=>document.querySelector('#ips-tour-state')?.textContent?.startsWith('IDLE'),null,{timeout:10000});
   assert.deepEqual(writes,[],'Loading and selecting a chapter must not start a tour');
   const launch=page.locator('#ips-company-tour [data-tour-control="'+(chapter==='full'?'full':'start')+'"]');
   await launch.evaluate(el=>el.click());
   assert.equal(await page.locator('#ips-tour-state').innerText(),'IDLE','A synthetic click must not start a tour');
   assert.deepEqual(writes,[],'Synthetic initiation cannot write business records');
   assert.equal(await page.locator('#ips-tour-decision').isVisible(),false);
   await launch.click();
   assert.equal(await page.locator('#ips-tour-select').isEnabled(),false,'A running chapter must not be swappable');
   if(chapter==='full'){
    const pause=page.getByRole('button',{name:'Pause',exact:true});await pause.click();
    assert.equal(await page.locator('#ips-tour-state').innerText(),'PAUSED');
    await page.getByRole('button',{name:'Resume',exact:true}).click();
   }
   await page.waitForFunction(()=>/^(COMPLETE|FAILED|STOPPED)/.test(document.querySelector('#ips-tour-state')?.textContent||''),null,{timeout:chapter==='full'?1020000:285000});
   const status=await page.locator('#ips-tour-state').innerText();
   assert.equal(status,'COMPLETE',chapter+': '+status);
   const acquired=page.waitForEvent('download');
   await page.locator('#ips-company-tour [data-tour-control="export"]').click();
   const file=await (await acquired).path();
   const result=JSON.parse(await readFile(file,'utf8'));
   assert.equal(result.sourceCommit,env.RENDER_GIT_COMMIT);
   assert.equal(result.chapterId,chapter);
   assert.equal(result.passed,expected[chapter]);
   assert.equal(result.totalStages,expected[chapter]);
   assert.equal(result.manualStart,true);
   assert.equal(result.playbackPace,pace);
   assert.equal(result.fullAvailableSequence,chapter==='full');
   assert.equal(result.companyOwnerAccepted,false);
   assert.equal(result.unverifiedBrowserDemoFeedback,null);
   if(chapter==='full'){
    assert.equal(result.completedChapters.length,12);
    assert.deepEqual(result.results.map(x=>x.step),Array.from({length:expected.full},(_,i)=>i+1));
    assert.equal(result.results.at(-1).chapterId,'home-recovery');
    for(const id of ['W19','D18','F18','F17','U14','X17','X18','X23','X24','C10','C12','X03','S10','S20'])assert.ok(result.results.some(s=>s.witnessedScenarioAspects.includes(id)));
    const connected=result.results.find(x=>x.chapterId==='connected'&&x.commissionId);
    assert.ok(connected);
    assert.ok(result.results.filter(x=>x.chapterId==='finance').every(x=>x.commissionId===connected.commissionId));
    assert.ok(await page.locator('#app main.public-site .hero').isVisible());
    assert.equal((await context.request.get(origin+'/api/session')).status(),401);
    const reject=page.getByRole('button',{name:'Flag changes needed'});
    await reject.evaluate(el=>el.click());
    assert.equal(await reject.isEnabled(),true,'Synthetic feedback cannot record an outcome');
    await reject.click();
    await page.getByText('Changes flagged. Saved in this browser; included in the exported evidence.').waitFor();
    assert.equal(await page.getByRole('button',{name:'Accept demo sequence'}).isEnabled(),false);
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem('ips-2026-public-demo-review:'+key)),env.RENDER_GIT_COMMIT);
    assert.equal(saved.verifiedOwner,false);assert.equal(saved.runId,result.runId);
   }
   assert.equal(result.entire409ScenarioRegisterAccepted,false);
   assert.equal(result.realResendVerified,false);
   assert.equal(result.realTelegramVerified,false);
   assert.equal(result.actualPaymentsVerified,false);
   if(chapter==='accounts'||chapter==='administration'){
    assert.ok(writes.length>0&&writes.every(x=>x==='/api/review/enter'),'Workspace chapters may not create transactions');
    assert.equal(result.commissionId,null);
   }
   if(chapter==='support'){
    assert.match(result.supportId,/^IPS-S-/);
    assert.ok(result.results.every(step=>step.supportId===result.supportId));
   }
   if(chapter==='corrections'){
    assert.match(result.commissionId,/^IPS-A-/);
    assert.ok(result.results.some(s=>s.witnessedScenarioAspects.includes('W07')));
    assert.ok(result.results.some(s=>s.witnessedScenarioAspects.includes('D05')));
   }
   if(chapter==='guest'){
    assert.match(result.quoteId,/^IPS-Q-[A-F0-9]{18}$/);assert.equal(result.commissionId,null);
    assert.ok(result.results.every(step=>step.quoteId===result.quoteId));
   }
   if(chapter==='onboarding')assert.match(result.applicantId,/^SPC-[A-F0-9]{18}$/);
   if(chapter==='workforce'){
    assert.match(result.workforceId,/^EMP-TOUR-WORKFORCE-[A-F0-9]{18}$/);
    assert.ok(result.results.every(step=>step.workforceId===result.workforceId));
    assert.ok(result.results.some(s=>s.witnessedScenarioAspects.includes('H06')));
    assert.ok(result.results.some(s=>s.witnessedScenarioAspects.includes('H14')));
   }
   await writeFile(join(output,chapter+'.json'),JSON.stringify(result,null,2)+'\n');
   await page.screenshot({path:join(output,chapter+'.png')});
   console.log('IPS_TOUR_CHAPTER_PASS '+chapter+' '+result.passed+'/'+result.totalStages);
  }catch(err){await page.screenshot({path:join(output,chapter+'-failure.png')}).catch(()=>{});throw err}
  finally{await context.close()}
 };
 const chosen=(process.env.IPS_TOUR_TEST_CHAPTERS||'corrections,support,accounts,administration,privacy,workforce,guest,onboarding,finance,incidents,account-security').split(',');
 assert.ok(chosen.every(c=>Object.hasOwn(expected,c)));assert.equal(new Set(chosen).size,chosen.length);
 const results=await Promise.allSettled(chosen.map(validate));
 for(let i=0;i<results.length;i++)if(results[i].status==='rejected'){
  console.error('IPS_TOUR_CHAPTER_FAIL '+chosen[i],results[i].reason);process.exitCode=1;
 }
}finally{await browser?.close();server.kill()}
