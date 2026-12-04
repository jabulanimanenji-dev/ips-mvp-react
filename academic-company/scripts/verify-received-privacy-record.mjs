/* Reviewed disclosures of IPS correspondence and addressed text documents in disposable tests. */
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
 const accounts=con.db.collection('academic_accounts'), jobs=con.db.collection('academic_commissions'), audit=con.db.collection('academic_audit_events');
 const pw='OnlyFictionalStaff2026!', stamp=new Date();
 const fixture=(id,name,role,department,managerId='')=>({id,name,role,department,managerId,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',approved:false,synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace'});


 const student=fixture('STU-RECEIVED-OWNER','Fictional Correspondence Recipient','student','');
 const unrelated=fixture('STU-RECEIVED-OTHER','Unrelated Fictional Recipient','student','');
 const gov=fixture('EMP-RECEIVED-GOV','Fictional Assigned Governance Reviewer','manager','governance');
 const otherGov=fixture('EMP-RECEIVED-GOV2','Fictional Unassigned Reviewer','manager','governance');
 await accounts.insertMany([student,unrelated,gov,otherGov]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,sc,gc,uc,xc]=await Promise.all(Array.from({length:5},()=>browser.newContext({acceptDownloads:true})));
 await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD);
 const sp=await signIn(sc,student.email,pw),gp=await signIn(gc,gov.email,pw);
 await signIn(uc,unrelated.email,pw);await signIn(xc,otherGov.email,pw);
 const prefix='Your fictional academic enquiry has been reviewed.';
 const fileExcerpt='Your approved fictional academic document contains feedback.';
 const hidden='[fictional third-party content excluded]';
 const message=(await call(rc,'/operations/direct-message',201,{recipientId:student.id,body:prefix+' '+hidden})).message;
 const other=(await call(rc,'/operations/direct-message',201,{recipientId:unrelated.id,body:'Another recipient’s fictional private message.'})).message;
 const filename='fictional-approved-feedback.txt',raw=fileExcerpt+' '+hidden;
 const file=(await call(rc,'/operations/direct-message/file',201,{recipientId:student.id,filename,mime:'text/plain',data:Buffer.from(raw).toString('base64')})).file;
 const otherFile=(await call(rc,'/operations/direct-message/file',201,{recipientId:unrelated.id,filename,mime:'text/plain',data:Buffer.from('Another recipient’s fictional private feedback text.').toString('base64')})).file;
 const exercised=[];
 for(const test of [
  {kind:'received_direct_message',reference:message.id,other:other.id,excerpt:prefix},
  {kind:'received_text_document',reference:file.id,other:otherFile.id,excerpt:fileExcerpt}
 ]){
  await sp.locator('.sidebar [data-tab=profile]').click();
  const request=sp.locator('form[data-form=privacy-request]');
  await request.locator('[name=type]').selectOption('access');
  await request.locator('[name=details]').fill('Please review the exact fictional record addressed to me.');
  const caseId=(await postWithUI(sp,'/profile/privacy-requests',()=>request.getByRole('button',{name:'Send private data request'}).click(),201)).reference;
  const route='/administration/public-contacts/'+caseId;
  await gp.locator('.sidebar [data-tab=contacts]').click();
  await gp.locator('[data-action=contact-open][data-id="'+caseId+'"]').click();
  await gp.locator('[data-action=contact-claim][data-id="'+caseId+'"]').click();
  const preview=gp.locator('form[data-form=privacy-record-preview]');
  await preview.waitFor();
  await call(xc,route+'/privacy-record-preview',403,{kind:test.kind,reference:test.reference});
  await call(gc,route+'/privacy-record-preview',404,{kind:test.kind,reference:test.other});
  await preview.locator('[name=kind]').selectOption(test.kind);
  await preview.locator('[name=reference]').fill(test.reference);
  const loaded=(await postWithUI(gp,route+'/privacy-record-preview',()=>preview.getByRole('button',{name:'Preview owned record'}).click())).record;
  assert.ok(loaded.body.includes(test.excerpt)&&loaded.body.includes(hidden));
  const review=gp.locator('form[data-form=privacy-record-approve]');
  await review.locator('[name=excerpt]').fill(test.excerpt);
  await review.locator('[name=summary]').fill('Reviewed one exact portion of the fictional IPS record and excluded third-party details.');
  await review.locator('[name=evidence]').fill('Fictional assigned reviewer evidence');
  await review.locator('[name=checked]').check();
  await gp.screenshot({path:join(out,'01-review-'+test.kind+'.png')});
  const approval=await postWithUI(gp,route+'/privacy-review',()=>review.getByRole('button',{name:'Approve this exact record copy'}).click());
  assert.equal(approval.decision,'received_record_ready');
  const general=await call(xc,route,200);
  assert.ok(!JSON.stringify(general).includes(test.excerpt)&&!JSON.stringify(general).includes(loaded.version));
  const endpoint='/profile/privacy-requests/'+caseId+'/copy';
  await call(uc,endpoint,403,{password:pw});
  await sp.locator('.sidebar [data-tab=profile]').click();
  const copy=sp.locator('form[data-form=privacy-copy]').filter({has:sp.locator('input[value="'+caseId+'"]')});
  await copy.locator('[name=password]').fill(pw);
  const [event]=await Promise.all([sp.waitForEvent('download'),copy.getByRole('button',{name:'Download my approved personal record'}).click()]);
  const bundle=JSON.parse(await readFile(await event.path(),'utf8'));
  assert.equal(bundle.scope,'one_reviewed_ips_record_addressed_to_account_v1');
  assert.equal(bundle.approvedRecord.excerpt,test.excerpt);
  assert.ok(!JSON.stringify(bundle).includes(hidden)&&!JSON.stringify(bundle).includes(filename)&&!JSON.stringify(bundle).includes(otherFile.id));
  await sp.getByText('Approved personal record downloaded. No other records were included.',{exact:true}).waitFor();
  await sp.screenshot({path:join(out,'02-verified-download-'+test.kind+'.png')});
  if(test.kind==='received_text_document'){
   const stored=con.db.collection('academic_direct_files');
   const original=await stored.findOne({id:test.reference});
   await stored.updateOne({id:test.reference},{$set:{fileData:Buffer.from('Fictional changed bytes without approved source digest.')}});
   await call(sc,endpoint,409,{password:pw});
   await stored.updateOne({id:test.reference},{$set:{fileData:original.fileData}});
  }
  exercised.push({kind:test.kind,reference:test.reference,caseId});
 }
 await writeFile(join(out,'received-record-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,exercised,otherRecipientDenied:true,unassignedReviewerDenied:true,officeProjectionSafe:true,
  reviewedRedactedExcerpts:true,changedFileDenied:true,rawFileExported:false,sharedRecordsChanged:false,automatedErasure:false
 },null,2)+String.fromCharCode(10));
 console.log('IPS_ADDRESSED_PRIVACY_RECORD_GREEN: exact authorized excerpts of an addressed IPS message and verified text document; no raw file exposed.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
