// Actual browser acceptance of PUBLIC REVIEW deployment, not a local mock.
// Only fictional records are accessed; never logs passwords or real customer data.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {EVAL_REVIEW_URL,DEMO_ROLES} from '../src/review-access-gate.mjs';
const origin=EVAL_REVIEW_URL;
const expectedSource=process.env.GITHUB_SHA;
if(!/^[a-f0-9]{40}$/.test(String(expectedSource||'')))
 throw Error('Live hosted qualification requires an exact CI source SHA');
const output='academic-browser-evidence/review-workspaces';
let tourPage;
let browser;
try{
 const duration=9*60*1000,deadline=Date.now()+duration;
 let ready=false,reason='';
 while(Date.now()<deadline){
  try{
   const [health,roles]=await Promise.all([
    fetch(origin+'/api/health',{signal:AbortSignal.timeout(20000)}),
    fetch(origin+'/api/review/roles',{signal:AbortSignal.timeout(20000)})
   ]);
   if(health.status===200&&roles.status===200){
    const h=await health.json(),r=await roles.json();
    assert.equal(h.environment,'ISOLATED_ACADEMIC_REVIEW');
    assert.equal(h.payments,'integration-pending');
    assert.equal(r.fictionalOnly,true);
    assert.equal(r.roles.length,17);
    assert.deepEqual(r.roles.map(x=>x.key),DEMO_ROLES.map(x=>x.key||x.role));
    if(h.sourceCommit!==expectedSource){
     reason='Hosted review is not yet running the exact accepted source';
     await sleep(4000);
     continue;
    }
    ready=true;break;
   }
   reason='Health '+health.status+', review roles '+roles.status;
  }catch(e){reason=String(e).slice(0,180)}
  await sleep(4000);
 }
 assert.ok(ready,'Live fictional review was not accessible: '+reason);
 // The exact source commit was verified above, rather than relying on
 // an arbitrary sleep that can accidentally examine an older deployment.
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
 await mkdir(output,{recursive:true});
 const page=await browser.newPage({viewport:{width:1450,height:970}});
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.locator('.review-entry-role').first().waitFor({timeout:30000});
 assert.equal(await page.locator('.review-entry-role').count(),17);
 assert.equal(await page.locator('#ips-company-tour').count(),1,
  'IPS manual-start journey dock must be present in review');
 assert.match(await page.locator('#ips-tour-state').innerText(),/IDLE/,
  'Manual-start tour must remain idle until explicitly activated');
 let i=0;
 for(const {role,key=role,label,department,id} of DEMO_ROLES){
  if(i)await page.getByRole('button',{name:'Switch review workspace'}).click();
  if(department)await page.locator('details.review-dept-roles summary').click();
  const choice=page.locator('.review-entry-role[data-id="'+key+'"]');
  await choice.waitFor();await choice.click();
  // Unlike the initial entrance, switching starts with an existing workspace.
  // A generic .workspace wait succeeds immediately on the PREVIOUS identity.
  // Wait for the session actor AND freshly rendered role-specific navigation.
  await page.waitForFunction(async expected=>{
   try{
    const r=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
    if(!r.ok)return false;
    const d=await r.json();
    const sidebar=document.querySelector('.workspace .sidebar');
    if(!sidebar||d.account?.role!==expected.role||
       (expected.id&&d.account?.id!==expected.id)||
       (expected.department&&d.account?.department!==expected.department))return false;
    const expectedNav={
     student:'My quotations',specialist:'Assignments & files',
     manager:'My team',staff:'Support',root:'Command centre',
     'review-staff':'My queue'
    }[expected.role==='staff'&&expected.department&&expected.department!=='client_relations'?'review-staff':expected.role];
    return sidebar.textContent?.includes(expectedNav);
   }catch{return false}
  },{role,id,department},{timeout:20000,polling:160});
  let stableRoleReads=0,observed=null;
  for(let tryCount=0;tryCount<24;tryCount++){
   observed=await page.evaluate(async()=>{
    const r=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
    return {status:r.status,data:await r.json()}
   });
   if(observed.status===200&&observed.data.account?.role===role&&
      (!id||observed.data.account?.id===id)&&
      (!department||observed.data.account?.department===department)){
    stableRoleReads++;
    if(stableRoleReads>=3)break;
   }else stableRoleReads=0;
   await sleep(250);
  }
  assert.equal(stableRoleReads,3,'Role '+role+
   ' never established three consecutive valid authenticated sessions');
  assert.equal(observed.data.account.role,role,'Incorrect actual workroom actor for '+role);
  assert.equal(await page.locator('.sidebar').count(),1,'Real IPS workspace UI missing for '+role);
  assert.equal(await page.locator('.review-entry-role').count(),0,'Chooser should not obscure entered workroom');
  if(role==='root'){
   await page.locator('.sidebar').getByRole('button',{name:'Students',exact:true}).click();
   await page.locator('table.directory-table').waitFor({timeout:15000});
   await page.locator('.sidebar').getByRole('button',{name:'Specialists',exact:true}).click();
   await page.locator('table.directory-table').waitFor({timeout:15000});
  }
  const workbody=page.locator('#workbody');
  await workbody.locator('.boot').waitFor({state:'detached',timeout:20000});
  assert.equal(await workbody.locator('.notice.error').count(),0,
   'An authenticated workroom returned an operating error for '+key);
  assert.ok((await workbody.innerText()).trim().length>=20,
   'A role label is not functional visual evidence: '+key);
  await page.screenshot({path:output+'/'+String(++i).padStart(2,'0')+'-'+key+'.png',
   fullPage:true,animations:'disabled'});
  console.log('IPS_LIVE_ROLE_REVIEW_PASS '+key+' — '+label+', authenticated role-scoped workroom');
 }
 await page.setViewportSize({width:390,height:850});
 // On mobile the owner intentionally opens the accessible native Menu first.
 // A hidden desktop button is not a valid or clickable mobile action.
 await page.locator('details.mobile-nav summary').click();
 const mobileSwitch=page.locator('details.mobile-nav button[data-action="review-switch"]');
 await mobileSwitch.waitFor({state:'visible',timeout:15000});
 await mobileSwitch.click();
 await page.locator('.review-entry-role').first().waitFor({state:'visible',timeout:15000});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 assert.ok(overflow<=7,'Review chooser must fit mobile viewport (overflow '+overflow+')');
 await page.screenshot({path:output+'/06-mobile-switcher.png',fullPage:true});

 // One actual hosted Render case, not disconnected screenshot galleries.
 // A single video records the user-visible manual start and all role handoffs.
 await mkdir(output+'/videos',{recursive:true});
 tourPage=await browser.newPage({viewport:{width:1440,height:940},
  recordVideo:{dir:output+'/videos',size:{width:1280,height:800}}});
 await tourPage.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await tourPage.locator('#ips-company-tour').waitFor({state:'attached',timeout:30000});
 assert.match(await tourPage.locator('#ips-tour-state').textContent(),/IDLE/);
 // The review's idle floating dock is deliberately hidden; the actual owner
 // launches it through IPS's in-header Company tour button.
 await tourPage.locator('.topnav button[data-action="tour-toggle"]').click();
 await tourPage.locator('#ips-company-tour [data-tour-control="start"]')
  .waitFor({state:'visible',timeout:15000});
 // An owner explicitly clicks START. Never automatically start a tour on page load.
 await tourPage.locator('#ips-company-tour [data-tour-control="start"]').click();
 await tourPage.waitForFunction(()=>{
  const text=document.querySelector('#ips-tour-state')?.textContent||'';
  return /^(COMPLETE|FAILED|STOPPED)/.test(text);
 },null,{timeout:210000});
 const result=await tourPage.locator('#ips-tour-state').innerText();
 await tourPage.screenshot({path:output+'/18-connected-hosted-company-journey-'+
  (result==='COMPLETE'?'pass':'fail')+'.png',fullPage:true,animations:'disabled'});
 if(result!=='COMPLETE'){
  const diagnostics=await tourPage.evaluate(async()=>{
   let role='no authenticated role';
   try{const r=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
    if(r.ok)role=(await r.json()).account?.role||role}catch{}
   return {actorRole:role,workspaceRendered:!!document.querySelector('.workspace'),
    reviewButtons:document.querySelectorAll('.review-entry-role').length,
    visibleError:(document.querySelector('.notice.error')?.textContent||'').slice(0,160)};
  });
  console.error('IPS_HOSTED_VISUAL_TOUR_FAILURE_DIAGNOSTICS',JSON.stringify(diagnostics));
 }
 assert.equal(result,'COMPLETE','Hosted application must complete the actual tour: '+result);
 assert.equal(await tourPage.locator('#ips-tour-history .pass').count(),15);
 assert.equal(await tourPage.locator('#ips-tour-history .fail').count(),0);
 const downloadPromise=tourPage.waitForEvent('download',{timeout:15000});
 await tourPage.locator('#ips-company-tour [data-tour-control="export"]').click();
 const download=await downloadPromise;
 const dest=output+'/18-hosted-connected-company-proof.json';
 await download.saveAs(dest);
 const proof=JSON.parse(await readFile(dest,'utf8'));
 assert.equal(proof.status,'COMPLETE');
 assert.equal(proof.totalStages,15);
 assert.equal(proof.passed,15);
 assert.equal(proof.actualPaymentsVerified,false);
 assert.equal(proof.realResendVerified,false);
 assert.equal(proof.realTelegramVerified,false);
 assert.ok(proof.quoteId&&proof.commissionId);
 assert.ok(proof.results.every(x=>x.status==='PASS'&&
  x.commissionId===proof.commissionId || x.status==='PASS'&&x.step<4));
 const video=tourPage.video();
 await tourPage.close();tourPage=null;
 assert.ok(video,'Missing actual hosted whole-company recording');
 const videoPath=await video.path(),metadata=await stat(videoPath);
 assert.ok(metadata.size>50000,'Hosted company recording is empty');
 const sha=createHash('sha256').update(await readFile(videoPath)).digest('hex');
 await writeFile(output+'/18-hosted-tour-video-provenance.json',JSON.stringify({
  source:expectedSource,
  environment:'HOSTED_RENDER_SYNTHETIC_ATLAS',runId:proof.runId,
  video:basename(videoPath),sha256:sha,bytes:metadata.size,
  quoteId:proof.quoteId,commissionId:proof.commissionId,
  stages:proof.passed,realPayments:false,providerReceiptsVerified:false
 },null,2)+'\n');
 console.log('IPS_HOSTED_ACADEMIC_FIFTEEN_STAGE_VISUAL_JOURNEY_GREEN '+JSON.stringify({
  runId:proof.runId,commissionId:proof.commissionId,roleHandoffs:15,
  videoBytes:metadata.size,sha256:sha,realPayments:false
 }));
 console.log('IPS_LIVE_REVIEW_SEVENTEEN_ROLES_GREEN; genuine role and department sessions, responsive selector, fictional database.');
}catch(err){
 console.error('IPS_LIVE_REVIEW_ROLE_ACCESS_FAIL',err?.stack||String(err));
 process.exitCode=1;
}finally{try{await tourPage?.close()}catch{}try{await browser?.close()}catch{}}
