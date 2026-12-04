/* Isolated credential verification hold: exact evidence, authority and refusal assurance. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import mongoose from 'mongoose';
import {hashPassword} from '../src/security.mjs';
import {SPECIALIST_AGREEMENT} from '../src/specialist-agreement.mjs';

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
 const db=con.db,accounts=db.collection('academic_accounts'),pw='OnlyFictionalStaff2026!',stamp=new Date();
 const fixture=(id,name,role,department,extra={})=>({id,name,role,department,email:id.toLowerCase()+'@example.org',
  verified:true,status:'active',approved:false,synthetic:true,passwordHash:hashPassword(pw),sessionVersion:1,
  createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace',...extra});
 const app=fixture('SPC-FICTIONAL-HOLD','Fictional Applicant','specialist','specialist',{
  status:'pending_review',applicationVersion:1,qualification:'Fictional Professional Evidence',expertise:['academic-editing'],
  specialistAgreementVersion:SPECIALIST_AGREEMENT.version,specialistAgreementSignature:'Fictional Applicant',
  specialistAgreementSha256:SPECIALIST_AGREEMENT.sha256});
 const net=fixture('EMP-FICTIONAL-EVIDENCE','Fictional Specialist Network Manager','manager','specialist_network');
 const other=fixture('EMP-FICTIONAL-UNRELATED','Fictional Client Relations Manager','manager','client_relations');
 await accounts.insertMany([app,net,other]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:process.env.IPS_BROWSER_CHANNEL||'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,nc,oc,ac]=await Promise.all(Array.from({length:4},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD),np=await signIn(nc,net.email,pw);
 await signIn(oc,other.email,pw);
 await call(ac,'/specialist/application/access',200,{email:app.email,password:pw});
 const data='Fictional scanned credentials recorded solely for isolated independent verification.';
 const attached=(await call(ac,'/specialist/application/evidence',201,{
  version:1,filename:'fictional-original-credential.txt',mime:'text/plain',data:Buffer.from(data).toString('base64')})).application.files[0];
 const base='/administration/people/'+app.id,hold=base+'/credential-concern',review=hold+'-review';
 const allegation='The fictional credential could not be confirmed independently; this does not assert deception.';
 await call(oc,hold,403,{applicationVersion:2,fileId:attached.id,reason:allegation});
 await call(nc,hold,409,{applicationVersion:1,fileId:attached.id,reason:allegation});
 await call(nc,hold,400,{applicationVersion:2,fileId:'different-record',reason:allegation});
 async function dossier(p){
  await p.locator('.sidebar [data-tab=specialists]').click();
  await p.locator('[data-action=person-manage][data-id="'+app.id+'"]').click();
  await p.getByRole('heading',{name:'Confidential credential concern'}).waitFor();
 }
 await dossier(np);
 const report=np.locator('form[data-form=specialist-credential-concern]');
 await report.locator('[name=reason]').fill(allegation);
 const concern=(await postWithUI(np,hold,()=>report.getByRole('button',{name:'Place credential review hold'}).click())).credentialConcern;
 assert.equal(concern.sha256,attached.sha256);
 await call(nc,hold,409,{applicationVersion:2,fileId:attached.id,reason:allegation});
 const approve={applicationVersion:2,decision:'approve_specialist',credentialEvidenceReviewed:true,
  reviewNote:'Fictional approval must fail while independent credential review is pending or verification fails.'};
 await call(nc,base+'/decision',409,approve);
 await call(rc,base+'/decision',409,{...approve,decision:'reject_specialist'});
 assert.equal(JSON.stringify(await call(ac,'/specialist/application',200)).includes(allegation),false);
 const decision={applicationVersion:2,concernId:concern.id,finding:'unable_to_verify',checked:true,
  note:'The exact fictional artifact was preserved and read. Independent verification did not substantiate eligibility.'};
 await call(nc,review,403,decision);
 await call(rc,review,409,decision);
 await dossier(rp);
 const exactPath=base+'/application/credentials/'+attached.id;
 const file=await rc.request.get(origin+'/api'+exactPath);
 assert.equal(file.status(),200);
 assert.equal(file.headers()['x-content-sha256'],attached.sha256);assert.equal(await file.text(),data);
 await call(oc,exactPath,403);
 await call(rc,review,409,{...decision,applicationVersion:1});
 const panel=rp.locator('form[data-form=specialist-credential-concern-review]');
 await panel.locator('[name=finding]').selectOption(decision.finding);
 await panel.locator('[name=note]').fill(decision.note);await panel.locator('[name=checked]').check();
 await rp.screenshot({path:join(out,'01-independent-exact-credential-review.png')});
 const decided=await postWithUI(rp,review,()=>panel.getByRole('button',{name:'Record independent credential finding'}).click());
 assert.equal(decided.approved,false);
 await call(nc,base+'/decision',409,approve);
 await call(rc,review,409,decision);
 await call(nc,base+'/decision',200,{...approve,decision:'reject_specialist',
  reviewNote:'The professional qualification could not be verified. No misconduct finding is asserted.'});
 const record=await accounts.findOne({id:app.id});
 assert.equal(record.status,'rejected');assert.equal(record.approved,false);
 assert.equal(record.credentialConcernHistory.length,2);
 assert.equal(record.credentialFiles[0].sha256,attached.sha256);
 const traces=await db.collection('academic_audit_events').find({ref:app.id}).toArray();
 assert.ok(traces.some(a=>a.action==='academic_specialist_credential_concern_reviewed'&&a.actorRole==='root'));
 assert.ok(!JSON.stringify(traces).includes(allegation));
 await writeFile(join(out,'credential-hold-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,applicantId:app.id,storedEvidenceUnchanged:true,rootReviewedExactBytes:true,
  nonRootCannotDecide:true,unauthorizedAndStaleDenied:true,unverifiedCredentialNeverApproved:true,internalConcernNotDisclosed:true
 },null,2)+String.fromCharCode(10));
 console.log('IPS_CREDENTIAL_CONCERN_GREEN: actual report hold, exact evidence, separate Root disposition, guarded refusal with no approval.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
