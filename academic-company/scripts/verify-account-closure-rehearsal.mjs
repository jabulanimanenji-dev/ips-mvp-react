/* Actual account closure, retained records and signed-out verified data rights; disposable loopback MongoDB only. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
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
 const accounts=con.db.collection('academic_accounts'), jobs=con.db.collection('academic_commissions'), audit=con.db.collection('academic_audit_events');
 const pw='OnlyFictionalStaff2026!', stamp=new Date();
 const fixture=(id,name,role,department,managerId='')=>({id,name,role,department,managerId,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',approved:false,synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace'});


 const student={...fixture('STU-CLOSE-REHEARSAL','Fictional Closure Student','student',''),closureRehearsal:true};
 const unrelated=fixture('STU-CLOSE-BYSTANDER','Fictional Ineligible Student','student','');
 const governance=fixture('EMP-CLOSE-GOV','Fictional Governance Manager','manager','governance');
 await accounts.insertMany([student,unrelated,governance]);
 const existing={id:'IPS-A-CLOSE-RETAINED',quoteId:'IPS-Q-CLOSE-RETAINED',studentId:student.id,subject:'Retained fictional closed academic work',
  serviceId:'academic-editing',serviceName:'Academic editing',status:'completed',createdAt:stamp,updatedAt:stamp,synthetic:true};
 await jobs.insertOne(existing);
 const ticket={id:'IPS-S-CLOSE-REHEARSAL',subject:'Resolve the last fictional work obligation',ownerId:student.id,ownerRole:'student',
  category:'general',status:'open',createdAt:stamp,updatedAt:stamp,synthetic:true,replies:[]};
 const tickets=con.db.collection('academic_support_cases');
 const files=con.db.collection('academic_private_files');
 const message={id:'AM-CLOSE-RETAINED',commissionId:existing.id,actorId:student.id,actorRole:'student',
  audience:'student',body:'Retained fictional academic correspondence',createdAt:stamp};
 await con.db.collection('academic_case_messages').insertOne(message);
 await tickets.insertOne(ticket);
 const bytes=Buffer.from('Fictional academic record retained after closure; this is not a real academic document.');
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const bucket=new mongoose.mongo.GridFSBucket(con.db,{bucketName:'academic_document_blobs'});
 const upload=bucket.openUploadStream('fictional-retained-record.txt');
 await new Promise((ok,fail)=>{upload.once('error',fail);upload.once('finish',ok);upload.end(bytes)});
 const file={id:'AF-CLOSE-RETAINED',commissionId:existing.id,studentId:student.id,uploadedBy:student.id,filename:'fictional-retained-record.txt',
  mime:'text/plain',kind:'client_reference',purpose:'reference',scanStatus:'synthetic_not_scanned',createdAt:stamp,
  byteLength:bytes.length,blobId:upload.id,sha256};
 await files.insertOne(file);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [sc,sc2,gc,uc,rc,pc]=await Promise.all(Array.from({length:6},()=>browser.newContext()));
 const sp=await signIn(sc,student.email,pw),rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD);
 await signIn(sc2,student.email,pw);await signIn(gc,governance.email,pw);const up=await signIn(uc,unrelated.email,pw);
 await up.locator('.sidebar [data-tab=profile]').click();
 await up.getByRole('heading',{name:'Privacy and account data'}).waitFor();
 assert.equal(await up.getByRole('button',{name:'Request fictional account closure'}).count(),0);
 const requestPath='/profile/closure-rehearsal';
 const requestData={requestId:'PRIV-FICTIONAL-CLOSURE-FAIL-0001',password:pw,reason:'Close the fictional workspace after the last open obligation is resolved.',retained:true};
 await call(uc,requestPath,403,requestData);
 await call(rc,requestPath,403,requestData);
 await call(sc,requestPath,403,{...requestData,password:'wrong-password'});
 await call(sc,requestPath,400,{...requestData,retained:false});
 await sp.locator('.sidebar [data-tab=profile]').click();
 const form=sp.locator('form[data-form=privacy-request-closure]');
 await form.locator('[name=reason]').fill(requestData.reason);
 await form.locator('[name=password]').fill(pw);
 await form.locator('[name=retained]').check();
 const recorded=await postWithUI(sp,requestPath,()=>form.getByRole('button',{name:'Request fictional account closure'}).click(),201);
 const ref=recorded.reference;
 await sp.getByText('Fictional closure request '+ref+' recorded. Your account is still active until a reviewed decision.',{exact:true}).waitFor();
 await sp.screenshot({path:join(out,'01-verified-account-holder-requests-closure.png')});
 const close='/administration/public-contacts/'+ref+'/close-retaining-records';
 const data={reason:'Checked the exact fictional closure request and the records that must remain retained.',evidence:'Fixture review and active-work check',reviewed:true};
 await call(gc,close,403,data);
 await call(rc,close,400,{...data,reviewed:false});
 const blocked=await call(rc,close,409,data);
 assert.equal(blocked.outstanding.support,1);
 await call(sc,'/session',200);await call(sc2,'/session',200);
 await sp.locator('.sidebar [data-tab=support]').click();
 await sp.locator('[data-action=support-open][data-id="'+ticket.id+'"]').click();
 await postWithUI(sp,'/support/'+ticket.id+'/resolve',()=>sp.getByRole('button',{name:'Resolve support case'}).click());
 assert.equal((await tickets.findOne({id:ticket.id})).status,'closed');
 await rp.locator('.sidebar [data-tab=contacts]').click();
 await rp.locator('[data-action=contact-open][data-id="'+ref+'"]').click();
 const control=rp.locator('form[data-form=privacy-close-retained]');
 await control.locator('[name=reason]').fill(data.reason);
 await control.locator('[name=evidence]').fill(data.evidence);
 await control.locator('[name=reviewed]').check();
 await postWithUI(rp,close,()=>control.getByRole('button',{name:'Close fictional account and retain records'}).click());
 await rp.getByText('Workspace closed; business records retained.',{exact:true}).waitFor();
 await rp.screenshot({path:join(out,'02-nyoro-closes-without-erasing.png')});
 await call(sc,'/session',401);await call(sc2,'/session',401);
 await call(sc,'/auth/login',403,{email:student.email,password:pw});
 await call(sc,'/academic/files/'+file.id,403);
 const download=await rc.request.get(origin+'/api/academic/files/'+file.id);
 assert.equal(download.status(),200);
 assert.equal(createHash('sha256').update(await download.body()).digest('hex'),sha256);
 assert.deepEqual((await jobs.findOne({id:existing.id})).status,'completed');
 assert.ok(await con.db.collection('academic_case_messages').findOne({id:message.id,body:message.body}));
 await call(rc,close,200,data);
 assert.equal((await accounts.findOne({id:student.id})).sessionVersion,2);
 assert.equal((await accounts.findOne({id:student.id})).status,'closed_retained');
 assert.equal(await audit.countDocuments({action:'academic_account_closed_retaining_records',ref}),1);
 const pp=await pc.newPage();await pp.goto(origin+'/');
 await pp.getByRole('button',{name:'Contact IPS',exact:true}).filter({visible:true}).first().click();
 const publicForm=pp.locator('form[data-form=public-contact]');
 await publicForm.locator('[name=category]').selectOption('privacy_request');
 await publicForm.locator('[name=email]').fill(student.email);
 await publicForm.locator('[name=subject]').fill('Data rights after fictional workspace closure');
 await publicForm.locator('[name=message]').fill('I am using the verified public channel after my fictional workspace closed. Please review my retained records.');
 await publicForm.locator('[name=privacyConsent]').check();
 const post=await postWithUI(pp,'/public/contact',()=>publicForm.locator('button[type=submit]').click(),202);
 const mail=await poll(()=>con.db.collection('academic_evaluation_mail').findOne({to:student.email,
  text:/#contactverify=/,subject:/Confirm your written/}),'No local fictional privacy confirmation');
 const link=mail.text.match(/http[^\s]+#contactverify=[^\s]+/)[0];
 assert.equal(new URL(link).origin,origin);
 await pp.goto(link);
 const verify=pp.getByRole('button',{name:'Verify my written request',exact:true});
 await postWithUI(pp,'/public/contact/verify',()=>verify.click());
 assert.equal((await call(rc,'/administration/public-contacts/'+post.reference,200)).case.category,'privacy_request');
 const after=await con.db.collection('academic_public_contacts').findOne({id:post.reference});
 assert.equal(after.status,'open');assert.equal(after.contactVerified,true);
 assert.equal((await accounts.findOne({id:student.id})).status,'closed_retained');
 await pp.screenshot({path:join(out,'03-signed-out-data-rights-remains-usable.png')});
 // Verify the exact same source refuses the action when the loopback rehearsal
 // switch is not active, even in evaluation with a real Root session.
 const offOrigin='http://127.0.0.1:18123';
 const gateOff=spawn(process.execPath,['src/app.mjs'],{env:{...env,PORT:'18123',PUBLIC_APP_URL:offOrigin,IPS_ACADEMIC_LOCAL_TOUR_TEST:'false'},stdio:'ignore'});
 try{
  await poll(async()=>{try{return (await fetch(offOrigin+'/api/health')).ok}catch{return false}},'Gate-off app did not become ready');
  const login=await fetch(offOrigin+'/api/auth/login',{method:'POST',
   headers:{Origin:offOrigin,'Content-Type':'application/json'},
   body:JSON.stringify({email:env.ROOT_EMAIL,password:env.ROOT_PASSWORD})});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const outside=await fetch(offOrigin+'/api'+close,{method:'POST',headers:{Origin:offOrigin,Cookie:cookie,'Content-Type':'application/json'},
   body:JSON.stringify(data)});
  assert.equal(outside.status,404);
 }finally{gateOff.kill()}

 await writeFile(join(out,'closure-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,localOnly:true,heldWhileUnresolved:true,rootOnly:true,ownerPasswordConfirmed:true,request:ref,
  signedOutRightsReference:post.reference,oldSessionsRevoked:2,retainedFileSha256:sha256,retainedAuditRows:1,
  rawDeletionOccurred:false,sharedReviewMutation:false,productionMutation:false,gateOffDeniedRoot:true
 },null,2)+String.fromCharCode(10));
 console.log('IPS_CLOSED_ACCOUNT_REHEARSAL_GREEN: exact consent, obligations, retained history and bytes, old sessions revoked, signed-out verified rights.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
