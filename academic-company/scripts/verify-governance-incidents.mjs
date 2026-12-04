/* Four fictional Governance incidents through the actual role workspaces and an isolated MongoDB. */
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
 const db=con.db,accounts=db.collection('academic_accounts'),audit=db.collection('academic_audit_events');
 const pw='OnlyFictionalStaff2026!',stamp=new Date();
 const fixture=(id,name,role,department,contactPreference='email')=>({id,name,role,department,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',approved:false,synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference});
 const student=fixture('STU-INCIDENT-OWNER','Fictional Incident Reporter','student','student');
 const unrelated=fixture('STU-INCIDENT-OTHER','Unrelated Fictional Recipient','student','student');
 const gov=fixture('EMP-INCIDENT-GOV','Fictional Assigned Governance Reviewer','manager','governance');
 const otherGov=fixture('EMP-INCIDENT-GOV2','Fictional Implicated Governance Reviewer','manager','governance');
 const relations=fixture('EMP-INCIDENT-REL','Fictional Ordinary Support Staff','staff','client_relations');
 const manager=fixture('EMP-INCIDENT-REL-MGR','Fictional Client Relations Manager','manager','client_relations');
 relations.managerId=manager.id;
 await accounts.insertMany([student,unrelated,gov,otherGov,relations,manager]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,sc,gc,uc,xc,lc]=await Promise.all(Array.from({length:6},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD),sp=await signIn(sc,student.email,pw),gp=await signIn(gc,gov.email,pw);
 await signIn(uc,unrelated.email,pw);await signIn(xc,otherGov.email,pw);await signIn(lc,relations.email,pw);
 const support=p=>p.locator('.sidebar [data-tab=support]').click();
 const open=async(p,id)=>{
  await support(p);
  const target=p.locator('[data-action=support-open][data-id="'+id+'"]');
  if(await p.getByText('Support case '+id,{exact:true}).isVisible())return;
  if(!await target.isVisible()){
   const back=p.locator('[data-action=close-case]').first();if(await back.isVisible())await back.click();
  }
  await target.click();
  await p.getByRole('heading',{name:'Support case '+id,exact:true}).waitFor();
 };
 const items=[
  ['X17','incident_internal_access','access_review'],
  ['X18','incident_wrong_recipient','delivery_stopped'],
  ['X23','incident_impersonation','trusted_channel'],
  ['X24','incident_privacy_exposure','exposure_restricted']
 ];
 const cases=[];
 for(const [scenario,category,action] of items){
  await support(sp);
  const newForm=sp.locator('[data-form=support]');
  if(!await newForm.isVisible()){const back=sp.locator('[data-action=close-case]').first();if(await back.isVisible())await back.click()}
  await newForm.locator('[name=category]').selectOption(category);
  await newForm.locator('[name=subject]').fill('Fictional confidential report '+scenario);
  await newForm.locator('[name=message]').fill('Fictional concern reported without including any credentials or another person’s data.');
  const t=(await postWithUI(sp,'/support',()=>newForm.getByRole('button',{name:'Send message',exact:true}).click(),201)).ticket;
  assert.deepEqual(t.securityIncident,{status:'reported'});
  const path='/support/'+t.id,body={action,note:'Fictional private reviewer evidence reference '+scenario,recordChecked:true};
  const assign={conflictChecked:true,reason:'Fictional documented conflict check independent from the original report.'};
  await call(uc,path,404);await call(lc,path,404);await call(gc,path,404);
  await call(gc,path+'/incident-containment',403,body);
  await call(rc,path+'/assign',403,{...assign,assigneeId:env.ROOT_EMAIL});
  await call(rc,path+'/assign',403,{...assign,assigneeId:otherGov.id,implicatedActorId:otherGov.id});
  await open(rp,t.id);
  const rootAssign=rp.locator('[data-form=support-assign]');
  await rootAssign.locator('[name=assigneeId]').selectOption(gov.id);
  await rootAssign.locator('[name=implicatedActorId]').fill(otherGov.id);
  await rootAssign.locator('[name=reason]').fill(assign.reason);
  await rootAssign.locator('[name=conflictChecked]').check();
  await postWithUI(rp,path+'/assign',()=>rootAssign.getByRole('button',{name:'Assign independent reviewer'}).click());
  await call(xc,path,404);await call(xc,path+'/incident-containment',403,body);await call(lc,path+'/incident-containment',403,body);
  await call(rc,path+'/incident-containment',403,body);
  await call(gc,path+'/reply',409,{message:'No response until containment is recorded.'});
  await call(gc,path+'/resolve',409,{outcome:'An unsupported premature review closure attempt.'});
  await call(gc,path+'/incident-containment',400,{...body,action:'other',recordChecked:true});
  await call(gc,path+'/incident-containment',400,{...body,recordChecked:false});
  await open(gp,t.id);
  const contain=gp.locator('[data-form=support-incident-containment]');
  await contain.locator('[name=note]').fill(body.note);await contain.locator('[name=recordChecked]').check();
  if(scenario==='X18')await gp.screenshot({path:join(out,'01-wrong-recipient-containment.png')});
  const contained=await postWithUI(gp,path+'/incident-containment',()=>contain.getByRole('button',{name:'Record verified containment'}).click());
  assert.equal(contained.externalNoticeSent,false);
  assert.equal(contained.ticket.securityIncident.status,'containment_recorded');
  assert.match(contained.ticket.securityIncident.trail[0].reportSha256,/^[a-f0-9]{64}$/);
  await call(gc,path+'/incident-containment',409,body);
  await call(sc,path+'/resolve',403,{outcome:'Reporter cannot decide this investigation.'});
  const safeReply='Fictional update: the case is being handled inside the verified workspace.';
  const reply=gp.locator('[data-form=support-reply]');
  await reply.locator('[name=message]').fill(safeReply);
  await postWithUI(gp,path+'/reply',()=>reply.getByRole('button',{name:'Send secure reply'}).click());
  const resolve=gp.locator('[data-form=support-review-resolve]');
  const publicOutcome='Fictional report reviewed; the safe next steps are available in this workspace.';
  const privateRationale='Fictional confidential disposition evidence reference '+scenario;
  const referral=scenario==='X24';
  await resolve.locator('[name=outcome]').fill(publicOutcome);
  await resolve.locator('[name=incidentResult]').selectOption('contained');
  await resolve.locator('[name=incidentNotice]').selectOption(referral?'referred_to_authorized_owner':'not_required_in_review');
  await resolve.locator('[name=incidentDecisionNote]').fill(privateRationale);
  const result=await postWithUI(gp,path+'/resolve',()=>resolve.getByRole('button',{name:'Conclude independent review'}).click());
  assert.equal(result.ticket.status,'closed');
  if(referral){
   assert.equal(result.ticket.securityIncident.status,'notice_review_pending');
   const blocked=await call(sc,path+'/reopen',409,{reason:'This fictional new issue requires another look.'});
   assert.match(blocked.error,/notification decision/);
   await call(gc,path+'/incident-notice-review',403,{finding:'no_notice_determined',note:privateRationale});
   const queues=(await call(rc,'/administration/queues',200)).queues;
   assert.ok(queues.find(q=>q.name==='Incident notification decisions').items.some(r=>r.id===t.id));
   await rp.reload();await open(rp,t.id);
   const review=rp.locator('[data-form=support-incident-notice-review]');
   await review.locator('[name=finding]').selectOption('no_notice_determined');
   await review.locator('[name=note]').fill('Fictional Root notification decision based on reviewed non-production evidence.');
   await rp.screenshot({path:join(out,'02-authorized-notification-decision.png')});
   const decision=await postWithUI(rp,path+'/incident-notice-review',()=>review.getByRole('button',{name:'Record authorized decision'}).click());
   assert.equal(decision.externalNoticeSent,false);
   assert.equal(decision.ticket.securityIncident.status,'notice_decided');
   await call(rc,path+'/incident-notice-review',409,{finding:'no_notice_determined',note:privateRationale});
  }
  const visible=(await call(sc,path,200)).ticket;
  assert.equal(visible.securityIncident.status,referral?'notice_decided':'review_recorded');
  assert.ok(visible.replies.some(r=>r.message.includes(publicOutcome)));
  const serialized=JSON.stringify(visible);
  for(const secret of [privateRationale,body.note,otherGov.id,assign.reason,'reportSha256'])assert.ok(!serialized.includes(secret),secret);
  await open(sp,t.id);
  if(scenario==='X24')await sp.screenshot({path:join(out,'03-reporter-sees-only-safe-result.png')});
  if(scenario==='X17'){
   const reopen=sp.locator('[data-form=support-reopen]');
   await reopen.locator('[name=reason]').fill('Fictional follow-up with changed incident circumstances.');
   const opened=await postWithUI(sp,path+'/reopen',()=>reopen.getByRole('button',{name:'Reopen support case'}).click());
   assert.equal(opened.ticket.securityIncident.status,'reported');
   await call(gc,path+'/resolve',409,{outcome:publicOutcome});
   const again=await call(gc,path+'/incident-containment',200,body);
   assert.equal(again.ticket.securityIncident.trail.at(-2).kind,'reopened');
   assert.equal(again.ticket.securityIncident.trail.filter(s=>s.kind==='containment_recorded').length,2);
  }
  const notices=await db.collection('academic_notifications').find({message:{$regex:t.id}}).toArray();
  assert.ok(notices.length>=4);
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({notificationId:{$in:notices.map(n=>n.id)}}),0);
  assert.ok(await audit.findOne({ref:t.id,action:'academic_security_containment_recorded',actorId:gov.id,'details.action':action}));
  assert.ok(await audit.findOne({ref:t.id,action:'academic_security_review_recorded',actorId:gov.id}));
  assert.ok(!JSON.stringify(await audit.find({ref:t.id}).toArray()).includes(privateRationale));
  cases.push({scenario,caseId:t.id,category,action,reporterProjectionSafe:true,outboundJobs:0,conflictedActorsDenied:true});
 }
 await writeFile(join(out,'security-incident-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,cases,sameCaseReopened:true,rootNoticeDecision:true,
  realMongo:true,externalNoticeSent:false,providerActivation:false,automaticRevocationOfUnverifiedExternalAccess:false,newIndividualAdmissions:false
 },null,2)+String.fromCharCode(10));
 console.log('IPS_GOVERNANCE_INCIDENT_GREEN: four role journeys; private evidence, scoped authority, hold, verified workspace and an authorized decision with no external transmission.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
