/* Browser-completed security reporting and real one-use resets for fictional Student and Root. */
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
 const db=con.db,accounts=db.collection('academic_accounts'),mail=db.collection('academic_evaluation_mail');
 const pw='OnlyFictionalStaff2026!',stamp=new Date();
 const fixture=(id,name,role,department,extra={})=>({id,name,role,department,email:id.toLowerCase()+'@example.org',
  verified:true,status:'active',approved:false,synthetic:true,passwordHash:hashPassword(pw),sessionVersion:1,
  createdAt:stamp,lastLoginAt:stamp,contactPreference:'email',...extra});
 const owner=fixture('STU-ACCOUNT-REHEARSAL','Fictional Student','student');
 const gov=fixture('EMP-ACCOUNT-GOV','Fictional Independent Governance','manager','governance');
 const otherGov=fixture('EMP-ACCOUNT-OTHER','Fictional Unassigned Governance','manager','governance');
 const rel=fixture('EMP-ACCOUNT-REL','Fictional Client Relations','manager','client_relations');
 await accounts.insertMany([owner,gov,otherGov,rel]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:process.env.IPS_BROWSER_CHANNEL||'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,sc,gc,xc,lc,pc,resetc]=await Promise.all(Array.from({length:7},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD),sp=await signIn(sc,owner.email,pw),gp=await signIn(gc,gov.email,pw);
 await signIn(xc,otherGov.email,pw);await signIn(lc,rel.email,pw);
 const fresh=pc.newPage();const pp=await fresh;
 await pp.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await pp.getByRole('button',{name:'Login',exact:true}).click();
 await pp.getByRole('link',{name:'Report suspected account access',exact:true}).click();
 const form=pp.locator('[data-form=public-contact]');
 await form.locator('[name=category]').waitFor();
 assert.equal(await form.locator('[name=category]').inputValue(),'account_compromise');
 const safeMail='independent-test-address@example.org',subject='Fictional account security report',
  message='Fictional reporter cannot safely access the usual workplace; there are no passwords or tokens in this report.';
 await call(pc,'/public/contact',400,{category:'account_compromise',email:safeMail,subject,message,privacyConsent:true});
 await form.locator('[name=email]').fill(safeMail);
 await form.locator('[name=subject]').fill(subject);await form.locator('[name=message]').fill(message);
 await form.locator('[name=safeReplyConfirmed]').check();
 await form.locator('[name=privacyConsent]').check();
 await pp.screenshot({path:join(out,'01-signed-out-security-report.png')});
 const filed=await postWithUI(pp,'/public/contact',()=>form.getByRole('button',{name:'Send private request'}).click(),202);
 const route='/administration/public-contacts/'+filed.reference;
 await call(rc,route,404);
 const getMail=async(email,subject,previous)=>poll(()=>mail.findOne({to:email,subject,...(previous?{_id:{$ne:previous}}:{})},{sort:{createdAt:-1}}),'No isolated verification receipt');
 const link=m=>{const found=String(m.text).match(/http:\/\/127\.0\.0\.1:18122\/#\S+/);
  assert.ok(found);return new URL(found[0]);};
 const verifiedLink=link(await getMail(safeMail,'Confirm your written IPS Academic Services request'));
 await pp.goto(verifiedLink.href,{waitUntil:'domcontentloaded'});
 const verify=pp.locator('form[data-form=contactverify]');
 const confirmed=await postWithUI(pp,'/public/contact/verify',()=>verify.getByRole('button',{name:/verify|confirm/i}).click());
 assert.equal(confirmed.reference,filed.reference);
 assert.match(confirmed.message,/does not reset/);
 const item=(await call(rc,route,200)).case;
 assert.equal(item.seriousReview.kind,'account_compromise');assert.equal(item.email,safeMail);
 await call(lc,route,403);await call(xc,route,403);
 await call(gc,route+'/claim',403,{});
 await rp.locator('.sidebar [data-tab=contacts]').click();
 await rp.locator('[data-action=contact-open][data-id="'+item.id+'"]').click();
 const allocation=rp.locator('[data-form=contact-allocate-complaint]');
 await allocation.locator('[name=assigneeId]').selectOption(gov.id);
 await allocation.locator('[name=implicatedActorId]').fill(otherGov.id);
 await allocation.locator('[name=reason]').fill('Fictional documented conflict check for confidential account-security intake.');
 await allocation.locator('[name=conflictChecked]').check();
 await postWithUI(rp,route+'/allocate-complaint',()=>allocation.getByRole('button',{name:'Allocate independent complaint reviewer'}).click());
 await call(xc,route,403);
 const reply={requestId:'test-fictional-security-reply',message:'Fictional safe reply, without any information about accounts or credentials.'};
 await call(gc,route+'/reply',409,reply);
 await gp.locator('.sidebar [data-tab=contacts]').click();
 await gp.locator('[data-action=contact-open][data-id="'+item.id+'"]').click();
 await gp.getByRole('heading',{name:'Independent account security review'}).waitFor();
 const review=gp.locator('[data-form=contact-serious-review]');
 await review.locator('[name=summary]').fill('Reviewed the fictional report without associating the reply address with an account or changing any credential.');
 await postWithUI(gp,route+'/serious-review',()=>review.getByRole('button',{name:'Record complaint outcome'}).click());
 await gp.screenshot({path:join(out,'02-governance-reviews-security-report.png')});
 await call(sc,'/session',200);await call(rc,'/session',200);
 assert.equal((await accounts.findOne({id:owner.id})).sessionVersion,1);
 const replyForm=gp.locator('[data-form=contact-reply]');
 await replyForm.locator('[name=message]').fill(reply.message);
 const queued=await postWithUI(gp,route+'/reply',()=>replyForm.locator('button[type=submit]').click(),202);
 assert.equal(queued.recipientRead,false);
 await poll(async()=>(await db.collection('academic_public_contacts').findOne({id:item.id})).replies.some(r=>r.status==='synthetic_dispatched'),'No fictional written-response projection');
 assert.equal(await db.collection('academic_notification_deliveries').countDocuments({publicContactId:item.id,to:owner.email}),0);
 const exercised=[];
 for(const test of [
  {email:owner.email,old:sc,page:sp,root:false,mailSubject:'Your private IPS password recovery',oldPw:pw},
  {email:env.ROOT_EMAIL,old:rc,page:rp,root:true,mailSubject:'Nyoro IPS Root Admin password recovery',oldPw:env.ROOT_PASSWORD}
 ]){
  const pp=await resetc.newPage();
  await pp.goto(origin+(test.root?'/root':'/'),{waitUntil:'domcontentloaded'});
  if(!test.root)await pp.getByRole('button',{name:'Login',exact:true}).click();
  await pp.getByRole('button',{name:test.root?'Recover Root password by email':'Forgot password?'}).click();
  const request=pp.locator('[data-form=recovery]');
  await request.locator('[name=email]').fill(test.email);
  await postWithUI(pp,'/auth/recovery/request',()=>request.getByRole('button',{name:'Email recovery link'}).click(),202);
  const old=await getMail(test.email,test.mailSubject),expired=link(old);
  const col=db.collection(test.root?'academic_root_credentials':'academic_accounts');
  const filter={id:test.root?env.ROOT_EMAIL:owner.id};
  await col.updateOne(filter,{$set:{recoveryUntil:new Date(Date.now()-1000)}});
  await call(resetc,'/auth/recovery/complete',400,{email:test.email,token:expired.hash.match(/recover=([^&]+)/)[1],
   password:'FictionalExpired2026!',confirmPassword:'FictionalExpired2026!'});
  await pp.getByRole('button',{name:test.root?'Recover Root password by email':'Forgot password?'}).click();
  await pp.locator('[data-form=recovery] [name=email]').fill(test.email);
  await postWithUI(pp,'/auth/recovery/request',()=>pp.getByRole('button',{name:'Email recovery link'}).click(),202);
  const newPassword='FixtureUpdatedPassword2026!',verified=link(await getMail(test.email,test.mailSubject,old._id));
  if(test.root)verified.pathname='/root';
  await pp.goto(verified.href,{waitUntil:'domcontentloaded'});
  const reset=pp.locator('form[data-form=recover]');
  await reset.locator('[name=password]').fill(newPassword);
  await reset.locator('[name=confirmPassword]').fill(newPassword);
  const changed=await postWithUI(pp,'/auth/recovery/complete',()=>reset.locator('button[type=submit]').click());
  assert.equal(changed.account.role,test.root?'root':'student');
  await pp.locator('.workspace').waitFor();
  await call(test.old,'/session',401);
  await call(resetc,'/auth/recovery/complete',400,{email:test.email,token:verified.hash.match(/recover=([^&]+)/)[1],
   password:'FictionalReplay2026!',confirmPassword:'FictionalReplay2026!'});
  await call(test.old,'/auth/login',401,{email:test.email,password:test.oldPw});
  await call(test.old,'/auth/login',200,{email:test.email,password:newPassword});
  await pp.screenshot({path:join(out,test.root?'04-root-regained-authorized-access.png':'03-student-regained-authorized-access.png')});
  exercised.push({role:test.root?'root':'student',actualReset:true,expiredDenied:true,replayDenied:true,previousSessionRevoked:true});
  await pp.close();
  await call(resetc,'/auth/logout',200,{});
 }
 await writeFile(join(out,'account-security-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,caseId:item.id,publicReportWithoutLogin:true,safeAddressVerified:true,
  authorizationOutcomesProtected:true,reportDidNotAlterAccounts:true,actualReportReplyDeliveredInIsolatedMailbox:true,exercised,externalMessagesSent:false
 },null,2)+String.fromCharCode(10));
 console.log('IPS_ACCOUNT_SECURITY_GREEN: actual Student and Root browser resets, one-use/session safeguards, and independently reviewed fictional account-security intake.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
