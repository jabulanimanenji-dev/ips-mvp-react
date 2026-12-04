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
 const gates=await fetch(origin+'/api/review/roles');
 assert.equal(gates.status,200,'The local fictional tour contract is not active');
 const seed=run('scripts/seed-review.mjs');let seedLogs='';
 for(const stream of [seed.stdout,seed.stderr])stream.on('data',d=>seedLogs=(seedLogs+String(d)).slice(-1100));
 assert.equal(await new Promise(resolve=>seed.once('close',resolve)),0,'Fictional seeding failed: '+seedLogs);
 const chrome=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(chrome?{executablePath:chrome}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const expected={connected:15,corrections:19,support:6,accounts:2,administration:15,privacy:3,workforce:5};
 const validate=async(chapter)=>{
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage();const writes=[];
  page.on('request',req=>{
   const url=new URL(req.url());if(url.origin===origin&&url.pathname.startsWith('/api/')&&req.method()!=='GET')writes.push(url.pathname);
  });
  try{
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'Company tour',exact:true}).click();
   await page.locator('#ips-tour-select').selectOption(chapter);
   await page.waitForFunction(()=>document.querySelector('#ips-tour-state')?.textContent?.startsWith('IDLE'),null,{timeout:10000});
   assert.deepEqual(writes,[],'Loading and selecting a chapter must not start a tour');
   await page.locator('#ips-company-tour [data-tour-control="start"]').click();
   assert.equal(await page.locator('#ips-tour-select').isEnabled(),false,'A running chapter must not be swappable');
   await page.waitForFunction(()=>/^(COMPLETE|FAILED|STOPPED)/.test(document.querySelector('#ips-tour-state')?.textContent||''),null,{timeout:260000});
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
 const chosen=(process.env.IPS_TOUR_TEST_CHAPTERS||'corrections,support,accounts,administration,privacy,workforce').split(',');
 assert.ok(chosen.every(c=>Object.hasOwn(expected,c)));assert.equal(new Set(chosen).size,chosen.length);
 const results=await Promise.allSettled(chosen.map(validate));
 for(let i=0;i<results.length;i++)if(results[i].status==='rejected'){
  console.error('IPS_TOUR_CHAPTER_FAIL '+chosen[i],results[i].reason);process.exitCode=1;
 }
}finally{await browser?.close();server.kill()}
