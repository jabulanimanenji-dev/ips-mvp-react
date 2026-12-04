/* Positive Specialist departure after actual accepted work is transferred to new fictional coverage. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import mongoose from 'mongoose';
import {hashPassword} from '../src/security.mjs';
import {SPECIALIST_AGREEMENT_VERSION} from '../src/specialist-agreement.mjs';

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
 const db=con.db,accounts=db.collection('academic_accounts'),jobs=db.collection('academic_commissions'),fee=db.collection('academic_specialist_compensation');
 const pw='OnlyFictionalStaff2026!',stamp=new Date();
 const fixture=(id,name,role,department,extra={})=>({id,name,role,department,email:id.toLowerCase()+'@example.org',
  verified:true,status:'active',approved:role==='specialist',synthetic:true,passwordHash:hashPassword(pw),sessionVersion:1,
  createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace',...extra});
 const professional={availabilityStatus:'available',maxConcurrentCases:2,turnaroundDays:5,activeAssignments:0,
  expertise:['academic-editing'],specialistAgreementVersion:SPECIALIST_AGREEMENT_VERSION};
 const departing=fixture('SPC-FICTIONAL-RETIREMENT','Fictional Departing Specialist','specialist','specialist',professional);
 const incoming=fixture('SPC-FICTIONAL-REPLACEMENT','Fictional Qualified Replacement','specialist','specialist',{...professional,specialistAgreementVersion:'retired-fictitious-version'});
 const owner=fixture('STU-COVERAGE-OWNER','Fictional Coverage Student','student','student');
 const network=fixture('EMP-COVERAGE-NET','Fictional Specialist Network Manager','manager','specialist_network');
 const other=fixture('EMP-COVERAGE-OTHER','Fictional Unrelated Manager','manager','client_relations');
 await accounts.insertMany([departing,incoming,owner,network,other]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:process.env.IPS_BROWSER_CHANNEL||'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,dc,ic,nc,oc,sc]=await Promise.all(Array.from({length:6},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD),dp=await signIn(dc,departing.email,pw),ip=await signIn(ic,incoming.email,pw);
 const np=await signIn(nc,network.email,pw);await signIn(oc,other.email,pw);await signIn(sc,owner.email,pw);
 const makeJob=(suffix)=>({id:'IPS-A-FICTIONAL-DEPARTURE-'+suffix,quoteId:'IPS-Q-FICTIONAL-DEPARTURE-'+suffix,studentId:owner.id,specialistId:'',
  serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',subject:'Fictional academic coverage '+suffix,
  academicLevel:'Undergraduate',requirements:'Practice editorial support on fictional independent text.',
  deliverables:'Fictional language guidance only.',deadline:new Date(Date.now()+21*86400000).toISOString().slice(0,10),
  priceMinor:30000,currency:'PLN',paymentStatus:'synthetic_test_only',evaluationPayment:true,
  status:'ready_for_assignment',revisionCount:0,createdAt:stamp,updatedAt:stamp,
  milestones:[{name:'Specialist assignment',status:'pending',at:null}]});
 const active=makeJob('ACTIVE'),pending=makeJob('PENDING');
 await jobs.insertMany([active,pending]);
 const issuerBody={feeMinor:12000,terms:'Fictional voluntary editorial support with a written deadline and no misrepresentation.'};
 const endpoints=id=>'/academic/commissions/'+id;
 const offering=(id,s)=>call(rc,endpoints(id)+'/assignment-offer',201,{specialistId:s,...issuerBody});
 await call(rc,endpoints(active.id)+'/assignment-offer',409,{specialistId:incoming.id,...issuerBody});
 await call(ic,'/specialist/agreement/accept',400,{specialistAgreementVersion:'retired-fictitious-version',
  specialistSignature:incoming.name,specialistAgreementAccepted:true});
 await ip.locator('.sidebar [data-tab=profile]').click();
 const agreement=ip.locator('form[data-form=specialist-agreement]');
 await agreement.locator('[name=specialistSignature]').fill(incoming.name);
 await agreement.locator('[name=specialistAgreementAccepted]').check();
 const acceptedAgreement=await postWithUI(ip,'/specialist/agreement/accept',()=>agreement.getByRole('button',{name:'Accept current agreement'}).click());
 assert.equal(acceptedAgreement.agreementVersion,SPECIALIST_AGREEMENT_VERSION);
 assert.equal((await accounts.findOne({id:incoming.id})).specialistAgreementVersion,SPECIALIST_AGREEMENT_VERSION);
 const expertise=ip.locator('form[data-form=expertise-change]');
 await expertise.locator('[name=expertise][value=translation]').check();
 await expertise.locator('[name=reason]').fill('Fictional additional translation credential request for independent Specialist Network verification.');
 const proposed=await postWithUI(ip,'/specialist/expertise-change',()=>expertise.getByRole('button',{name:'Request professional review'}).click(),202);
 assert.deepEqual(proposed.currentExpertise,['academic-editing']);
 const expertPath='/administration/people/'+incoming.id+'/expertise-review';
 const expertDecision={decision:'approve',proposalId:proposed.proposal.id,
  reviewNote:'Fictional translation scope verified independently before changing eligibility.',credentialEvidenceReviewed:true};
 await call(oc,expertPath,403,expertDecision);
 await call(nc,expertPath,400,{...expertDecision,credentialEvidenceReviewed:false});
 await np.locator('.sidebar [data-tab=specialists]').click();
 await np.locator('[data-action=person-manage][data-id="'+incoming.id+'"]').click();
 const review=np.locator('form[data-form=expertise-review]');
 await review.locator('[name=reviewNote]').fill(expertDecision.reviewNote);
 await review.locator('[name=credentialEvidenceReviewed]').check();
 const granted=await postWithUI(np,expertPath,()=>review.getByRole('button',{name:'Record expertise decision'}).click());
 assert.deepEqual(granted.currentExpertise,['academic-editing','translation']);
 await offering(active.id,departing.id);
 async function accept(page,id){
  await page.locator('.sidebar [data-tab=commissions]').click();
  const offer=page.locator('form[data-form=assignment-decision]').filter({has:page.locator('input[value="'+id+'"]')});
  await offer.waitFor();
  await offer.locator('[name=decision]').selectOption('accept');
  const submit=offer.getByRole('button',{name:'Send my decision'});
  return postWithUI(page,endpoints(id)+'/assignment-decision',()=>submit.click());
 }
 await accept(dp,active.id);
 await offering(pending.id,departing.id);
 const exactFee=await fee.findOne({commissionId:active.id,specialistId:departing.id});
 assert.equal(exactFee.status,'accepted');
 const directory=async()=>{
  await rp.locator('.sidebar [data-tab=specialists]').click();
  const back=rp.locator('[data-action=close-case]').first();
  if(await back.isVisible())await back.click();
  const search=rp.locator('[data-directory-search]');
  await search.fill(departing.email);
  await rp.locator('[data-action=directory-apply]').click();
  const btn=rp.locator('[data-action=person-manage][data-id="'+departing.id+'"]');
  await btn.click();
  await rp.getByRole('heading',{name:'Specialist availability and continuity'}).waitFor();
 };
 const person='/administration/people/'+departing.id,pauseReason='Fictional documented leave: stop new offers but retain the current accepted assignment.';
 await call(oc,person+'/pause-allocations',403,{reason:pauseReason});
 await call(nc,person+'/offboard',403,{reason:pauseReason});
 await directory();
 const pause=rp.locator('[data-form=specialist-pause]');
 await pause.locator('[name=reason]').fill(pauseReason);
 const paused=await postWithUI(rp,person+'/pause-allocations',()=>pause.getByRole('button',{name:/pause new allocations/i}).click());
 assert.equal(paused.withdrawn,1);
 assert.equal((await jobs.findOne({id:pending.id})).status,'ready_for_assignment');
 assert.equal((await jobs.findOne({id:active.id})).specialistId,departing.id);
 await call(dc,endpoints(pending.id)+'/assignment-decision',409,{decision:'accept',offerVersion:1});
 await call(rc,person+'/offboard',409,{reason:'This departure cannot proceed with an unchanged accepted assignment.'});
 await rp.screenshot({path:join(out,'01-accepted-work-blocks-permanent-departure.png')});
 const current=await jobs.findOne({id:active.id});
 const reallocate='/operations/'+active.id+'/reallocate';
 const handover={confirmedAssignmentChange:true,expectedStatus:current.status,expectedSpecialistId:departing.id,
  expectedAssignmentVersion:current.assignmentVersion,reason:'Fictional confirmed continuity handover preserving the original agreed fee and academic obligations.'};
 await call(nc,reallocate,403,handover);
 await call(rc,reallocate,200,handover);
 await offering(active.id,incoming.id);
 await accept(ip,active.id);
 const replacement=await jobs.findOne({id:active.id});
 assert.equal(replacement.specialistId,incoming.id);
 assert.equal(replacement.assignmentReplacementHistory.at(-1).compensationRecordId,exactFee.id);
 assert.deepEqual(await fee.findOne({id:exactFee.id}),exactFee);
 const replacementFee=await db.collection('academic_specialist_replacement_compensation').findOne({commissionId:active.id,specialistId:incoming.id});
 assert.ok(replacementFee&&replacementFee.id!==exactFee.id);
 await call(dc,endpoints(active.id),403);
 await directory();
 const offboard=rp.locator('[data-form=people-offboard]');
 await offboard.locator('[name=reason]').fill('Fictional permanent departure after replacement accepts the same work; preserve all original records.');
 await rp.screenshot({path:join(out,'02-root-verifies-clear-before-departure.png')});
 const result=await postWithUI(rp,person+'/offboard',()=>offboard.getByRole('button',{name:'Offboard Specialist and retain records'}).click());
 assert.equal(result.recordsPreserved,true);assert.equal(result.sessionsRevoked,true);
 await call(dc,'/session',401);
 await call(dc,'/auth/login',403,{email:departing.email,password:pw});
 await call(rc,person+'/offboard',409,{reason:'Duplicate fictional permanent departure must not change earlier audit records.'});
 assert.equal((await accounts.findOne({id:departing.id})).status,'disabled');
 assert.equal((await jobs.findOne({id:active.id})).specialistId,incoming.id);
 assert.deepEqual(await fee.findOne({id:exactFee.id}),exactFee);
 await call(sc,endpoints(active.id),200);await call(ic,endpoints(active.id),200);
 assert.ok(await db.collection('academic_audit_events').findOne({ref:departing.id,action:'academic_specialist_offboarded','details.acceptedFeeRecordsPreserved':true}));
 await writeFile(join(out,'specialist-continuity-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,caseId:active.id,unacceptedOfferWithdrew:true,activeWorkBlockedDeparture:true,acceptedReplacement:true,
  renewedAgreementRequired:true,expertiseIndependentlyReviewed:true,formerSessionAndLoginDenied:true,originalAcceptedFeeUnchanged:true,independentNewFee:true,specialistRecordRetained:true,externalMessagesSent:false
 },null,2)+String.fromCharCode(10));
 console.log('IPS_SPECIALIST_CONTINUITY_GREEN: actual accepted handover, positive authorized departure and retained records.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
