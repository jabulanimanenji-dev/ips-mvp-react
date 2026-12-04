/* Owner-visible workforce qualification, Chrome and disposable MongoDB only. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import mongoose from 'mongoose';
import {hashPassword} from '../src/security.mjs';

const origin='http://127.0.0.1:18122', dbName='ips_academic_sandbox';
const env={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 IPS_ACADEMIC_LOCAL_TOUR_TEST:'true',IPS_ACADEMIC_TEST_SETTLEMENT:'false',
 IPS_REVIEW_PERSISTENT_ATLAS:'false',IPS_REVIEW_PUBLIC_ENTRY:'false',
 PORT:'18122',PUBLIC_APP_URL:origin,MONGODB_URI:'mongodb://127.0.0.1:27017/'+dbName,
 ROOT_EMAIL:'nyoro.workforce-check@example.org',ROOT_PASSWORD:'OnlyFictionalRoot2026!',
 SESSION_SECRET:'test-only-workforce-isolated-session-cookie-signature-2026',
 RESEND_API_KEY:'',TELEGRAM_BOT_TOKEN:'',STRIPE_SECRET_KEY:'',IPS_CLAMAV_HOST:'',R2_ENDPOINT:'',
 RENDER_GIT_COMMIT:process.env.GITHUB_SHA||''};
assert.match(env.RENDER_GIT_COMMIT,/^[0-9a-f]{40}$/);
const out=process.env.IPS_TOUR_EVIDENCE_DIRECTORY||'academic-workforce-evidence';
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,['src/app.mjs'],{env,stdio:['ignore','pipe','pipe']});
let logs='', con, browser;
for(const stream of [server.stdout,server.stderr])stream.on('data',d=>logs=(logs+String(d)).slice(-2800));
const poll=async(f,label)=>{for(let i=0;i<100;i++){const v=await f();if(v)return v;await delay(200)}throw Error(label)};
const pass=[];
function verified(title){pass.push(title);console.log('PASS WORKFORCE '+title)}
async function call(actor,path,status,body){
 const r=await actor.request.fetch(origin+'/api'+path,body?{
  method:'POST',data:body,headers:{Origin:origin}}:{});
 const data=await r.json();assert.equal(r.status(),status,path+': '+JSON.stringify(data));return data;
}
async function signIn(context,email,password){
 const p=await context.newPage();p.on('dialog',d=>d.accept());
 await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await p.getByRole('button',{name:'Login',exact:true}).click();
 await p.locator('input[name=email]').fill(email);
 await p.locator('input[name=password]').fill(password);
 const [r]=await Promise.all([p.waitForResponse(r=>r.url()===origin+'/api/auth/login'&&r.request().method()==='POST'),
  p.getByRole('button',{name:'Open my IPS workspace'}).click()]);
 assert.equal(r.status(),200,await r.text());await p.locator('.workspace').waitFor();
 return p;
}
const postWithUI=async(p,path,click,status=200)=>{
 const [r]=await Promise.all([p.waitForResponse(x=>new URL(x.url()).pathname==='/api'+path&&x.request().method()==='POST'),click()]);
 assert.equal(r.status(),status,await r.text());return r.json();
};
try{
 await poll(async()=>{try{const r=await fetch(origin+'/api/health');return r.ok&&(await r.json()).ready}catch{return false}},'Server not ready: '+logs);
 con=await mongoose.createConnection(env.MONGODB_URI).asPromise();
 const accounts=con.db.collection('academic_accounts'), jobs=con.db.collection('academic_commissions'), audit=con.db.collection('academic_audit_events');
 const pw='OnlyFictionalStaff2026!', stamp=new Date();
 const fixture=(id,name,role,department,managerId='')=>({id,name,role,department,managerId,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',approved:false,synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace'});
 const former=fixture('EMP-WORKFORCE-CR','Fictional Client Relations Manager','manager','client_relations');
 const next=fixture('EMP-WORKFORCE-QA','Fictional Quality Manager','manager','quality_assurance');
 const wrong=fixture('EMP-WORKFORCE-GOV','Fictional Governance Manager','manager','governance');
 const worker=fixture('EMP-WORKFORCE-CHANGE','Fictional Workforce Change Associate','staff','client_relations',former.id);
 const student=fixture('STU-WORKFORCE-CHECK','Fictional Student','student','');
 await accounts.insertMany([former,next,wrong,worker,student]);
 const caseRow={id:'IPS-A-WORKFORCE-OPEN',quoteId:'IPS-Q-WORKFORCE-OPEN',subject:'Fictional academic editorial case retained by IPS',serviceId:'academic-editing',serviceName:'Academic editing',
  studentId:student.id,coordinatorId:worker.id,coordinatorManagerId:former.id,
  status:'specialist_assigned',paymentStatus:'synthetic_test_only',createdAt:stamp,updatedAt:stamp,synthetic:true};
 await jobs.insertOne({...caseRow});
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,fc,nc,wc,sc]=await Promise.all(Array.from({length:5},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD);
 const fp=await signIn(fc,former.email,pw), np=await signIn(nc,next.email,pw);
 await signIn(wc,worker.email,pw);await signIn(sc,student.email,pw);
 const end='/administration/people/'+worker.id;
 const payload={destination:'staff:quality_assurance:'+next.id,revision:0,
  reason:'Fictional Root reviews the secure transfer of this employee to Quality Assurance.',reviewedCoverage:true};
 await call(wc,'/academic/commissions/'+caseRow.id,200);
 await call(rc,end+'/workforce-change',409,payload);
 await call(fc,end+'/workforce-change',403,payload);
 await call(sc,end+'/workforce-change',403,payload);
 await call(rc,'/administration/people/'+encodeURIComponent(env.ROOT_EMAIL)+'/workforce-change',403,payload);
 await call(rc,'/administration/people/'+student.id+'/workforce-change',403,payload);
 verified('Active employee, manager escalation, Student escalation and changing Nyoro or Student authority are denied');
 const show=async(p,id)=>{
  await p.locator('.sidebar [data-tab=workforce]').click();
  await p.locator('[data-action=person-manage][data-id="'+id+'"]').click();
  await p.getByRole('heading',{name:/Manage IPS person/}).waitFor();
 };
 const openTools=async()=>{
  const summary=rp.locator('details.account-security-tools > summary');
  if(!await rp.locator('details.account-security-tools').evaluate(el=>el.open))await summary.click();
 };
 const accountDecision=async(suspend)=>{
  await openTools();
  await rp.getByRole('button',{name:suspend?'Suspend account':'Reactivate account',exact:true}).click();
  await postWithUI(rp,end+'/decision',()=>rp.getByRole('button',{
   name:suspend?'Confirm suspension':'Confirm reactivation',exact:true}).click());
 };
 await show(rp,worker.id);await openTools();
 await accountDecision(true);
 await call(wc,'/session',401);
 const authority=rp.getByRole('heading',{name:'Review department or role change'});
 await authority.waitFor();assert.equal(await rp.locator('[data-form=people-workforce-change]').count(),0);
 await call(rc,end+'/workforce-change',409,payload);
 verified('Suspension revokes the existing browser session and live case ownership blocks the move');
 await rp.screenshot({path:join(out,'01-coverage-gate.png')});
 const handover=rp.locator('form[data-form=people-handover]');
 await handover.locator('select').selectOption(former.id);
 await handover.locator('textarea').fill('Fictional staff handover leaves this exact open academic case with its existing manager.');
 await postWithUI(rp,end+'/handover',()=>handover.getByRole('button',{name:'Transfer active responsibilities'}).click());
 const form=rp.locator('form[data-form=people-workforce-change]');
 await form.waitFor();
 await call(rc,end+'/workforce-change',409,{...payload,destination:'staff:quality_assurance:'+wrong.id});
 await call(rc,end+'/workforce-change',400,{...payload,destination:'root:governance'});
 await call(rc,end+'/workforce-change',400,{...payload,reviewedCoverage:false});
 await call(rc,end+'/workforce-change',409,{...payload,destination:'staff:client_relations:'+former.id});
 const decision=async(dest,reason)=>{
  await form.locator('select').selectOption(dest);
  await form.locator('textarea').fill(reason);
  await form.locator('input[type=checkbox]').check();
  await postWithUI(rp,end+'/workforce-change',()=>form.getByRole('button',{name:'Record authority change'}).click());
 };
 await decision(payload.destination,payload.reason);
 await rp.getByText('Workforce change recorded. The employee is still suspended.',{exact:false}).waitFor();
 let saved=await accounts.findOne({id:worker.id});
 assert.deepEqual([saved.role,saved.department,saved.managerId,saved.status,saved.workforceRevision],
  ['staff','quality_assurance',next.id,'suspended',1]);
 assert.equal(saved.email,worker.email);assert.equal(saved.passwordHash,worker.passwordHash);
 assert.equal((await jobs.findOne({id:caseRow.id})).coordinatorId,former.id);
 await call(fc,end+'/history',403);await call(nc,end+'/history',200);
 await call(rc,end+'/workforce-change',409,{...payload,destination:'manager:quality_assurance'});
 await rp.screenshot({path:join(out,'02-transfer-recorded.png')});
 verified('Root transfers the same identity through the visible coverage form; prior manager access is removed');
 // Emulate an in-flight legacy assignment finishing after the transfer. The
 // running application, not the test, must recover the stale prior scope.
 const late={...caseRow,id:'IPS-A-WORKFORCE-LATE',quoteId:'IPS-Q-WORKFORCE-LATE'};
 await jobs.insertOne(late);
 await poll(async()=>{const p=await jobs.findOne({id:late.id});return p.coordinatorId===env.ROOT_EMAIL&&p.caseOwnershipHistory?.at(-1)?.department==='client_relations'},
  'Late old-department ownership was not recovered');
 assert.equal((await jobs.findOne({id:late.id})).status,late.status);
 verified('Background reconciliation safely returns a late prior-department obligation without changing case status');
 const activate=async()=>{
  await accountDecision(false);
  await rp.getByText('Governed account decision recorded.',{exact:true}).waitFor();
 };
 await activate();
 const transferred=await browser.newContext();await signIn(transferred,worker.email,pw);
 const {account:ts}=await call(transferred,'/session',200);
 assert.deepEqual([ts.role,ts.department,ts.managerId],['staff','quality_assurance',next.id]);
 await call(transferred,'/academic/commissions/'+caseRow.id,403);
 await call(transferred,'/administration/people',403);
 await call(fc,'/academic/commissions/'+caseRow.id,200);
 await accountDecision(true);
 await call(transferred,'/session',401);
 await decision('manager:quality_assurance','Fictional Root approves the independently documented Quality Assurance Manager appointment.');
 await rp.getByText('Workforce change recorded. The employee is still suspended.',{exact:false}).waitFor();
 saved=await accounts.findOne({id:worker.id});assert.deepEqual([saved.role,saved.managerId,saved.status,saved.workforceRevision],['manager','','suspended',2]);
 await activate();
 const promoted=await browser.newContext();await signIn(promoted,worker.email,pw);
 const {account:ps}=await call(promoted,'/session',200);
 assert.deepEqual([ps.role,ps.department,ps.managerId],['manager','quality_assurance','']);
 await call(promoted,'/administration/people',200);
 const ro=await call(rc,end+'/history',200);
 const changes=ro.history.filter(h=>h.action==='academic_workforce_authority_changed');
 assert.equal(changes.length,2);assert.equal(changes[0].change.from.role,'staff');assert.equal(changes[0].change.to.role,'manager');
 assert.equal(await audit.countDocuments({ref:worker.id,action:'academic_workforce_authority_changed',actorId:env.ROOT_EMAIL}),2);
 await rp.screenshot({path:join(out,'03-promotion-audit.png')});
 verified('Promotion requires separate reactivation, revokes old staff access and records both governed decisions');
 const reporter=fixture('EMP-WORKFORCE-REPORT','Fictional Continuing QA Associate','staff','quality_assurance',worker.id);
 await accounts.insertOne(reporter);
 await accountDecision(true);
 await call(promoted,'/session',401);
 await call(rc,end+'/workforce-change',409,{...payload,revision:2});
 assert.equal((await accounts.findOne({id:reporter.id})).managerId,worker.id);
 verified('A manager with direct reports cannot be demoted or transferred until every report has coverage');
 await writeFile(join(out,'workforce-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,scenarios:['H06','H14'],passed:pass,
  witness:'Chrome, isolated real MongoDB, fictional identities; baseline records and business state preserved',
  ownerAcceptance:false,hosted:false,liveProviders:false,livePayments:false
 },null,2)+'\n');
 console.log('IPS_WORKFORCE_UI_DATABASE_GREEN '+pass.length+' qualified assertions groups');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
