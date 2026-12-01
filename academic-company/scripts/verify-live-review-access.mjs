// Actual browser acceptance of PUBLIC REVIEW deployment, not a local mock.
// Only fictional records are accessed; never logs passwords or real customer data.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {EVAL_REVIEW_URL,DEMO_ROLES} from '../src/review-access-gate.mjs';
const origin=EVAL_REVIEW_URL;
const output='academic-browser-evidence/review-workspaces';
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
    ready=true;break;
   }
   reason='Health '+health.status+', review roles '+roles.status;
  }catch(e){reason=String(e).slice(0,180)}
  await sleep(4000);
 }
 assert.ok(ready,'Live fictional review was not accessible: '+reason);
 // This job starts on the SAME company-branch push as Render's automatic
 // deployment. Never inspect sessions while an old container is draining.
 await sleep(55000);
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
     manager:'My team',staff:'Support',root:'Command centre'
    }[expected.role];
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
  await page.screenshot({path:output+'/'+String(++i).padStart(2,'0')+'-'+key+'.png',
   fullPage:true,animations:'disabled'});
  console.log('IPS_LIVE_ROLE_REVIEW_PASS '+key+' — '+label+', authenticated role-scoped workroom');
 }
 await page.setViewportSize({width:390,height:850});
 await page.getByRole('button',{name:'Switch review workspace'}).click();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 assert.ok(overflow<=7,'Review chooser must fit mobile viewport (overflow '+overflow+')');
 await page.screenshot({path:output+'/06-mobile-switcher.png',fullPage:true});
 console.log('IPS_LIVE_REVIEW_SEVENTEEN_ROLES_GREEN; genuine role and department sessions, responsive selector, fictional database.');
}catch(err){
 console.error('IPS_LIVE_REVIEW_ROLE_ACCESS_FAIL',err?.stack||String(err));
 process.exitCode=1;
}finally{try{await browser?.close()}catch{}}
