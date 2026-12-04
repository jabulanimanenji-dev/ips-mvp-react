/* Qualification of actual browser workspace switches. Use a disposable loopback MongoDB.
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

 const seed=run('scripts/seed-review.mjs');let seedLogs='';
 for(const stream of [seed.stdout,seed.stderr])stream.on('data',d=>seedLogs=(seedLogs+String(d)).slice(-1100));
 assert.equal(await new Promise(resolve=>seed.once('close',resolve)),0,'Fictional seeding failed: '+seedLogs);
 browser=await chromium.launch({executablePath:process.env.IPS_TOUR_BROWSER_EXECUTABLE,headless:true,args:['--no-sandbox']});

 const results=[];
 for(const [w,h] of [[1440,900],[1280,720],[1024,768],[390,844]]){
  const page=await browser.newPage({viewport:{width:w,height:h}});
  await page.goto(origin+'/');
  await page.locator('.review-entry button[data-id=manager]').click();
  await page.locator('.workspace .work-title').waitFor();
  const menu=page.locator('details.mobile-nav > summary').filter({visible:true});
  if(await menu.count())await menu.click();
  await page.locator('[data-action=tour-toggle]').filter({visible:true}).first().click();
  await page.locator('#ips-company-tour:not(.collapsed)').waitFor();
  if(await menu.count())await menu.click();
  const sw=page.locator('.workspace [data-action=review-switch]').filter({visible:true});
  await (await sw.count()?sw.first():page.locator('[data-action=review-switch]').filter({visible:true}).first()).click();
  const choice=page.locator('.review-entry button[data-id=root]');
  if(w<600)await choice.scrollIntoViewIfNeeded();
  const row=await choice.evaluate(el=>{
   const r=el.getBoundingClientRect(),dock=document.querySelector('#ips-company-tour'),d=dock.getBoundingClientRect();
   const isOwn=(x,y)=>el.contains(document.elementFromPoint(x,y));
   return {button:r.toJSON(),dock:d.toJSON(),centerHitsButton:isOwn(r.x+r.width/2,r.y+r.height/2)};
  });
  await page.screenshot({path:join(output,w+'-before.png')});
  try{await page.mouse.click(row.button.x+row.button.width/2,row.button.y+row.button.height/2);await page.locator('.sidebar').getByText('Command centre',{exact:true}).waitFor({state:'attached',timeout:8500});row.clickedRoot=(await (await page.request.get(origin+'/api/session')).json()).account?.role==='root'}
  catch(e){row.clickedRoot=false;row.error=e.message.split(String.fromCharCode(10)).filter(l=>/intercept|Timeout/.test(l)).slice(0,6);row.alert=await page.getByRole('alert').allTextContents()}
  assert.ok(row.centerHitsButton&&row.clickedRoot,'A real pointer must activate the Root card, not the dock: '+JSON.stringify(row));
  await page.locator('#ips-company-tour:not(.collapsed)').waitFor({timeout:3500});
  assert.match(await page.locator('#ips-company-tour .state').textContent(),/IDLE/i);
  if(w===1280){
   const swBack=page.locator('[data-action=review-switch]').filter({visible:true}).first();
   await swBack.click();
   await page.route('**/api/review/enter',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fictional review role is temporarily unavailable.'})}),{times:1});
   const manager=page.locator('.review-entry button[data-id=manager]');
   await manager.focus();await page.keyboard.press('Enter');
   const alert=page.locator('[data-review-error]');
   await alert.waitFor({timeout:5000});
   assert.match(await alert.textContent(),/Could not open that review workspace.*temporarily unavailable.*retry/i);
   assert.equal(await alert.evaluate(el=>document.activeElement===el),true);
   assert.equal(await page.locator('.workspace').count(),0);
   await page.screenshot({path:join(output,'1280-visible-retry.png')});
   await manager.focus();await page.keyboard.press('Enter');
   await page.locator('.sidebar').getByText('My team',{exact:true}).waitFor({timeout:10000});
   row.rejectedSwitchShowsFocusedRecovery=true;row.keyboardRetryWorked=true;
   // Return to Nyoro for the owner-facing result.
   await swBack.click();await choice.click();
   await page.locator('.sidebar').getByText('Command centre',{exact:true}).waitFor();
  }
  await page.screenshot({path:join(output,w+'-after.png')});results.push({w,h,...row});
  console.log(JSON.stringify({w,h,...row}));await page.close();
 }
 await writeFile(join(output,'measurements.json'),JSON.stringify({sha:env.RENDER_GIT_COMMIT,results},null,2));
}finally{await browser?.close();server.kill()}
