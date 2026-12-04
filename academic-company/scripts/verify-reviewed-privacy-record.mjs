/* Exact reviewed personal record, access fencing and redaction, disposable MongoDB only. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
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
 const accounts=con.db.collection('academic_accounts'), jobs=con.db.collection('academic_commissions'), messages=con.db.collection('academic_case_messages'), audit=con.db.collection('academic_audit_events');
 const pw='OnlyFictionalStaff2026!', stamp=new Date();
 const fixture=(id,name,role,department,managerId='')=>({id,name,role,department,managerId,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',approved:false,synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace'});


 const student=fixture('STU-COPY-WITNESS','Fictional Copy Requester','student','');
 const unrelated=fixture('STU-COPY-OTHER','Unrelated Fictional Student','student','');
 const governance=fixture('EMP-COPY-GOV','Fictional Assigned Governance Manager','manager','governance');
 const otherGov=fixture('EMP-COPY-GOV2','Fictional Unassigned Governance Manager','manager','governance');
 const people=[student,unrelated,governance,otherGov];
 await accounts.insertMany(people);
 const caseId='IPS-A-COPY-OWNED',otherId='IPS-A-COPY-OTHER',quoteId='IPS-Q-COPY-OWNED';
 await jobs.insertMany([
  {id:caseId,quoteId,subject:'Fictional governed access witness',studentId:student.id,serviceId:'academic-editing',
   status:'specialist_assigned',paymentStatus:'synthetic_test_only',createdAt:stamp,updatedAt:stamp,synthetic:true},
  {id:otherId,quoteId:'IPS-Q-COPY-OTHER',subject:'Fictional other person record',studentId:unrelated.id,serviceId:'academic-editing',
   status:'specialist_assigned',paymentStatus:'synthetic_test_only',createdAt:stamp,updatedAt:stamp,synthetic:true}
 ]);
 await con.db.collection('academic_quotations').insertOne({id:quoteId,studentId:student.id,subject:'Fictional earlier enquiry',
  serviceId:'academic-editing',status:'received',createdAt:stamp,updatedAt:stamp,synthetic:true});
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [sc,gc,uc,xc,rc]=await Promise.all(Array.from({length:5},()=>browser.newContext({acceptDownloads:true})));
 const sp=await signIn(sc,student.email,pw),gp=await signIn(gc,governance.email,pw);
 await signIn(uc,unrelated.email,pw);await signIn(xc,otherGov.email,pw);const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD);
 const privateFragment='[third-party detail excluded]',excerpt='Please keep my documented academic revision on file.';
 const messageBody=excerpt+' '+privateFragment;
 await sp.locator('.sidebar [data-tab=commissions]').click();
 await sp.locator('[data-action=commission-open][data-id="'+caseId+'"]').click();
 const send=sp.locator('form[data-form=commission-message]');
 await send.locator('textarea').fill(messageBody);
 const sent=await postWithUI(sp,'/academic/commissions/'+caseId+'/messages',()=>send.getByRole('button',{name:'Send message'}).click(),201);
 const recordId=sent.message.id;
 assert.equal(sent.message.actorId,student.id);
 const x=await call(uc,'/academic/commissions/'+otherId+'/messages',201,{body:'Another account’s own private message'});
 const uploadPayload={filename:'fictional-enquiry-reference.txt',mime:'text/plain',data:Buffer.from('Fictional file content must not enter this export.').toString('base64')};
 const up=await call(sc,'/academic/quotes/'+quoteId+'/files',201,uploadPayload);
 const file=await con.db.collection('academic_quote_files').findOne({quoteId,uploadedBy:student.id});
 assert.ok(file,JSON.stringify(up));
 const newRequest=async (details,type='access')=>{
  await sp.locator('.sidebar [data-tab=profile]').click();
  const request=sp.locator('form[data-form=privacy-request]');
  await request.locator('[name=type]').selectOption(type);await request.locator('[name=details]').fill(details);
  return (await postWithUI(sp,'/profile/privacy-requests',()=>request.getByRole('button',{name:'Send private data request'}).click(),201)).reference;
 };
 const assign=async id=>{
  await gp.locator('.sidebar [data-tab=contacts]').click();
  await gp.locator('[data-action=contact-open][data-id="'+id+'"]').click();
  await gp.locator('[data-action=contact-claim][data-id="'+id+'"]').click();
  await gp.locator('[data-action=contact-claim][data-id="'+id+'"]').waitFor({state:'hidden'});
  await gp.getByRole('heading',{name:'Privacy review',exact:true}).waitFor();
 };
 const select=async(id,kind,reference)=>{
  const form=gp.locator('form[data-form=privacy-record-preview]');
  await form.locator('[name=kind]').selectOption(kind);await form.locator('[name=reference]').fill(reference);
  const review=await postWithUI(gp,'/administration/public-contacts/'+id+'/privacy-record-preview',
   ()=>form.getByRole('button',{name:'Preview owned record'}).click());
  await gp.getByRole('heading',{name:'Selected private record · '+reference,exact:true}).waitFor();
  return review;
 };
 const approve=async(id,expectedExcerpt)=>{
  const form=gp.locator('form[data-form=privacy-record-approve]');
  if(expectedExcerpt)await form.locator('[name=excerpt]').fill(expectedExcerpt);
  await form.locator('[name=summary]').fill('Governance reviewed this exact account-authored item and excluded any other private information.');
  await form.locator('[name=evidence]').fill('Fictional source review for exact record');
  await form.locator('[name=checked]').check();
  await postWithUI(gp,'/administration/public-contacts/'+id+'/privacy-review',()=>form.getByRole('button',{name:'Approve this exact record copy'}).click());
  await gp.getByText('Exact personal record approved. Other records and raw files are not included.',{exact:true}).waitFor();
 };
 const download=async id=>{
  await sp.locator('.sidebar [data-tab=profile]').click();
  const form=sp.locator('form[data-form=privacy-copy]').filter({has:sp.locator('input[value="'+id+'"]')});
  await form.locator('[name=password]').fill(pw);
  const [event]=await Promise.all([sp.waitForEvent('download'),form.getByRole('button',{name:'Download my approved personal record'}).click()]);
  assert.equal(event.suggestedFilename(),'IPS-approved-personal-record.json');
  return JSON.parse(await readFile(await event.path(),'utf8'));
 };
 const id=await newRequest('Please send me the specific academic workroom message that I submitted.');
 const route='/administration/public-contacts/'+id;
 await assign(id);
 await call(xc,route+'/privacy-record-preview',403,{kind:'workroom_message',reference:recordId});
 await call(gc,route+'/privacy-record-preview',404,{kind:'workroom_message',reference:x.message.id});
 const full=await select(id,'workroom_message',recordId);
 assert.equal(full.record.body,messageBody);
 await gp.screenshot({path:join(out,'01-governance-reviews-exact-record.png')});
 const decision={decision:'authored_record_ready',reviewVersion:0,kind:'workroom_message',reference:recordId,sourceVersion:full.record.version,
  summary:'Reviewed exact fictional disclosure. No other parties are included.',evidence:'Fixture proof reference',checked:true};
 await call(gc,route+'/privacy-review',400,{...decision,excerpt:'Invented sentence not in the exact source.'});
 await call(gc,route+'/privacy-review',400,{...decision,excerpt,checked:false});
 await approve(id,excerpt);
 for(const ctx of [gc,xc,rc]){
  for(const path of [route,'/administration/public-contacts?category=privacy_request']){
   const metadata=JSON.stringify(await call(ctx,path,200));
   assert.ok(!metadata.includes(excerpt)&&!metadata.includes(full.record.version)&&!metadata.includes(privateFragment));
  }
 }
 const copyRoute='/profile/privacy-requests/'+id+'/copy';
 await call(uc,copyRoute,403,{password:pw});
 await call(sc,copyRoute,403,{password:'not-the-account-password'});
 const result=await download(id);
 assert.deepEqual(result.approvedRecord,{kind:'workroom_message',reference:recordId,
  recordedAt:sent.message.createdAt,excerpt});
 assert.ok(!JSON.stringify(result).includes(privateFragment));
 await sp.getByText('Approved personal record downloaded. No other records were included.',{exact:true}).waitFor();
 await sp.screenshot({path:join(out,'02-student-downloads-reviewed-record.png')});
 // Disposable database fault proves a delayed or changed source is not exported.
 await messages.updateOne({id:recordId},{$set:{body:'Changed fictional source version'}});
 await call(sc,copyRoute,409,{password:pw});
 await messages.updateOne({id:recordId},{$set:{body:messageBody}});
 const fId=await newRequest('Please review the exact file reference that I submitted to my own enquiry.');
 await assign(fId);
 const selected=await select(fId,'enquiry_file',file.id);
 assert.equal(selected.record.fileMetadataOnly,true);
 await approve(fId);
 const delivered=await download(fId);
 assert.deepEqual(delivered.approvedRecord,{kind:'enquiry_file',reference:file.id,
  recordedAt:file.createdAt.toISOString(),fileMetadataOnly:true,mime:'text/plain',bytes:file.byteLength??null});
 assert.ok(!JSON.stringify(delivered).includes(file.filename)&&!JSON.stringify(delivered).includes('Fictional file content'));
 assert.equal(await audit.countDocuments({action:'academic_personal_data_copy_authorized',ref:{$in:[id,fId]},'details.scope':'one_reviewed_account_authored_record_v1'}),2);
 const erase=await newRequest('Please assess closure and the records that must be retained for this fictional account.','erasure');
 const ret='/administration/public-contacts/'+erase;
 await assign(erase);
 const retained=gp.locator('form[data-form=privacy-review]');
 await retained.locator('[name=decision]').selectOption('retention_assessment');
 await retained.locator('[name=summary]').fill('Fictional account retention review completed. Account closure and eventual disposal require separate authorization.');
 await retained.locator('[name=evidence]').fill('Fictional retention policy fixture reference');
 await postWithUI(gp,ret+'/privacy-review',()=>retained.getByRole('button',{name:'Record reviewed outcome'}).click());
 const reason='Fictional hold and approved policy are exercised without closing an account or deleting any records.';
 const evidence='Fictional assessment evidence reference';
 const future=new Date(stamp.getTime()+3*86400000).toISOString().slice(0,10);
 const form=page=>page.locator('form[data-form=privacy-retention-plan]');
 const action=async(page,selection,expectState)=>{
  const panel=form(page);
  await panel.locator('[name=action]').selectOption(selection);
  await panel.locator('[name=reason]').fill(reason);
  await panel.locator('[name=evidence]').fill(evidence);
  if(selection==='schedule_review'){
   await panel.locator('[name=reviewDate]').fill(future);
   await panel.locator('[name=policyChecked]').check();
  }
  const done=await postWithUI(page,ret+'/retention-plan',()=>panel.getByRole('button',{name:'Record retention plan change'}).click());
  assert.equal(done.state,expectState);assert.equal(done.deletionAuthorized,false);assert.equal(done.accountClosed,false);
  await page.getByText('Retention plan recorded. No account was closed and nothing was deleted.',{exact:true}).waitFor();
 };
 await action(gp,'place_hold','hold_active');
 await gp.screenshot({path:join(out,'03-governance-places-retention-hold.png')});
 await call(gc,ret+'/retention-plan',403,{version:1,action:'release_hold',reason,evidence});
 await call(rc,ret+'/retention-plan',409,{version:1,action:'schedule_review',reason,evidence,reviewDate:future,policyChecked:true});
 await rp.locator('.sidebar [data-tab=contacts]').click();
 await rp.locator('[data-action=contact-open][data-id="'+erase+'"]').click();
 await action(rp,'release_hold','retained');
 await call(rc,ret+'/retention-plan',400,{version:2,action:'schedule_review',reason,evidence,reviewDate:'2026-02-31',policyChecked:true});
 await call(rc,ret+'/retention-plan',400,{version:2,action:'schedule_review',reason,evidence,reviewDate:future,policyChecked:false});
 await action(rp,'schedule_review','review_scheduled');
 await rp.screenshot({path:join(out,'04-nyoro-schedules-review-not-disposal.png')});
 await call(rc,ret+'/retention-plan',409,{version:1,action:'place_hold',reason,evidence});
 await sp.locator('.sidebar [data-tab=profile]').click();
 await sp.getByText('Eligibility review scheduled for '+future+' UTC. No disposal is authorized.',{exact:true}).waitFor();
 assert.equal((await accounts.findOne({id:student.id})).status,'active');
 assert.ok(await messages.findOne({id:recordId,body:messageBody}));
 assert.ok(await con.db.collection('academic_quote_files').findOne({id:file.id}));
 const archived=await con.db.collection('academic_public_contacts').findOne({id:erase});
 assert.deepEqual(archived.privacyRetentionHistory.map(p=>p.state),['hold_active','retained','review_scheduled']);
 await writeFile(join(out,'privacy-record-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,approvedExcerpt:recordId,approvedFileMetadata:file.id,otherAccountDenied:true,
  unassignedReviewerDenied:true,officeViewsOmitDisclosedContent:true,wrongPasswordDenied:true,changedSourceDenied:true,
  redactedExcerptOnly:true,rawFileExported:false,sharedRecordsChanged:false,automatedErasure:false,
  retentionPlan:erase,holdBlocksSchedule:true,rootReleaseOnly:true,explicitPolicyDateRequired:true,accountClosed:false
 },null,2)+String.fromCharCode(10));
 console.log('IPS_EXACT_PRIVACY_RECORD_GREEN: authored excerpt and filename-free metadata, cross-account and reviewer denial, reauthentication and stale source.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
