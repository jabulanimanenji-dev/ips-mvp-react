// Browser verification of THE academic company with actual Mongo-backed test identities.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import mongoose from 'mongoose';
import {setTimeout as sleep} from 'node:timers/promises';
import {mkdir,stat,writeFile,readdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {basename,join} from 'node:path';
import {chromium} from 'playwright';
import {verifyResponsiveRootSession} from './responsive-root-session.mjs';

const origin='http://127.0.0.1:18122';
const browserChannel=process.env.IPS_BROWSER_CHANNEL||'chrome';
if(!['chrome','msedge'].includes(browserChannel))
 throw Error('IPS browser qualification must use installed Chrome or Microsoft Edge');
const browserLabel=browserChannel==='msedge'?'EDGE':'CHROME';
const tourEnabled=process.env.IPS_ACADEMIC_VIDEO_PROOF==='true'||process.env.IPS_ACADEMIC_LOCAL_TOUR_TEST==='true';
const vars={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 MONGODB_URI:'mongodb://127.0.0.1:27017/ips_academic_sandbox',
 PORT:'18122',PUBLIC_APP_URL:origin,
 ROOT_EMAIL:'nyoro.ips-academic-test@example.org',ROOT_PASSWORD:'AcademicRootTest2026!',
 SESSION_SECRET:'Academic-test-only-HMAC-secret-of-sufficient-length-2026-abcdefghijklmnopqrstuvwxyz',
 RESEND_API_KEY:'',FROM_EMAIL:'',IPS_ACADEMIC_TEST_SETTLEMENT:'false',
 IPS_ACADEMIC_LOCAL_TOUR_TEST:tourEnabled?'true':'false',RENDER_GIT_COMMIT:process.env.GITHUB_SHA||''};
const proc=spawn(process.execPath,['src/app.mjs'],{env:vars,stdio:['ignore','pipe','pipe']});
let mongo,browser,log='',count=0;
const proofEnabled=process.env.IPS_ACADEMIC_VIDEO_PROOF==='true';
const evidenceRoot='academic-browser-evidence';
const proofChecks=[],proofPages=[],openPages=[];
const rolesByEmail=new Map([[vars.ROOT_EMAIL,'Nyoro Root Admin']]);
for(const stream of [proc.stdout,proc.stderr])stream.on('data',d=>log=(log+String(d)).slice(-1900));
const pass=async(label,fn)=>{
 const startedAt=new Date().toISOString(),started=Date.now();
 try{
  await fn();count++;
  proofChecks.push({label,status:'PASS',startedAt,durationMs:Date.now()-started});
  console.log('PASS ACADEMIC '+browserLabel+' '+label);
 }catch(error){
  proofChecks.push({label,status:'FAIL',startedAt,durationMs:Date.now()-started,
   errorType:error?.name||'Error'});
  console.error('FAILED ACADEMIC '+browserLabel+' '+label);
  // Capture the actual failing isolated workspace before cleanup, including
  // Chrome where video recording is deliberately not enabled.
  for(const [i,page] of openPages.filter(p=>!p.isClosed()).slice(-6).entries())try{await page.screenshot({path:join(evidenceRoot,'FAIL-'+String(proofChecks.length).padStart(3,'0')+'-'+i+'.png'),fullPage:true,animations:'disabled'})}catch{}
  throw error;
 }
};
const pageOpen=async(mobile,customViewport,storageState)=>{
 const viewport=customViewport||(mobile?{width:390,height:844}:{width:1440,height:910});
 const page=await browser.newPage({viewport,...(storageState?{storageState}:{}),...(proofEnabled?{
  recordVideo:{dir:join(evidenceRoot,'videos'),size:{width:1280,height:800}}
 }:{})});
 openPages.push(page);
 if(proofEnabled)proofPages.push({page,role:'Public visitor',viewport});
 return page;
};
const overflow=async page=>{const n=await page.evaluate(()=>({width:document.documentElement.scrollWidth,inner:innerWidth}));
 assert.ok(n.width<=n.inner+7,'Academic screen horizontal overflow '+JSON.stringify(n))};
const screen=async(page,id)=>page.screenshot({path:'academic-browser-evidence/'+id+'.png',fullPage:true,animations:'disabled'});
// Challenge creation and delivery are recoverable asynchronous operations.
// Verify a new real outbox row, never accidentally reuse a previous recovery link.
async function waitForFreshMail(filter,previousId){
 const collection=mongo.db.collection('academic_evaluation_mail');
 for(let i=0;i<40;i++){
  const mail=await collection.findOne({...filter,...(previousId?{_id:{$ne:previousId}}:{})},{sort:{createdAt:-1}});
  if(mail?.text)return mail;
  await sleep(300);
 }
 throw Error('New synthetic challenge delivery was not persisted within the bounded wait');
}
async function signIn(page,email,password){
 const videoEntry=proofPages.find(p=>p.page===page);
 if(videoEntry)videoEntry.role=rolesByEmail.get(email)||'Fictional authenticated user';
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 if(page.viewportSize()?.width<=600){
  await page.locator('details.mobile-nav summary').click();
 }
 await page.getByRole('button',{name:'Login',exact:true}).click();
 await page.locator('input[name=email]').fill(email);
 await page.locator('input[name=password]').fill(password);
 const [loginResponse]=await Promise.all([
  page.waitForResponse(r=>r.url()===origin+'/api/auth/login'&&r.request().method()==='POST'),
  page.getByRole('button',{name:'Open my IPS workspace'}).click()
 ]);
 assert.equal(loginResponse.status(),200,'Expected genuine successful login; HTTP '+loginResponse.status());
 try{await page.locator('.workspace').waitFor({timeout:15000});
     await page.locator('.metric').first().waitFor({timeout:15000})}
 catch(e){console.error('ACADEMIC_SIGNIN_VIEW',(await page.locator('body').innerText()).slice(0,1300));throw e}
}
try{
 for(let i=0;i<100;i++){try{const r=await fetch(origin+'/api/health');if(r.ok&&(await r.json()).ready)break}catch{}if(i===99)throw Error('Academic runtime not healthy '+log);await sleep(240)}
 mongo=await mongoose.createConnection(vars.MONGODB_URI).asPromise();
 const a=mongo.db.collection('academic_accounts');
 const [student,specialist,manager,staff]=await Promise.all([
  a.findOne({role:'student',username:{$regex:'^PrivateScholar'}}),
  a.findOne({role:'specialist',name:'Evaluation Academic Nursing Editor'}),
  a.findOne({role:'manager',department:'client_relations',name:'Academic Client Relations Manager',email:{$regex:'^clientrelations-manager-'},status:'active',verified:true}),
  a.findOne({role:'staff',department:'client_relations',name:'Academic Client Relations Associate',email:{$regex:'^clientrelations-staff-'},status:'active',verified:true})
 ]);
 for(const identity of [student,specialist,manager,staff])assert.ok(identity?.email,'Missing lifecycle identity before Chrome journey');
 assert.equal(staff.managerId,manager.id,'Expected the original linked Client Relations lifecycle identities');
 for(const [identity,role] of [[student,'Student / Researcher'],[specialist,'Specialist'],[manager,'Client Relations Manager'],[staff,'Client Relations Staff']])
  rolesByEmail.set(identity.email,role);
 browser=await chromium.launch({channel:browserChannel,headless:true,args:['--no-sandbox']});
 await mkdir(evidenceRoot,{recursive:true});
 if(proofEnabled)await mkdir(join(evidenceRoot,'videos'),{recursive:true});
 const publicPage=await pageOpen(false);
 await pass('IPS ACADEMIC SERVICES homepage with research and academic identity',async()=>{
  await publicPage.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await publicPage.getByRole('heading',{name:/Expert guidance for your academic journey/i}).waitFor();
  await publicPage.getByText('Thesis & Dissertation Guidance',{exact:true}).first().waitFor();
  const photo=publicPage.locator('.photo-story img');
  await photo.scrollIntoViewIfNeeded();
  await publicPage.waitForFunction(()=>{const p=document.querySelector('.photo-story img');return p&&p.complete&&p.naturalWidth>0},null,{timeout:18000});

  assert.ok((await publicPage.locator('body').innerText()).includes('Students & Researchers'));
  await overflow(publicPage);await screen(publicPage,'01-academic-homepage');
 });
 await pass('Public written support and verified data-rights contact are reachable without registration',async()=>{
  await publicPage.locator('.topnav').getByRole('button',{name:'Contact IPS'}).click();
  await publicPage.getByRole('heading',{name:'Tell IPS what you need.'}).waitFor();
  assert.equal(await publicPage.locator('form[data-form=public-contact]').count(),1);
  await publicPage.locator('select[name=category]').selectOption('privacy_request');
  await publicPage.locator('form[data-form=public-contact] input[name=email]').fill('privacy-browser-evaluation@example.org');
  await publicPage.locator('input[name=subject]').fill('Request review of my IPS data');
  await publicPage.locator('textarea[name=message]').fill(
   'Please explain how to obtain my records and correct any inaccurate information.');
  await publicPage.locator('input[name=privacyConsent]').check();
  await publicPage.getByRole('button',{name:'Send private request'}).click();
  await publicPage.getByText('IPS issued a one-use email verification link',{exact:false}).waitFor();
  const mail=await mongo.db.collection('academic_evaluation_mail').findOne({
   to:'privacy-browser-evaluation@example.org',
   subject:'Confirm your written IPS Academic Services request'});
  assert.ok(mail?.text.includes('#contactverify='));
  await publicPage.locator('.topnav').getByRole('button',{name:'Privacy'}).click();
  await publicPage.getByRole('heading',{name:'Discreet academic support with accountable data handling.'}).waitFor();
  await overflow(publicPage);
  await screen(publicPage,'35-public-data-rights-policy');
  await publicPage.locator('a.mark[data-nav=home]').click();
  await publicPage.locator('img.hero-photo').waitFor();
 });
 let seriousComplaintId='';
 const seriousComplaintMail='serious-complaint-browser-evaluation@example.org',seriousComplaintSubject='Fictional serious public complaint independent review';
 const seriousComplaintText='Please preserve my written concern and arrange an independent review of the fictional public complaint.';
 await pass('Guest submits serious public complaint, verifies actual email and creates one private record without registration',async()=>{
  await publicPage.locator('.topnav').getByRole('button',{name:'Contact IPS'}).click();
  const report=publicPage.locator('form[data-form=public-contact]');
  await report.locator('select[name=category]').selectOption('serious_complaint');
  await report.locator('input[name=email]').fill(seriousComplaintMail);
  await report.locator('input[name=subject]').fill(seriousComplaintSubject);
  await report.locator('textarea[name=message]').fill(seriousComplaintText);
  await report.locator('input[name=privacyConsent]').check();
  await report.getByRole('button',{name:'Send private request'}).click();
  await publicPage.getByText('IPS issued a one-use email verification link',{exact:false}).waitFor();
  const contacts=mongo.db.collection('academic_public_contacts');
  const pending=await contacts.findOne({email:seriousComplaintMail,category:'serious_complaint'});
  assert.equal(pending.contactVerified,false);assert.equal(pending.status,'awaiting_verification');
  seriousComplaintId=pending.id;
  let mail;for(let i=0;i<30;i++){mail=await mongo.db.collection('academic_evaluation_mail').findOne({to:seriousComplaintMail,subject:'Confirm your written IPS Academic Services request'});if(mail)break;await sleep(300)}
  const link=mail?.text.match(/https?:\/\/[^\s]+\/#contactverify=[^\s]+/)?.[0];assert.ok(link);
  await publicPage.goto(link,{waitUntil:'domcontentloaded'});
  await publicPage.getByRole('button',{name:'Verify my written request'}).click();
  await publicPage.getByText('Your email is verified.',{exact:false}).waitFor();
  const verified=await contacts.findOne({id:seriousComplaintId});
  assert.equal(verified.contactVerified,true);assert.equal(verified.seriousReview.reviewStatus,'pending');assert.equal(verified.assignedTo,'');
  assert.equal(verified.message,seriousComplaintText);assert.equal(await contacts.countDocuments({id:seriousComplaintId}),1);
  assert.equal(await mongo.db.collection('academic_notifications').countDocuments({kind:'written_contact',message:{$regex:seriousComplaintId}}),0);
  await overflow(publicPage);await screen(publicPage,'55-verified-serious-public-complaint');
 });
 await pass('Academic website uses verified real photography and signup confirms passwords',async()=>{
  await publicPage.locator('img.hero-photo').waitFor();
  const photo=publicPage.locator('img.hero-photo');
  assert.ok((await photo.getAttribute('src')).startsWith('https://images.unsplash.com/photo-'));
  assert.equal(await publicPage.locator('img[src$=".svg"]').count(),0);
  await publicPage.getByRole('button',{name:'Student / Researcher',exact:true}).click();
  await publicPage.locator('input[name=confirmPassword]').waitFor();
  await publicPage.locator('input[name=username]').fill('VisualScholar');
  await publicPage.locator('input[name=email]').fill('visual.invalid.review@example.org');
  await publicPage.locator('input[name=password]').fill('AcademicSecure2026!');
  await publicPage.locator('input[name=confirmPassword]').fill('AcademicSecure2027!');
  await publicPage.locator('input[name=privacyConsent]').check();
  await publicPage.getByRole('button',{name:'Create private IPS account'}).click();
  await publicPage.getByText('Confirm password must match').waitFor();
  // Fresh browser application: five negative requests within the unchanged seven-request limit.
  const registrationRejections=await publicPage.evaluate(async existingUsername=>{
   const outcomes=[];
   const post=async(username,password,suffix)=>{
    const email='negative-registration-'+suffix+'-'+Date.now()+'@example.org';
    const response=await fetch('/api/auth/register',{method:'POST',credentials:'same-origin',
     headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'student',username,email,password,confirmPassword:password,privacyConsent:true})});
    outcomes.push({email,status:response.status,body:await response.json()});
   };
   await post(existingUsername.toUpperCase(),'AcademicSecure2026!','duplicate');
   for(const [suffix,weak] of [['length','Aa1!xyz'],['uppercase','academic2026!'],['digit','AcademicSecure!'],['symbol','Academic2026']])
    await post('Rejected'+suffix,weak,suffix);
   return outcomes;
  },student.username);
  assert.equal(registrationRejections[0].status,409);
  assert.ok(registrationRejections.slice(1).every(x=>x.status===400),JSON.stringify(registrationRejections.map(x=>x.status)));
  assert.equal(await a.countDocuments({email:{$in:registrationRejections.map(x=>x.email)}}),0);
  assert.equal(await mongo.db.collection('academic_evaluation_mail').countDocuments({to:{$in:registrationRejections.map(x=>x.email)}}),0);
  console.log('SCENARIO WITNESS C03 C04: case-insensitive duplicate username and all four weak password conditions denied with no account or verification email');
  await publicPage.getByRole('button',{name:'Academic services',exact:true}).click();
 });
 await pass('Specialist signup shows the actual versioned agreement, signature and acceptance controls',async()=>{
  await publicPage.getByRole('button',{name:'Join our specialist network'}).click();
  const terms=publicPage.locator('details.agreement-box');
  await terms.waitFor();
  assert.ok((await terms.innerText()).includes('ACADEMIC SERVICES'));
  assert.ok((await terms.innerText()).includes('academic integrity'));
  await publicPage.locator('input[name=specialistAgreementVersion]').waitFor({state:'attached'});
  await publicPage.locator('input[name=specialistSignature]').waitFor();
  assert.equal(await publicPage.locator('input[name=specialistAgreementAccepted]').count(),1);
  await overflow(publicPage);
  await screen(publicPage,'25-specialist-signed-confidentiality');
  await publicPage.getByRole('button',{name:'Academic services',exact:true}).click();
 });
 await pass('Verified pending Specialist has a private professional evidence page without academic job authority',async()=>{
  const applicant=await pageOpen(false),mail='credential-browser-'+Date.now()+'@example.org',password='BrowserApplicant2026!';
  try{
   await applicant.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await applicant.getByRole('button',{name:'Join our specialist network'}).click();
   const registration=applicant.locator('form[data-form=register]');
   await registration.locator('input[name=fullName]').fill('Fictional Browser Credential Applicant');
   await registration.locator('input[name=email]').fill(mail);
   await registration.locator('input[name=password]').fill(password);
   await registration.locator('input[name=confirmPassword]').fill(password);
   await registration.locator('input[name=qualification]').fill('Synthetic academic credential test');
   await registration.locator('input[name=expertise][value=academic-editing]').check();
   await registration.locator('input[name=specialistSignature]').fill('Fictional Browser Credential Applicant');
   await registration.locator('input[name=specialistAgreementAccepted]').check();
   await registration.locator('input[name=privacyConsent]').check();
   await registration.getByRole('button',{name:'Submit Specialist application'}).click();
   await applicant.getByRole('heading',{name:'Welcome back'}).waitFor();
   let message;for(let i=0;i<30;i++){message=await mongo.db.collection('academic_evaluation_mail').findOne({to:mail,subject:'Confirm your IPS Academic Services email'});if(message)break;await sleep(300)}
   assert.ok(message?.text);const link=message.text.match(/https?:\/\/[^\s]+\/#verify=[^\s]+/)?.[0];assert.ok(link);
   await applicant.goto(link,{waitUntil:'domcontentloaded'});
   await applicant.getByRole('button',{name:'Verify my email'}).click();
   await applicant.getByRole('button',{name:'Pending Specialist application'}).click();
   const access=applicant.locator('form[data-form=applicant-access]');
   await access.locator('input[name=email]').fill(mail);await access.locator('input[name=password]').fill(password);
   await access.getByRole('button',{name:'Open my application'}).click();
   await applicant.getByRole('heading',{name:'Your professional application'}).waitFor();
   const evidence=applicant.locator('form[data-form=applicant-evidence]');
   await evidence.locator('input[name=upload]').setInputFiles({name:'fictional-credential.txt',mimeType:'text/plain',buffer:Buffer.from('Synthetic professional evidence only, not a real credential.')});
   await evidence.getByRole('button',{name:'Submit screened document'}).click();
   await applicant.getByRole('link',{name:'fictional-credential.txt'}).waitFor();
   assert.equal((await applicant.request.get(origin+'/api/academic/commissions')).status(),401);
   const stored=await mongo.db.collection('academic_accounts').findOne({email:mail});
   assert.equal(stored.status,'pending_review');assert.equal(stored.approved,false);assert.equal(stored.credentialFiles.length,1);
   await overflow(applicant);await screen(applicant,'48-restricted-specialist-credential-evidence');
  }finally{await applicant.close()}
 });
 await pass('Academic catalogue contains 16 real disciplines and detailed subject-specific enquiries',async()=>{
  await publicPage.getByRole('button',{name:'Academic services',exact:true}).click();
  await publicPage.getByRole('button',{name:'All academic services'}).count().catch(()=>0);
  await publicPage.locator('.service-card').first().waitFor();
  assert.equal(await publicPage.locator('.service-card').count(),16);
  await publicPage.getByRole('button',{name:'Theses & Research'}).click();
  assert.ok((await publicPage.locator('.service-card').count())>2);
  await screen(publicPage,'02-academic-service-catalogue');
  await publicPage.locator('.service-card').first().getByRole('button',{name:'View service'}).click();
  await publicPage.getByRole('button',{name:'Request a quote for this service'}).waitFor();
  await screen(publicPage,'03-academic-service-details');
  await publicPage.getByRole('button',{name:'Request a quote for this service'}).click();
  await publicPage.locator('select[name=academicLevel]').waitFor();
  await publicPage.locator('textarea[name=requirements]').waitFor();
  assert.equal(await publicPage.locator('input[name=deadline]').getAttribute('min'),new Date().toISOString().slice(0,10),'The quotation date picker must not offer past deadlines');
  await publicPage.locator('input[name=username]').waitFor();
  const abandonedEmail='abandoned-quote-'+Date.now()+'@example.org';
  await publicPage.locator('input[name=email]').fill(abandonedEmail);
  await publicPage.locator('textarea[name=requirements]').fill('Unsubmitted fictional brief; navigating away must not create any quotation or email.');
  await publicPage.locator('a.mark[data-nav=home]').click();
  await publicPage.locator('img.hero-photo').waitFor();
  assert.equal(await mongo.db.collection('academic_quotations').countDocuments({contactEmail:abandonedEmail}),0);
  assert.equal(await mongo.db.collection('academic_evaluation_mail').countDocuments({to:abandonedEmail}),0);
  console.log('SCENARIO WITNESS V10: abandoning a filled but unsubmitted guest enquiry creates no case or email');
  await publicPage.getByRole('button',{name:'Academic services',exact:true}).click();
  await publicPage.locator('.service-card').first().getByRole('button',{name:'View service'}).click();
  await publicPage.getByRole('button',{name:'Request a quote for this service'}).click();
  await publicPage.locator('input[name=username]').waitFor();
  await screen(publicPage,'04-subject-specific-private-quotation');
 });
 await pass('Guest receives and responds to the genuine written offer without signup',async()=>{
  const guestMail='guest-visual-flow-'+Date.now().toString(36)+'@example.org';
  await publicPage.locator('select[name=serviceId]').selectOption('academic-editing');
  await publicPage.locator('details.additional-services summary').click();
  await publicPage.locator('input[name=additionalServiceIds][value=references-formatting]').check();
  await publicPage.locator('select[name=academicLevel]').selectOption('Undergraduate');
  await publicPage.locator('input[name=username]').fill('PrivateGuestVisual2026');
  await publicPage.locator('input[name=email]').fill(guestMail);
  await publicPage.locator('input[name=subject]').fill('Student-owned Research Methods');
  await publicPage.locator('input[name=requiredTools]').fill('Microsoft Word, Zotero');
  await publicPage.locator('textarea[name=requirements]').fill(
   'Please review my independently authored methodology section for clarity and reference-format consistency.');
  await publicPage.locator('input[name=privacyConsent]').check();
  await publicPage.locator('input[name=integrityAcknowledged]').check();
  // Deliver the first real request to MongoDB, then simulate losing the browser
  // response. This is not a mocked business result: the server actually writes
  // and sends the synthetic verification message before the connection fails.
  const endpoint='**/api/academic/guest-quote';
  let firstRequestId='',firstReference='';
  const loseResponse=async route=>{
   firstRequestId=route.request().postDataJSON().requestId;
   const response=await route.fetch();
   assert.equal(response.status(),202);
   firstReference=(await response.json()).reference;
   await route.abort('failed');
  };
  await publicPage.route(endpoint,loseResponse,{times:1});
  await publicPage.locator('form[data-form=guest-quote]').getByRole('button',{name:'Send request'}).click();
  await publicPage.locator('[data-intake-error]').waitFor();
  assert.ok(firstRequestId&&firstReference);
  assert.equal(await publicPage.locator('input[name=email]').inputValue(),guestMail);
  assert.equal(await publicPage.locator('textarea[name=requirements]').inputValue(),
   'Please review my independently authored methodology section for clarity and reference-format consistency.');
  const retryRequest=publicPage.waitForRequest(r=>r.url().endsWith('/api/academic/guest-quote')&&r.method()==='POST');
  await publicPage.locator('form[data-form=guest-quote]').getByRole('button',{name:'Send request'}).click();
  assert.equal((await retryRequest).postDataJSON().requestId,firstRequestId);
  await publicPage.getByText('needs email confirmation',{exact:false}).waitFor();
  assert.ok((await publicPage.locator('body').innerText()).includes(firstReference));
  assert.equal(await mongo.db.collection('academic_quotations').countDocuments({contactEmail:guestMail}),1);
  assert.deepEqual((await mongo.db.collection('academic_quotations').findOne({contactEmail:guestMail})).serviceIds,['academic-editing','references-formatting']);
  assert.deepEqual((await mongo.db.collection('academic_quotations').findOne({contactEmail:guestMail})).requiredTools,['microsoft word','zotero']);
  assert.equal(await mongo.db.collection('academic_evaluation_mail').countDocuments({
   to:guestMail,subject:'Confirm your confidential IPS Academic Services quotation request'}),1);
  const verification=await mongo.db.collection('academic_evaluation_mail').findOne({
   to:guestMail,subject:'Confirm your confidential IPS Academic Services quotation request'});
  assert.ok(verification?.text);
  const confirmation=verification.text.match(/http:\/\/127\.0\.0\.1:18122\/#guestconfirm=[^\s]+/)?.[0];
  assert.ok(confirmation,'Guest must get a genuine one-use verification link');
  const quoteId=confirmation.match(/&ref=(IPS-Q-[A-F0-9]{18})/)?.[1];
  assert.ok(quoteId);
  await mongo.db.collection('academic_quotations').updateOne({id:quoteId},{$set:{verifyUntil:new Date(0)}});
  await publicPage.goto(confirmation,{waitUntil:'domcontentloaded'});
  await publicPage.getByRole('button',{name:'Confirm my academic enquiry'}).click();
  await publicPage.getByText('The private enquiry confirmation expired or was already used.',{exact:false}).waitFor();
  await publicPage.getByRole('button',{name:'Resend quotation verification',exact:true}).click();
  const recovery=publicPage.locator('form[data-form=guest-confirm-resend]');
  assert.equal(await recovery.locator('[name=email]').inputValue(),guestMail);
  assert.equal(await recovery.locator('[name=reference]').inputValue(),quoteId);
  await recovery.getByRole('button',{name:'Resend quotation verification link'}).click();
  await publicPage.getByText('IPS is processing a replacement one-use link',{exact:false}).waitFor();
  const replacement=await waitForFreshMail({to:guestMail,subject:'Confirm your confidential IPS Academic Services quotation request'},verification._id);
  const freshLink=replacement.text.match(/http:\/\/127\.0\.0\.1:18122\/#guestconfirm=[^\s]+/)?.[0];
  assert.ok(freshLink&&freshLink!==confirmation);
  assert.equal(await mongo.db.collection('academic_quotations').countDocuments({contactEmail:guestMail}),1);
  await publicPage.goto(confirmation,{waitUntil:'domcontentloaded'});
  await publicPage.getByRole('button',{name:'Confirm my academic enquiry'}).click();
  await publicPage.getByText('The private enquiry confirmation expired or was already used.',{exact:false}).waitFor();
  await publicPage.goto(freshLink,{waitUntil:'domcontentloaded'});
  await publicPage.getByRole('button',{name:'Confirm my academic enquiry'}).click();
  await publicPage.getByText('Your enquiry is verified.',{exact:false}).waitFor();
  assert.equal(await publicPage.locator('form[data-form=register]').count(),0,
   'Confirmation must not force an account registration form');
  const guestFile=publicPage.locator('form[data-form=guest-reference-upload]');
  await guestFile.locator('input[type=file]').setInputFiles({name:'guest-browser-instructions.txt',mimeType:'text/plain',buffer:Buffer.from('Fictional permitted research-methods and formatting instructions supplied by the verified guest.')});
  await guestFile.getByRole('button',{name:'Upload supporting document'}).click();
  await publicPage.getByText('Supporting document securely attached to your original enquiry.',{exact:false}).waitFor();
  await publicPage.getByText('guest-browser-instructions.txt',{exact:true}).waitFor();
  const guestDocumentQuote=await mongo.db.collection('academic_quotations').findOne({id:quoteId});
  assert.equal(guestDocumentQuote.scopeRevision,1);
  assert.equal(guestDocumentQuote.guestReferenceHistory.length,1);
  assert.equal(await mongo.db.collection('academic_quotations').countDocuments({contactEmail:guestMail}),1);
  await overflow(publicPage);await screen(publicPage,'48-verified-guest-supporting-document');
  console.log('SCENARIO WITNESS V11: verified guest browser supporting document, same enquiry, fresh scope version');
  const auth=await fetch(origin+'/api/auth/login',{method:'POST',
   headers:{'Content-Type':'application/json',Origin:origin},
   body:JSON.stringify({email:vars.ROOT_EMAIL,password:vars.ROOT_PASSWORD})});
  assert.equal(auth.status,200);
  const rootCookie=(auth.headers.get('set-cookie')||'').split(';')[0];
  assert.ok(rootCookie.startsWith('ips_academic_session='));
  const rootPost=async(endpoint,body)=>{
   const r=await fetch(origin+'/api'+endpoint,{method:'POST',
    headers:{'Content-Type':'application/json',Origin:origin,Cookie:rootCookie},
    body:JSON.stringify(body)});
   const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data;
  };
  await rootPost('/academic/quotes/'+quoteId+'/scope',{
   scopeRevision:1,decision:'approved',note:'Permitted research-methods review of a student-owned manuscript.'});
  await rootPost('/academic/quotes/'+quoteId+'/offer',{
   scopeRevision:1,priceMinor:42000,
   deliverables:'Written methodology review, language annotations and citation-format feedback.',
   terms:'The Student remains the author; one documented feedback cycle is provided without fabricated citations.'});
  const queued=await mongo.db.collection('academic_notification_deliveries')
   .find({to:guestMail,kind:'quotation'}).sort({createdAt:-1}).limit(1).toArray();
  assert.equal(queued.length,1);
  const link=queued[0].text.match(/http:\/\/127\.0\.0\.1:18122\/#guestoffer=[^\s]+/)?.[0];
  assert.ok(link,'Guest offer must have an actual written-offer link');
  assert.ok(!queued[0].text.includes('420.00'));
  await publicPage.goto(link,{waitUntil:'domcontentloaded'});
  try{
   await publicPage.getByRole('heading',{name:'Your IPS academic offer'}).waitFor({timeout:12000});
  }catch(err){
   const body=(await publicPage.locator('body').innerText()).slice(0,900);
   console.error('IPS_GUEST_OFFER_BROWSER_DIAG',JSON.stringify({
    body,headings:await publicPage.locator('h1,h2').allInnerTexts()}));
   await screen(publicPage,'36-failed-guest-quotation-journey');
   throw err;
  }
  await publicPage.getByText('Your reviewed written quotation').waitFor();
  assert.match(await publicPage.locator('body').innerText(),/Academic Editing & Proofreading \+ Referencing & Document Formatting/);
  await publicPage.getByText('microsoft word, zotero',{exact:false}).first().waitFor();
  console.log('SCENARIO WITNESS Q06 Q10: browser selected combined scope and named software survive guest verification, retry and written quotation');
  assert.equal(await publicPage.locator('form[data-form=guest-offer-changes]').count(),1);
  assert.equal(await publicPage.locator('form[data-form=register]').count(),0);
  await screen(publicPage,'36-verified-guest-real-quotation-no-registration');
  await publicPage.setViewportSize({width:390,height:844});
  await overflow(publicPage);
  await screen(publicPage,'37-mobile-guest-written-quotation');
  await publicPage.setViewportSize({width:1440,height:910});
  await publicPage.locator('textarea[name=note]').fill(
   'Please add an explanation of the limits of the methodology advice in the quote.');
  await publicPage.getByRole('button',{name:'Send my written question'}).click();
  await publicPage.getByText('IPS received your request.',{exact:false}).waitFor();
  const pending=await mongo.db.collection('academic_quotations').findOne({id:quoteId});
  assert.equal(pending.guestReviewVersion,pending.offerVersion);
  await rootPost('/academic/quotes/'+quoteId+'/revise-offer',{
   offerVersion:pending.offerVersion,priceMinor:46000,
   deliverables:'Updated written academic methodology review with ethics and reference-format feedback.',
   terms:'Student authorship and documented limits to research guidance remain mandatory.',
   reason:'Guest asked IPS to clarify the methodology consultation and scope in the written offer.'});
  const revised=await mongo.db.collection('academic_notification_deliveries')
   .find({to:guestMail,kind:'quotation'}).sort({createdAt:-1}).limit(1).toArray();
  const newLink=revised[0]?.text.match(/http:\/\/127\.0\.0\.1:18122\/#guestoffer=[^\s]+/)?.[0];
  assert.ok(newLink&&newLink!==link);
  await publicPage.goto(link,{waitUntil:'domcontentloaded'});
  await publicPage.getByText('This private quotation link is invalid or expired.',{exact:false}).waitFor();
  await publicPage.goto(newLink,{waitUntil:'domcontentloaded'});
  await publicPage.getByText('Your reviewed written quotation').waitFor();
  await publicPage.getByRole('button',{name:'Decline this quotation'}).click();
  await publicPage.getByText('Your quotation was declined and closed.',{exact:false}).waitFor();
  assert.equal((await mongo.db.collection('academic_quotations').findOne({id:quoteId})).status,'declined');
 });
 await pass('Self-service password recovery and email-verification resend work in the real browser',async()=>{
  const p=await pageOpen(false);
  await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await p.getByRole('button',{name:'Login',exact:true}).click();
  await p.getByRole('button',{name:'Forgot password?'}).click();
  await p.getByRole('heading',{name:'Reset your password'}).waitFor();
  await p.locator('input[name=email]').fill(student.email);
  const filter={to:student.email,subject:'Your private IPS password recovery'};
  const previous=await mongo.db.collection('academic_evaluation_mail').findOne(filter,{sort:{createdAt:-1}});
  await p.getByRole('button',{name:'Email recovery link'}).click();
  await p.getByText('If this account is verified, a one-use recovery link is being emailed now.').waitFor();
  const mail=await waitForFreshMail(filter,previous?._id);
  if(previous)assert.notEqual(mail.text,previous.text,'Recovery must issue a new single-use challenge');
  assert.ok(mail&&mail.text.includes('#recover='),'Actual automatic recovery mail must be persisted');
  const extract=mail.text.match(/(http:\/\/127\.0\.0\.1:18122\/#recover=[^\s]+)/);
  assert.ok(extract,'Recovery URL must be actionable');
  await p.goto(extract[1],{waitUntil:'domcontentloaded'});
  await p.getByRole('heading',{name:'Set a new password'}).waitFor();
  await p.locator('input[name=confirmPassword]').waitFor();
  await p.getByRole('button',{name:'Login',exact:true}).click();
  await p.getByRole('button',{name:'Resend email verification'}).click();
  await p.getByRole('heading',{name:'Resend your verification link'}).waitFor();
  await p.locator('input[name=email]').fill(student.email);
  await p.getByRole('button',{name:'Resend verification email'}).click();
  await p.getByText('If verification is pending, IPS is processing a new one-use link. Check your email.').waitFor();
  await overflow(p);
  await p.close();
 });
 let browserPrivacyRef='';
 const studentPage=await pageOpen(false);
 await pass('Authenticated private student academic quotes and completed thesis commission',async()=>{
  await signIn(studentPage,student.email,'RecoveredAcademic2027!');
  await studentPage.getByRole('button',{name:'My quotations'}).click();
  await studentPage.getByText('Academic Editing & Proofreading').first().waitFor();
  await studentPage.getByRole('button',{name:'My academic work'}).click();
  await studentPage.getByText('Academic Editing & Proofreading').first().waitFor();
  await overflow(studentPage);await screen(studentPage,'05-student-academic-workspace');
 });
 await pass('Student browser shows genuine accepted quote billing without invented invoices or receipts',async()=>{
  await studentPage.locator('.sidebar').getByRole('button',{name:'Billing'}).click();
  await studentPage.getByRole('heading',{name:'Your academic billing'}).waitFor();
  await studentPage.getByText('Payment gateway not enabled').first().waitFor();
  await studentPage.getByRole('heading',{name:'Written billing concerns'}).waitFor();
  await overflow(studentPage);
  await screen(studentPage,'29-student-private-billing-no-receipts');
 });
 await pass('Verified Student requests account data access directly and sees its Governance case',async()=>{
  await studentPage.locator('.sidebar').getByRole('button',{name:'Profile',exact:true}).click();
  const form=studentPage.locator('form[data-form=privacy-request]');
  await form.waitFor();
  const requestId=await form.locator('input[name=requestId]').inputValue();
  await form.locator('select[name=type]').selectOption('access');
  await form.getByRole('button',{name:'Send private data request'}).click();
  await studentPage.getByText('Your verified privacy request').waitFor();
  const caseRow=await mongo.db.collection('academic_public_contacts')
   .findOne({sourceAccountId:student.id,requestId});
  assert.ok(caseRow?.id);browserPrivacyRef=caseRow.id;
  assert.equal(caseRow.category,'privacy_request');
  assert.equal(caseRow.contactVerified,true);
  assert.equal(caseRow.automaticErasure,false);
  assert.equal(await studentPage.locator('.record').filter({hasText:caseRow.id}).count(),1,
   'The new verified privacy request must appear exactly once, even when older requests exist');
  assert.equal(await studentPage.locator('form[data-form=public-contact]').count(),0,
   'Verified customer must not be forced into another email-verification journey');
  await overflow(studentPage);
  await screen(studentPage,'45-student-verified-privacy-request');
 });
 await pass('Student uploads and downloads an academic brief directly inside a pre-commission quotation',async()=>{
  await studentPage.locator('.sidebar').getByRole('button',{name:'My quotations'}).click();
  await studentPage.getByRole('button',{name:'Open enquiry'}).first().click();
  await studentPage.getByRole('heading',{name:'Supporting documents'}).waitFor();
  assert.equal(await studentPage.locator('.record').count(),0,'Opened academic enquiry must not keep the whole quotation list above the workroom');
  await studentPage.locator('form[data-form=quote-upload] input[name=upload]').setInputFiles({
   name:'student-scope-reference.txt',mimeType:'text/plain',
   buffer:Buffer.from('Academic research author-provided university guidance and literature review scope notes.')});
  await studentPage.locator('form[data-form=quote-upload]').getByRole('button',{name:'Upload document'}).click();
  await studentPage.getByText('Supporting academic document attached to this enquiry.').waitFor();
  await studentPage.locator('a[href*="/api/academic/quote-files/"]').first().waitFor();
  await studentPage.locator('form[data-form=quote-upload] input[name=upload]').setInputFiles({
   name:'student-large-thesis-reference.txt',mimeType:'text/plain',
   buffer:Buffer.alloc(6*1024*1024,65)});
  await studentPage.locator('form[data-form=quote-upload]').getByRole('button',{name:'Upload document'}).click();
  await studentPage.getByText('Your large academic document is securely attached to this enquiry.')
   .waitFor({timeout:20000});
  const large=await mongo.db.collection('academic_quote_files').findOne({
   filename:'student-large-thesis-reference.txt',blobId:{$exists:true}});
  assert.ok(large?.blobId);
  assert.equal(large.byteLength,6*1024*1024);

  await screen(studentPage,'19-student-precommission-quote-files-and-messages');
  await studentPage.locator('.sidebar').getByRole('button',{name:'My academic work'}).click();
 });
 await pass('Student sees actual approved academic file through private authenticated download',async()=>{
  await studentPage.getByRole('button',{name:'Open job'}).first().click();
  await studentPage.locator('a[download]').first().waitFor();
  const caseForm=studentPage.locator('form[data-form=case-upload]');
  await caseForm.locator('input[name=upload]').setInputFiles({
   name:'student-large-project-reference.txt',mimeType:'text/plain',
   buffer:Buffer.alloc(6*1024*1024,66)});
  await caseForm.getByRole('button',{name:'Upload document'}).click();
  await studentPage.getByText('Your large academic reference is securely attached to this workroom.')
   .waitFor({timeout:20000});
  const reference=await mongo.db.collection('academic_private_files').findOne({
   filename:'student-large-project-reference.txt',blobId:{$exists:true}});
  assert.ok(reference?.blobId);
  assert.equal(reference.byteLength,6*1024*1024);

  await studentPage.getByText('Centralized company relay prevents uncontrolled student–Specialist messaging').count().catch(()=>0);
  await screen(studentPage,'06-student-academic-delivery');
 });
 await pass('Student reports an actual private document download issue from its own file row',async()=>{
  const file=await mongo.db.collection('academic_private_files').findOne({filename:'student-large-project-reference.txt',blobId:{$exists:true}});
  assert.ok(file?.id);
  await studentPage.locator('[data-action="support-context"][data-id="commission::'+file.commissionId+'::document_download::'+file.id+'"]').click();
  const report=studentPage.locator('form[data-form=support]');
  assert.equal(await report.locator('select[name=category]').inputValue(),'document_download');
  assert.equal(await report.locator('input[name=recordReference]').inputValue(),file.commissionId);
  assert.equal(await report.locator('input[name=documentReference]').inputValue(),file.id);
  await report.locator('textarea[name=message]').fill('Please check the exact private reference file associated with my verified account.');
  const submitted=studentPage.waitForResponse(r=>r.url()===origin+'/api/support'&&r.request().method()==='POST');
  await report.getByRole('button',{name:'Send message'}).click();
  const response=await submitted;assert.equal(response.status(),201,'Owned historical job and its exact file must be accepted by support');
  await studentPage.getByText('Your support case is linked to the original academic record.').waitFor();
  await studentPage.getByRole('button',{name:'Check linked record'}).click();
  await studentPage.getByText('stored bytes match the recorded SHA-256',{exact:false}).waitFor();
  const stored=await mongo.db.collection('academic_support_cases').findOne({'supportContext.fileId':file.id,ownerId:student.id});
  assert.equal(stored.latestDiagnosis.code,'document_download_ready');
  await overflow(studentPage);await screen(studentPage,'52-linked-document-diagnostic');
  await studentPage.getByRole('button',{name:'Return to linked record'}).click();
  await studentPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  await studentPage.locator('a[download][href="/api/academic/files/'+file.id+'"]').waitFor();
  await studentPage.getByRole('button',{name:'← Back to jobs'}).click();
  const historical=studentPage.locator('form[data-form=open-academic-reference]');
  await historical.locator('input[name=reference]').fill(file.commissionId);
  await historical.getByRole('button',{name:'Retrieve retained job'}).click();
  await studentPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  await studentPage.locator('a[download][href="/api/academic/files/'+file.id+'"]').waitFor();
  console.log('SCENARIO WITNESS U03: browser links actual file, verifies original storage integrity, and returns to authorized download');
 });
 await pass('Student disputes a previously released academic artifact and sees original evidence preserved for independent review',async()=>{
  const button=studentPage.getByRole('button',{name:'Dispute quality'}).first();await button.waitFor();await button.click();
  const report=studentPage.locator('form[data-form=support]');
  assert.equal(await report.locator('select[name=category]').inputValue(),'quality_dispute');
  const reference=await report.locator('input[name=recordReference]').inputValue(),fileId=await report.locator('input[name=documentReference]').inputValue();
  const artifact=await mongo.db.collection('academic_private_files').findOne({id:fileId,commissionId:reference});assert.ok(artifact);
  await report.locator('textarea[name=message]').fill('Please independently review this exact previously released academic document.');
  await report.getByRole('button',{name:'Send message'}).click();
  await studentPage.getByText('Your support case is linked to the original academic record.').waitFor();
  await studentPage.getByRole('button',{name:'Check linked record'}).click();
  await studentPage.getByText('retained for independent Quality Assurance review',{exact:false}).waitFor();
  const stored=await mongo.db.collection('academic_support_cases').findOne({'supportContext.fileId':fileId,category:'quality_dispute',ownerId:student.id});
  assert.equal(stored.supportContext.filedFileSha256,artifact.sha256);assert.equal(stored.independentReview.category,'quality_dispute');
  await overflow(studentPage);await screen(studentPage,'54-independent-quality-dispute');
  await studentPage.getByRole('button',{name:'Return to linked record'}).click();
  await studentPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  console.log('SCENARIO WITNESS U11: browser links the exact released artifact to independent QA without opening a new commission');
 });
 await pass('Student has visible academic job inbox, supporting files, replies and functional Back navigation',async()=>{
  await studentPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  assert.equal(await studentPage.locator('.record').count(),0,'Opened academic job must be one focused workroom, not a stacked list');
  await studentPage.getByRole('heading',{name:'Files & delivery'}).waitFor();
  await studentPage.getByRole('heading',{name:'Job messages'}).waitFor();
  await studentPage.locator('form[data-form=case-upload] input[name=upload]').waitFor();
  await studentPage.locator('form[data-form=commission-message]').waitFor();
  // Global Back restores the immediately preceding linked support record.
  await studentPage.locator('.workmain').getByRole('button',{name:'← Back',exact:true}).click();
  await studentPage.getByRole('button',{name:'Return to linked record'}).waitFor();
  await studentPage.getByRole('button',{name:'Return to linked record'}).click();
  await studentPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  // Case-local Back intentionally returns to its worklist regardless of origin.
  await studentPage.getByRole('button',{name:'← Back to jobs',exact:true}).click();
  await studentPage.locator('.record').first().waitFor();
  await studentPage.getByRole('button',{name:'Inbox & messages'}).first().click();
  await studentPage.getByRole('heading',{name:'Inbox & conversations'}).waitFor();
  await overflow(studentPage);
  await screen(studentPage,'16-student-inbox-navigation');
 });
 await pass('Student sees honest Telegram availability without an unverified bot destination',async()=>{
  await studentPage.locator('.sidebar').getByRole('button',{name:'Profile',exact:true}).click();
  await studentPage.getByRole('heading',{name:'Private Telegram updates'}).waitFor();
  await studentPage.getByText('Telegram connection is not yet enabled.').waitFor();
  assert.equal(await studentPage.locator('select[name=contactPreference] option[value=telegram]').count(),0);
  await overflow(studentPage);
  await screen(studentPage,'27-student-honest-telegram-contact');
 });
 const specialistPage=await pageOpen(false);
 await pass('Approved academic Specialist sees only assigned nursing work and IPS coordination',async()=>{
  await signIn(specialistPage,specialist.email,'SpecialistAcademic2026!');
  await specialistPage.locator('.sidebar').getByRole('button',{name:'Assignments & files',exact:true}).click();
  await specialistPage.getByText('Academic Editing & Proofreading').first().waitFor();
  await specialistPage.getByRole('button',{name:'Open job'}).first().click();
  await specialistPage.getByText('Job messages').waitFor();
  await overflow(specialistPage);await screen(specialistPage,'07-approved-specialist-academic-work');
 });
 await pass('Specialist reports the linked assignment and checks existing access without a new grant',async()=>{
  await specialistPage.getByRole('button',{name:'Report job access issue'}).click();
  const report=specialistPage.locator('form[data-form=support]');
  assert.equal(await report.locator('select[name=category]').inputValue(),'assignment_access');
  const reference=await report.locator('input[name=recordReference]').inputValue();assert.match(reference,/^IPS-A-/);
  await report.locator('textarea[name=message]').fill('Please check the current assignment access for my verified Specialist account.');
  await report.getByRole('button',{name:'Send message'}).click();
  await specialistPage.getByText('Your support case is linked to the original academic record.').waitFor();
  await specialistPage.getByRole('button',{name:'Check linked record'}).click();
  await specialistPage.getByText('remains the assigned account',{exact:false}).waitFor();
  await overflow(specialistPage);await screen(specialistPage,'53-linked-specialist-assignment-support');
  await specialistPage.getByRole('button',{name:'Return to linked record'}).click();
  await specialistPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  console.log('SCENARIO WITNESS U02: Specialist browser reports and checks actual current assignment, returning to the authorized workroom');
 });
 await pass('Specialist contests an original QA judgment on their exact previously reviewed artifact',async()=>{
  const job=await mongo.db.collection('academic_commissions').findOne({specialistId:specialist.id,'qaReviewHistory.decision':'return_for_correction'});
  assert.ok(job?.id);
  const prior=job.qaReviewHistory.find(r=>r.decision==='return_for_correction'&&r.specialistId===specialist.id);assert.ok(prior);
  await specialistPage.locator('.sidebar').getByRole('button',{name:'Assignments & files'}).click();
  const lookup=specialistPage.locator('form[data-form=open-academic-reference]');
  await lookup.locator('input[name=reference]').fill(job.id);await lookup.getByRole('button',{name:'Retrieve retained job'}).click();
  await specialistPage.locator('[data-action="support-context"][data-id="commission::'+job.id+'::quality_dispute::'+prior.fileId+'"]').click();
  const report=specialistPage.locator('form[data-form=support]');
  assert.equal(await report.locator('input[name=documentReference]').inputValue(),prior.fileId);
  await report.locator('textarea[name=message]').fill('Please independently review my original submitted academic artifact and its documented QA judgment.');
  await report.getByRole('button',{name:'Send message'}).click();
  await specialistPage.getByText('Your support case is linked to the original academic record.').waitFor();
  await specialistPage.getByRole('button',{name:'Check linked record'}).click();
  await specialistPage.getByText('original QA judgment and exact submitted document are preserved',{exact:false}).waitFor();
  const stored=await mongo.db.collection('academic_support_cases').findOne({ownerId:specialist.id,'supportContext.fileId':prior.fileId,'supportContext.disputeMode':'qa_judgment',status:'open'});
  assert.equal(stored.supportContext.filedFileSha256,prior.sha256);
  await overflow(specialistPage);await screen(specialistPage,'59-specialist-contested-qa-judgment');
  await specialistPage.getByRole('button',{name:'Return to linked record'}).click();
  await specialistPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  console.log('SCENARIO WITNESS QA10: Specialist browser contests exact historical QA finding; no automatic release or access expansion');
 });
 await pass('Specialist updates availability, capacity and turnaround from the real workspace',async()=>{
  await specialistPage.locator('.sidebar').getByRole('button',{name:'Profile',exact:true}).click();
  await specialistPage.getByRole('heading',{name:'Availability & assignments'}).waitFor();
  await specialistPage.locator('select[name=availabilityStatus]').selectOption('limited');
  await specialistPage.locator('input[name=maxConcurrentCases]').fill('1');
  await specialistPage.locator('input[name=turnaroundDays]').fill('7');
  await specialistPage.getByRole('button',{name:'Update my availability'}).click();
  await specialistPage.getByText('limited',{exact:true}).first().waitFor();
  await overflow(specialistPage);await screen(specialistPage,'21-specialist-availability');
 });
 await pass('Specialist browser shows governed work records without invented payouts',async()=>{
  await specialistPage.locator('.sidebar').getByRole('button',{name:'Work records'}).click();
  await specialistPage.getByRole('heading',{name:'Specialist work records'}).waitFor();
  await specialistPage.getByText('No payout is available',{exact:false}).first().waitFor();
  await overflow(specialistPage);
  await screen(specialistPage,'30-specialist-work-records');
 });
 await pass('Real Specialist uploads a 6 MB draft through GridFS, withdraws it and submits a replacement',async()=>{
  const now=new Date(),id='IPS-A-CHROME-BINARY-'+Date.now().toString(36).toUpperCase();
  await mongo.db.collection('academic_commissions').insertOne({
   id,quoteId:'IPS-Q-CHROME-BINARY-'+Date.now().toString(36).toUpperCase(),
   studentId:student.id,specialistId:specialist.id,
   subject:'Synthetic Large Document Upload',serviceId:'academic-editing',
   serviceName:'Academic Editing & Proofreading',
   academicLevel:'Undergraduate',status:'specialist_assigned',
   requirements:'Fictional permitted editing feedback for browser evaluation.',
   paymentStatus:'synthetic_test_only',evaluationPayment:true,
   revisionCount:0,createdAt:now,updatedAt:now,synthetic:true
  });
  await specialistPage.locator('.sidebar').getByRole('button',{name:'Assignments & files'}).click();
  await specialistPage.locator('.record').filter({hasText:'Synthetic Large Document Upload'})
   .getByRole('button',{name:'Open job'}).click();
  const form=specialistPage.locator('form[data-form=case-upload]');
  await form.locator('select[name=purpose]').selectOption('deliverable');
  await form.locator('input[name=upload]').setInputFiles({
   name:'large-academic-feedback.txt',mimeType:'text/plain',
   buffer:Buffer.alloc(6*1024*1024,65)});
  const submission=origin+'/api/academic/commissions/'+id+'/submission-binary';
  // Test both a lost request and a lost acknowledgement after a real commit.
  // This faults the browser transport only; the business endpoint is genuine.
  await specialistPage.route(submission,route=>route.abort('connectionreset'),{times:1});
  await form.getByRole('button',{name:'Upload document'}).click();
  await form.getByText('Connection interrupted. IPS could not confirm this upload.',{exact:false}).waitFor();
  assert.equal(await form.locator('input[name=upload]').evaluate(e=>e.files[0]?.name),'large-academic-feedback.txt');
  const collection=mongo.db.collection('academic_private_files');
  assert.equal(await collection.countDocuments({commissionId:id}),0,'An interrupted request must not be reported as saved');
  let actualStatus=0;
  await specialistPage.route(submission,async route=>{
   const real=await route.fetch();actualStatus=real.status();await real.dispose();await route.abort('connectionreset');
  },{times:1});
  await form.getByRole('button',{name:'Upload document'}).click();
  await specialistPage.getByText('Connection recovered. IPS confirmed your exact file is already awaiting quality review; no duplicate was sent.')
   .waitFor({timeout:20000});
  assert.equal(actualStatus,201,'The lost acknowledgement must follow an actual committed upload');
  assert.equal(await collection.countDocuments({commissionId:id}),1,'The recovered receipt must not create duplicates');
  console.log('SCENARIO WITNESS W10: lost request preserves the browser selection; lost receipt confirms exact stored bytes without duplicate submission');
  const stored=await mongo.db.collection('academic_private_files').findOne({
   filename:'large-academic-feedback.txt',blobId:{$exists:true}});
  assert.ok(stored?.blobId);
  assert.equal(stored.byteLength,6*1024*1024);
  await overflow(specialistPage);
  await screen(specialistPage,'26-specialist-private-large-document');
  await specialistPage.locator('summary').filter({hasText:'Withdraw a mistaken draft'}).click();
  const withdraw=specialistPage.locator('form[data-form=withdraw-draft]');
  assert.equal(await withdraw.locator('input[name=fileId]').inputValue(),stored.id);
  await withdraw.locator('textarea[name=reason]').fill('Fictional test: remove the mistaken draft from the QA queue.');
  await withdraw.locator('input[name=confirmed]').check();
  const withdrawn=specialistPage.waitForResponse(r=>r.url()===origin+'/api/academic/commissions/'+id+'/withdraw-draft'&&r.request().method()==='POST');
  await withdraw.getByRole('button',{name:'Withdraw draft before review'}).click();
  assert.equal((await withdrawn).status(),200);
  await specialistPage.getByText('The draft was withdrawn from review. You can now submit the correct document.').waitFor();
  assert.equal((await mongo.db.collection('academic_commissions').findOne({id})).pendingFileId,undefined);
  await screen(specialistPage,'68-specialist-withdrawn-draft');
  await form.locator('select[name=purpose]').selectOption('deliverable');
  await form.locator('input[name=upload]').setInputFiles({name:'qa-replacement-after-draft-withdrawal.txt',mimeType:'text/plain',buffer:Buffer.from('Fictional replacement submitted to the actual academic QA queue.')});
  await form.getByRole('button',{name:'Upload document'}).click();
  await specialistPage.getByText('Document securely submitted for independent IPS quality review.').waitFor();
  const replacement=await mongo.db.collection('academic_commissions').findOne({id});
  assert.equal(replacement.status,'qa_pending');assert.notEqual(replacement.pendingFileId,stored.id);
  console.log('SCENARIO WITNESS W07: actual Specialist browser withdrew a GridFS draft and sent corrected bytes back to QA');
 });
 const rootPage=await pageOpen(false);
 await pass('Nyoro Root Administration governs students, specialists, academic queues, quality and finance',async()=>{
  await signIn(rootPage,vars.ROOT_EMAIL,vars.ROOT_PASSWORD);
  await rootPage.getByText('Nyoro · Root Administration').first().waitFor();
  await rootPage.getByRole('button',{name:'Specialists',exact:true}).click();
  await rootPage.getByText('Evaluation Academic Nursing Editor').first().waitFor();
  await rootPage.getByText('Agreement signed').first().waitFor();
  await screen(rootPage,'08-nyoro-academic-people-management');
  await rootPage.getByRole('button',{name:'Inbox & messages'}).click();
  await rootPage.getByRole('heading',{name:'Inbox & conversations'}).waitFor();
  assert.ok(await rootPage.locator('[data-work-row]:not([hidden])').count()<=14,
   'Root inbox must not render an endless first page of academic cases');
  await rootPage.locator('input[data-work-search]').fill('Pediatric Nursing Research');
  assert.ok(await rootPage.locator('[data-work-row]:not([hidden])').count()>0,
   'Root must find academic case messages by subject');
  await rootPage.locator('input[data-work-search]').fill('');
  await screen(rootPage,'09-nyoro-searchable-academic-company-inbox');
  await rootPage.getByRole('button',{name:'Finance',exact:true}).click();
  await rootPage.getByRole('heading',{name:'Accepted quotation billing'}).waitFor();
  await rootPage.getByRole('heading',{name:'Specialist time & review'}).waitFor();
  await rootPage.getByRole('heading',{name:'Billing concerns'}).waitFor();
  assert.equal(await rootPage.locator('form[data-form=compensation-propose]').count(),1);
  await overflow(rootPage);await screen(rootPage,'31-root-real-finance-workspace');
 });
 await pass('Root reviews a verified privacy request and the account holder downloads the approved limited record copy',async()=>{
  await rootPage.locator('.sidebar').getByRole('button',{name:'Public contacts'}).click();
  await rootPage.locator('.record').filter({hasText:browserPrivacyRef}).getByRole('button',{name:'Open request'}).click();
  const review=rootPage.locator('form[data-form=privacy-review]');
  await review.locator('select[name=decision]').selectOption('copy_ready');
  await review.locator('textarea[name=summary]').fill('Synthetic reviewed profile and current submitted academic briefs copy. Other records remain subject to separate Governance review.');
  await review.getByRole('button',{name:'Record reviewed outcome'}).click();
  await rootPage.getByText('Privacy review recorded. No data has been erased.').waitFor();
  await studentPage.locator('.sidebar').getByRole('button',{name:'Profile',exact:true}).click();
  const copy=studentPage.locator('form[data-form=privacy-copy]').filter({has:studentPage.locator('input[name=reference][value="'+browserPrivacyRef+'"]')});
  await copy.locator('input[name=password]').fill('RecoveredAcademic2027!');
  const pending=studentPage.waitForEvent('download');
  await copy.getByRole('button',{name:'Download my approved profile and briefs copy'}).click();
  const downloaded=await pending;
  assert.equal(downloaded.suggestedFilename(),'IPS-personal-copy-1.json');
  const stream=await downloaded.createReadStream(),parts=[];for await(const part of stream)parts.push(part);
  const data=JSON.parse(Buffer.concat(parts).toString('utf8'));
  assert.equal(data.profile.accountId,student.id);assert.equal(data.reference,browserPrivacyRef);
  assert.ok(!JSON.stringify(data).includes('passwordHash'));
  await overflow(studentPage);await screen(studentPage,'46-reviewed-limited-personal-record-copy');
 });
 await pass('Verified uncertain service enquiry can be reviewed and classified through real Client Relations controls',async()=>{
  const existing=await mongo.db.collection('academic_public_contacts').findOne({
   subject:'Question about written academic guidance',contactVerified:true,category:'general'},
   {sort:{createdAt:-1}});
  assert.ok(existing?.classification?.version===1,'Missing qualified general written enquiry');
  await rootPage.getByRole('button',{name:'← Back to written contacts',exact:true}).click();
  await rootPage.locator('.record').filter({hasText:existing.id}).getByRole('button',{name:'Open request'}).click();
  await rootPage.getByRole('heading',{name:'Academic service classification'}).waitFor();
  const classify=rootPage.locator('form[data-form=contact-classify]');
  await classify.locator('select[name=decision]').selectOption('clarification_needed');
  await classify.locator('select[name=serviceId]').selectOption('');
  await classify.locator('textarea[name=reason]').fill('Clarify the requested editing scope and permitted university guidance before issuing a formal academic quotation.');
  await classify.getByRole('button',{name:'Record service classification'}).click();
  await rootPage.getByText('Service classification recorded. No quotation or commission was created.').waitFor();
  const updated=await mongo.db.collection('academic_public_contacts').findOne({id:existing.id});
  assert.equal(updated.classification.version,2);
  assert.equal(updated.classification.decision,'clarification_needed');
  assert.equal(updated.classificationHistory.length,2);
  await overflow(rootPage);await screen(rootPage,'47-accountable-service-classification');
 });
 await pass('Root navigates searchable departmental queues without an endless list',async()=>{
  await rootPage.locator('.sidebar').getByRole('button',{name:'Department queues'}).click();
  await rootPage.locator('#workbody').getByRole('heading',{name:'Department queues'}).waitFor();
  const n=await rootPage.locator('[data-work-row]').count();
  assert.ok(n>0,'The company must have accountable academic work waiting in the real queue');
  assert.ok(await rootPage.locator('[data-work-row]:not([hidden])').count()<=14);
  await rootPage.locator('input[data-work-search]').fill('no matching case expected 27');
  assert.equal(await rootPage.locator('[data-work-row]:not([hidden])').count(),0);
  await rootPage.locator('input[data-work-search]').fill('');
  if(n>14){
   await rootPage.getByRole('button',{name:'Next page'}).click();
   assert.ok((await rootPage.locator('[data-work-page]').innerText()).includes('Page 2'));
   await rootPage.getByRole('button',{name:'Previous page'}).click();
   assert.ok((await rootPage.locator('[data-work-page]').innerText()).includes('Page 1'));
  }
  await overflow(rootPage);
  await screen(rootPage,'32-root-searchable-paginated-responsibility-queues');
 });
 await pass('Root has separate searchable Student and Specialist directories and one academic job workroom',async()=>{
  await rootPage.locator('.sidebar').getByRole('button',{name:'Students',exact:true}).click();
  await rootPage.getByText('PrivateScholar',{exact:false}).first().waitFor();
  const studentRow=rootPage.locator('tr[data-directory-row]',{hasText:'PrivateScholar'}).first();
  assert.equal(await studentRow.getByRole('button',{name:'Suspend',exact:true}).count(),0,
   'Dangerous status changes must not appear directly on a crowded people-directory row');
  assert.equal(await studentRow.getByRole('button',{name:'Send reset link'}).count(),0,
   'Routine row must not duplicate private access controls');
  await studentRow.getByRole('button',{name:'Manage',exact:true}).click();
  const security=rootPage.locator('details.account-security-tools');
  await security.waitFor();
  assert.equal(await rootPage.locator('table.directory-table').count(),0,
   'Focused person management must not append a second page below the full people table');
  assert.equal(await security.getAttribute('open'),null,
   'Account security operations must be collapsed until intentionally opened');
  await security.locator('summary').click();
  await security.getByRole('button',{name:'Email password reset link'}).waitFor();
  await security.getByRole('button',{name:'Suspend account'}).waitFor();
  await rootPage.getByRole('button',{name:'← Back to directory'}).click();
  assert.equal(await rootPage.getByText('Evaluation Academic Nursing Editor').count(),0);
  await rootPage.locator('input[data-directory-search]').fill('nobody matches');
  assert.equal(await rootPage.locator('tr[data-directory-row]:not([hidden])').count(),0);
  await rootPage.locator('input[data-directory-search]').fill('PrivateScholar');
  assert.ok(await rootPage.locator('tr[data-directory-row]:not([hidden])').count()>0);
  await rootPage.locator('.sidebar').getByRole('button',{name:'Specialists',exact:true}).click();
  await rootPage.getByText('Evaluation Academic Nursing Editor').first().waitFor();
  assert.equal(await rootPage.getByText('PrivateScholar',{exact:false}).count(),0);
  await rootPage.locator('.sidebar').getByRole('button',{name:'Academic jobs',exact:true}).click();
  await rootPage.locator('.record').first().getByRole('button',{name:'Open job'}).click();
  await rootPage.getByRole('heading',{name:'Work, messages & delivery'}).waitFor();
  await rootPage.getByRole('heading',{name:'Files & delivery'}).waitFor();
  await rootPage.getByRole('heading',{name:'Job messages'}).waitFor();
  await screen(rootPage,'17-root-single-job-workroom');
  await rootPage.locator('.workmain').getByRole('button',{name:'← Back',exact:true}).click();
  await rootPage.locator('.record').first().waitFor();
 });
 await pass('Root takes over an unassigned job in one click, then sees the next action without supplier paperwork',async()=>{
  const id='IPS-A-CHROME-QUICK-TAKEOVER';
  const subject='Quick Root takeover usability check';
  const now=new Date();
  await mongo.db.collection('academic_commissions').insertOne({
   id,quoteId:'IPS-Q-CHROME-QUICK-TAKEOVER',studentId:student.id,
   specialistId:'',serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',
   academicLevel:'Undergraduate',subject,requirements:'Synthetic editorial review only.',
   status:'ready_for_assignment',paymentStatus:'synthetic_test_only',
   priceMinor:12500,currency:'PLN',evaluationPayment:true,synthetic:true,
   createdAt:now,updatedAt:now,revisionCount:0,
   milestones:[{name:'Specialist assignment',status:'pending',at:null}]
  });
  await rootPage.locator('.sidebar').getByRole('button',{name:'Academic jobs',exact:true}).click();
  const job=rootPage.locator('.record').filter({hasText:subject});
  await job.getByRole('button',{name:'Take over job'}).click();
  await rootPage.getByText('Nyoro now manages this job. Upload the deliverable for quality review.').waitFor();
  assert.equal((await mongo.db.collection('academic_commissions').findOne({id})).status,'root_in_progress');
  assert.equal(await rootPage.locator('form[data-form=root-takeover]').count(),0,
   'Takeover must never ask Nyoro to fill out a mandatory prose form');
  assert.equal(await rootPage.getByRole('button',{name:'Take over job'}).count(),0,
   'Root must not see an action to take over a job already under Root management');
  assert.equal(await rootPage.locator('form[data-form=case-upload] select[name=purpose]').inputValue(),
   'deliverable','The next upload should default to a QA-bound deliverable');
  const outsourcing=rootPage.locator('details.optional-root-tools').filter({has:rootPage.locator('summary',{hasText:'Optional: use an external academic provider'})});
  assert.equal(await outsourcing.count(),1);
  assert.equal(await outsourcing.getAttribute('open'),null,
   'Optional external sourcing must be collapsed for direct IPS delivery');
  await overflow(rootPage);
  await screen(rootPage,'40-root-one-click-job-takeover');
 });
 await pass('Root can pause a live academic job and resume exactly the prior stage without changing payment state',async()=>{
  const id='IPS-A-CHROME-QUICK-TAKEOVER',collection=mongo.db.collection('academic_commissions');
  const before=await collection.findOne({id});
  await rootPage.getByText('Pause work for documented review',{exact:true}).click();
  let form=rootPage.locator('form[data-form=commission-hold]');
  await form.locator('textarea[name=reason]').fill('Synthetic temporary review of the academic scope before continuing the agreed work.');
  await form.getByRole('button',{name:'Pause academic work'}).click();
  await rootPage.getByText('Academic work paused. Existing agreed terms and records remain intact.').waitFor();
  const held=await collection.findOne({id});assert.equal(held.status,'on_hold');assert.equal(held.paymentStatus,before.paymentStatus);
  assert.equal(await rootPage.locator('form[data-form=case-upload] option[value=deliverable]').count(),0,'Paused work must not offer deliverable submission; supporting references remain available');
  await screen(rootPage,'47-governed-academic-hold');
  await rootPage.getByText('Review and resume paused work',{exact:true}).click();
  form=rootPage.locator('form[data-form=commission-hold]');
  await form.locator('textarea[name=reason]').fill('Synthetic scope review completed; resume the unchanged prior authorized stage.');
  await form.getByRole('button',{name:'Resume original stage'}).click();
  await rootPage.getByText('Academic work resumed at its prior authorized stage.').waitFor();
  const resumed=await collection.findOne({id});assert.equal(resumed.status,before.status);assert.equal(resumed.paymentStatus,before.paymentStatus);
 });
 await pass('Nyoro uploads a 6 MB Root-authored document directly to QA without the old 5 MB cap',async()=>{
  const id='IPS-A-CHROME-QUICK-TAKEOVER';
  const form=rootPage.locator('form[data-form=case-upload]');
  await form.locator('select[name=purpose]').selectOption('deliverable');
  await form.locator('input[name=upload]').setInputFiles({
   name:'six-megabyte-root-review.txt',mimeType:'text/plain',
   buffer:Buffer.alloc(6*1024*1024,82)
  });
  await form.getByRole('button',{name:'Upload document'}).click();
  await rootPage.getByText('Nyoro’s private academic document is submitted for governed quality review.').waitFor();
  const p=await mongo.db.collection('academic_commissions').findOne({id});
  assert.equal(p.status,'qa_pending');
  assert.equal(p.qaMode,'root_supervised_exception');
  const file=await mongo.db.collection('academic_private_files').findOne({id:p.pendingFileId});
  assert.ok(file?.blobId,'Root direct upload must use GridFS instead of the 5 MB legacy JSON route');
  assert.equal(file.byteLength,6*1024*1024);
  await rootPage.locator('form[data-form=quality]').waitFor({state:'visible',timeout:15000});
  assert.equal(await rootPage.locator('form[data-form=quality]').count(),1,
   'IPS quality review must be the immediate next step after Root submission');
  await overflow(rootPage);
  await screen(rootPage,'44-root-large-document-direct-qa');
 });
 await pass('QA controls preserve artifact findings, block premature release and require explicit correction review',async()=>{
  const id='IPS-A-CHROME-QUICK-TAKEOVER',projects=mongo.db.collection('academic_commissions'),before=await projects.findOne({id});
  const qa=rootPage.locator('form[data-form=quality]');
  assert.equal(await qa.locator('input[name=qaFinding]').count(),6);
  await qa.locator('input[name=qaFinding][value=document_formatting]').check();
  await qa.locator('input[name=qaFinding][value=referencing_style]').check();
  await qa.locator('textarea[name=note]').fill('Fictional formatting and referencing review requires a correctly formatted editorial feedback document.');
  await qa.locator('select[name=decision]').selectOption('approve');
  let posted=rootPage.waitForResponse(r=>r.url()===origin+'/api/academic/commissions/'+id+'/quality'&&r.request().method()==='POST');
  await qa.getByRole('button',{name:'Record QA decision'}).click();assert.equal((await posted).status(),409);
  await rootPage.locator('form[data-form=quality] .notice.error').waitFor();
  assert.equal(await qa.locator('input[name=qaFinding][value=document_formatting]').isChecked(),true);
  assert.equal((await projects.findOne({id})).pendingFileId,before.pendingFileId);
  await qa.locator('select[name=decision]').selectOption('return_for_correction');
  await qa.getByRole('button',{name:'Record QA decision'}).click();
  await rootPage.getByText('Academic QA decision recorded and responsible parties notified.').waitFor();
  const flagged=await projects.findOne({id});assert.equal(flagged.status,'correction_requested');
  assert.equal(flagged.qaOpenFindings.lastReviewFileId,before.pendingFileId);
  assert.ok(flagged.qaOpenFindings.kinds.includes('document_formatting'));
  await rootPage.getByRole('heading',{name:'Document-specific quality review history'}).waitFor();
  await overflow(rootPage);await screen(rootPage,'57-qa-document-specific-corrections');
  const upload=rootPage.locator('form[data-form=case-upload]');
  await upload.locator('select[name=purpose]').selectOption('deliverable');
  await upload.locator('input[name=upload]').setInputFiles({name:'qa-browser-corrected-feedback.txt',mimeType:'text/plain',buffer:Buffer.from('Fictional corrected editorial feedback. Referencing format and document presentation were reviewed.')});
  await upload.getByRole('button',{name:'Upload document'}).click();
  await rootPage.getByRole('button',{name:'Record QA decision'}).waitFor();
  const resubmitted=await projects.findOne({id});assert.notEqual(resubmitted.pendingFileId,before.pendingFileId);assert.equal(resubmitted.status,'qa_pending');
  await qa.locator('select[name=decision]').selectOption('approve');
  await qa.locator('textarea[name=note]').fill('Fictional corrected artifact reviewed against the prior formatting and referencing findings; both resolved.');
  posted=rootPage.waitForResponse(r=>r.url()===origin+'/api/academic/commissions/'+id+'/quality'&&r.request().method()==='POST');
  await qa.getByRole('button',{name:'Record QA decision'}).click();assert.equal((await posted).status(),409);
  await qa.locator('input[name=findingsResolved]').check();
  await qa.getByRole('button',{name:'Record QA decision'}).click();
  await rootPage.getByText('Academic QA decision recorded and responsible parties notified.').waitFor();
  const approved=await projects.findOne({id});assert.equal(approved.status,'client_delivery');assert.equal(approved.releasedFileId,resubmitted.pendingFileId);
  assert.equal(approved.qaOpenFindings,undefined);assert.equal(approved.qaMode,'root_supervised_exception');
  assert.equal(approved.qaReviewHistory.length,2);
  assert.deepEqual(approved.qaReviewHistory[1].resolvedFindings,approved.qaReviewHistory[0].findings);
  assert.equal(approved.qaReviewHistory[1].priorReviewFileId,before.pendingFileId);
  await overflow(rootPage);await screen(rootPage,'58-qa-corrected-artifact-resolution');
  console.log('SCENARIO WITNESS QA04 QA09: browser records concrete findings, blocks both premature and unconfirmed approval, preserves earlier exact artifact and reviews corrected version; Root-supervised exception remains labelled');
 });
 await pass('Root withdraws a mistaken active delivery in the workspace and the Student sees the correction state',async()=>{
  const id='IPS-A-CHROME-QUICK-TAKEOVER',projects=mongo.db.collection('academic_commissions');
  const original=await projects.findOne({id});
  await rootPage.locator('summary').filter({hasText:'Withdraw a mistaken delivery'}).click();
  const recall=rootPage.locator('form[data-form=recall-delivery]');
  assert.equal(await recall.locator('input[name=fileId]').inputValue(),original.releasedFileId);
  await recall.locator('textarea[name=reason]').fill('Fictional quality incident: withdraw the incorrect document and obtain a new review.');
  await recall.locator('input[name=confirmed]').check();
  const posted=rootPage.waitForResponse(r=>r.url()===origin+'/api/academic/commissions/'+id+'/recall-delivery'&&r.request().method()==='POST');
  await recall.getByRole('button',{name:'Withdraw delivery and return to correction'}).click();
  assert.equal((await posted).status(),200);
  await rootPage.getByText('The withdrawn file is no longer available to the Student. A replacement must pass QA.').waitFor();
  const updated=await projects.findOne({id});
  assert.equal(updated.status,'correction_requested');assert.equal(updated.revisionCount,original.revisionCount);
  assert.ok(!updated.releasedFileId);
  const studentDownload=await studentPage.request.get(origin+'/api/academic/files/'+original.releasedFileId);
  assert.equal(studentDownload.status(),403);
  const studentRecall=await pageOpen(false,undefined,await studentPage.context().storageState());
  await studentRecall.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await studentRecall.locator('.sidebar').getByRole('button',{name:'My academic work',exact:true}).click();
  const lookup=studentRecall.locator('form[data-form=open-academic-reference]');
  await lookup.locator('input[name=reference]').fill(id);
  await lookup.getByRole('button',{name:'Retrieve retained job'}).click();
  await studentRecall.getByRole('heading',{name:'A delivery is being corrected'}).waitFor();
  assert.equal(await studentRecall.locator('a[download][href="/api/academic/files/'+original.releasedFileId+'"]').count(),0);
  await overflow(studentRecall);await screen(studentRecall,'67-student-withdrawn-delivery-status');
  await overflow(rootPage);await screen(rootPage,'66-root-withdraw-mistaken-delivery');
  console.log('SCENARIO WITNESS D05: actual Root recall control, exact artifact, persisted correction state and stale Student download denied');
 });
 await pass('Root takeover of a pending Specialist offer confirms withdrawal and stops later acceptance',async()=>{
  const id='IPS-A-CHROME-PENDING-OFFER';
  // A real, currently eligible offer must exist, not an impossible fixture that
  // the actual background eligibility worker can correctly withdraw.
  const capacity=await specialistPage.evaluate(async()=>{
   const r=await fetch('/api/specialist/availability',{method:'PATCH',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({availabilityStatus:'available',maxConcurrentCases:8,turnaroundDays:7})});
   return {status:r.status,body:await r.json()};
  });
  assert.equal(capacity.status,200,JSON.stringify(capacity.body));
  const now=new Date();
  await mongo.db.collection('academic_commissions').insertOne({
   id,quoteId:'IPS-Q-CHROME-PENDING-OFFER',studentId:student.id,specialistId:'',
   serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',
   academicLevel:'Undergraduate',subject:'Pending Specialist offer quick Root decision',
   requirements:'Synthetic consent-based editorial assistance.',
   status:'ready_for_assignment',paymentStatus:'synthetic_test_only',
   priceMinor:13000,currency:'PLN',evaluationPayment:true,synthetic:true,
   createdAt:now,updatedAt:now,
   milestones:[{name:'Specialist assignment',status:'pending',at:null}]
  });
  await rootPage.locator('.sidebar').getByRole('button',{name:'Academic jobs',exact:true}).click();
  const makePendingOffer=()=>rootPage.evaluate(async({id,specialistId})=>{
   const r=await fetch('/api/academic/commissions/'+id+'/assignment-offer',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({specialistId,feeMinor:6000,terms:'Optional, synthetic specialist assignment offer.'})});
   return {status:r.status,body:await r.json()};
  },{id,specialistId:specialist.id});
  let offered=await makePendingOffer();
  assert.equal(offered.status,201,JSON.stringify(offered.body));
  await rootPage.locator('.sidebar').getByRole('button',{name:'Academic jobs',exact:true}).click();
  await rootPage.locator('.record').filter({hasText:'Pending Specialist offer quick Root decision'})
   .getByRole('button',{name:'Open job'}).click();
  const withdrawal=rootPage.locator('form[data-form=assignment-withdraw]');
  await withdrawal.waitFor({state:'visible'});
  assert.equal(await withdrawal.locator('input[name=offerVersion]').inputValue(),String(offered.body.offerVersion));
  assert.equal(await withdrawal.locator('input[name=offeredSpecialistId]').inputValue(),specialist.id);
  await withdrawal.locator('textarea[name=reason]').fill('Synthetic browser check of the reviewed pending offer withdrawal.');
  await withdrawal.getByRole('button',{name:'Withdraw unaccepted offer'}).click();
  await rootPage.getByText('Unaccepted assignment offer withdrawn. The case is available for allocation.').waitFor();
  assert.equal((await mongo.db.collection('academic_commissions').findOne({id})).status,'ready_for_assignment');
  offered=await makePendingOffer();
  assert.equal(offered.status,201,JSON.stringify(offered.body));
  assert.equal(offered.body.offerVersion,2);
  await rootPage.locator('.sidebar').getByRole('button',{name:'Academic jobs',exact:true}).click();
  const row=rootPage.locator('.record').filter({hasText:'Pending Specialist offer quick Root decision'});
  const take=row.locator('button[data-action=root-takeover-offer]');
  await take.waitFor();
  let requests=0;
  const observe=req=>{if(req.method()==='POST'&&req.url().endsWith('/api/operations/'+id+'/takeover'))requests++};
  rootPage.on('request',observe);
  try{
   await Promise.all([rootPage.waitForEvent('dialog').then(async d=>{assert.match(d.message(),/withdraw the pending Specialist offer/);await d.dismiss()}),take.click()]);
   const declined=await mongo.db.collection('academic_commissions').findOne({id});
   assert.equal(requests,0,'Declining the withdrawal prompt must issue no takeover request');
   assert.equal(declined.status,'awaiting_specialist_acceptance',JSON.stringify({status:declined.status,history:declined.assignmentHistory}));
   assert.equal(declined.assignmentOffer?.version,offered.body.offerVersion);
   await Promise.all([rootPage.waitForEvent('dialog').then(d=>d.accept()),take.click()]);
  }finally{rootPage.off('request',observe)}
  await rootPage.getByText('Nyoro now manages this job. Upload the deliverable for quality review.').waitFor();
  const changed=await mongo.db.collection('academic_commissions').findOne({id});
  assert.equal(changed.status,'root_in_progress');
  assert.equal(changed.assignmentOffer,undefined,'The pending offer must be revoked');
  await overflow(rootPage);
  await screen(rootPage,'41-root-simplified-pending-offer-withdrawal');
 });
 await pass('Specialist reports deadline risk and Nyoro returns accepted work to allocation without erasing the fee',async()=>{
  const id='IPS-A-CHROME-SPECIALIST-COVERAGE',subject='Accepted Specialist continuity browser witness',at=new Date();
  const cases=mongo.db.collection('academic_commissions');
  await cases.insertOne({id,quoteId:'IPS-Q-CHROME-SPECIALIST-COVERAGE',studentId:student.id,specialistId:'',
   serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',academicLevel:'Undergraduate',
   subject,requirements:'Synthetic consent-based editorial support.',deliverables:'Feedback on student-owned text.',
   status:'ready_for_assignment',paymentStatus:'synthetic_test_only',priceMinor:35000,currency:'PLN',
   deadline:new Date(Date.now()+19*86400000).toISOString().slice(0,10),evaluationPayment:true,synthetic:true,
   revisionCount:0,createdAt:at,updatedAt:at,milestones:[{name:'Specialist assignment',status:'pending',at:null}]});
  const offer=await rootPage.evaluate(async({id,specialistId})=>{
   const r=await fetch('/api/academic/commissions/'+id+'/assignment-offer',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({specialistId,feeMinor:12000,terms:'Voluntary synthetic editorial assistance, seven day turnaround.'})});
   return {status:r.status,body:await r.json()};
  },{id,specialistId:specialist.id});
  assert.equal(offer.status,201,JSON.stringify(offer.body));
  await specialistPage.locator('.sidebar').getByRole('button',{name:'Assignments & files',exact:true}).click();
  const consent=specialistPage.locator('form[data-form=assignment-decision]').filter({has:specialistPage.locator('input[name=commissionId][value="'+id+'"]')});
  await consent.locator('select[name=decision]').selectOption('accept');
  await consent.getByRole('button',{name:'Send my decision'}).click();
  await specialistPage.getByText('You accepted the assignment and fee. IPS has reserved your available capacity.').waitFor();
  await specialistPage.locator('.record').filter({hasText:subject}).getByRole('button',{name:'Open job'}).click();
  const request=specialistPage.locator('form[data-form=specialist-coverage]');
  await request.locator('textarea[name=reason]').fill('Synthetic deadline risk: please review the written continuation plan before a replacement is needed.');
  await request.getByRole('button',{name:'Report concern to IPS'}).click();
  await specialistPage.getByText('Your coverage concern is recorded for IPS review. Your accepted obligation remains intact.').waitFor();
  await screen(specialistPage,'45-specialist-deadline-risk');
  const before=await cases.findOne({id});
  assert.equal(before.specialistCoverageRequest.status,'pending');
  await rootPage.locator('.sidebar').getByRole('button',{name:'Academic jobs',exact:true}).click();
  await rootPage.locator('.record').filter({hasText:subject}).getByRole('button',{name:'Open job'}).click();
  const review=rootPage.locator('form[data-form=coverage-review]');
  await review.locator('textarea[name=note]').fill('IPS reviewed the coverage concern; the agreed deadline and fee will be preserved.');
  await review.getByRole('button',{name:'Record continuation plan'}).click();
  await rootPage.getByText('The written continuation plan was recorded without changing the contractual date.').waitFor();
  const progress=rootPage.locator('form[data-form=coverage-escalate]');
  await progress.locator('textarea[name=reason]').fill('Fictional later written follow-up has no Specialist progress response; investigate continuity.');
  await progress.getByRole('button',{name:'Escalate to IPS review'}).click();
  await rootPage.getByText('IPS recorded the progress escalation; accepted obligations remain unchanged.').waitFor();
  const risk=await cases.findOne({id});
  assert.equal(risk.specialistCoverageRequest.source,'ips_delivery');
  assert.equal(risk.specialistCoverageRequest.status,'pending');
  assert.deepEqual(risk.acceptedAssignment,before.acceptedAssignment);
  assert.equal(risk.deadline,before.deadline);
  await screen(rootPage,'60-delivery-progress-escalation');
  console.log('SCENARIO WITNESS W15: browser records documented non-response concern on exact live accepted assignment before accountable replacement');
  await rootPage.getByText('Replace assigned Specialist',{exact:true}).click();
  const replacement=rootPage.locator('form[data-form=specialist-reallocate]');
  await replacement.locator('textarea[name=reason]').fill('Synthetic continuity decision: return work to allocation without deleting accepted contractual obligations.');
  await replacement.locator('input[name=confirmedAssignmentChange]').check();
  await replacement.getByRole('button',{name:'Return to allocation for replacement'}).click();
  await rootPage.getByText('The case is ready for a new voluntary Specialist offer. Previous accepted obligations are preserved.').waitFor();
  const after=await cases.findOne({id});
  assert.equal(after.status,'ready_for_assignment');assert.equal(after.specialistId,'');
  assert.equal(after.deadline,before.deadline);assert.equal(after.priceMinor,before.priceMinor);
  const old=await mongo.db.collection('academic_specialist_compensation').findOne({commissionId:id});
  assert.equal(old.proposedFeeMinor,12000);assert.equal(after.assignmentReplacementHistory[0].compensationRecordId,old.id);
  const denied=await specialistPage.evaluate(async id=>(await fetch('/api/academic/commissions/'+id,{credentials:'same-origin'})).status,id);
  assert.equal(denied,403);
  await overflow(rootPage);await screen(rootPage,'46-root-confirmed-specialist-replacement');
 });
 await pass('Nyoro sends a live-workflow private message and document to a Student in one account directory',async()=>{
  await rootPage.locator('.sidebar').getByRole('button',{name:'Students',exact:true}).click();
  const p=rootPage.locator('tr[data-directory-row]',{hasText:'PrivateScholar'}).first();
  await p.getByRole('button',{name:'Message'}).click();
  await rootPage.locator('form[data-form=direct-message] textarea[name=body]').fill(
   'IPS has received your academic research instructions and will coordinate the next step in writing.');
  await rootPage.locator('form[data-form=direct-message]').getByRole('button',{name:'Send message'}).click();
  await rootPage.getByText('Private message sent to this IPS account.').waitFor();
  await rootPage.locator('form[data-form=direct-file] input[name=upload]').setInputFiles({
   name:'ips-academic-feedback.txt',mimeType:'text/plain',
   buffer:Buffer.from('IPS academic research guidance: review the scope and ask for clarification if needed.')});
  await rootPage.locator('form[data-form=direct-file]').getByRole('button',{name:'Send private document'}).click();
  await rootPage.getByText('Document sent securely to this account’s IPS inbox.').waitFor();
  await screen(rootPage,'20-root-private-message-and-attachment');
 });
 await pass('Student receives Root direct document and replies through actual IPS inbox thread',async()=>{
  await studentPage.locator('.sidebar').getByRole('button',{name:'Inbox & messages'}).click();
  const m=studentPage.locator('.inbox-row',{hasText:'Secure academic document'}).first();
  await m.getByRole('button',{name:'Open'}).click();
  await studentPage.getByRole('heading',{name:'Private IPS conversation'}).waitFor();
  assert.equal(await studentPage.locator('.inbox-row').count(),0,'Opened message should hide the full inbox list');
  await studentPage.locator('a[href*="/api/operations/direct-file/"]').first().waitFor();
  await studentPage.locator('form[data-form=direct-reply] textarea[name=body]').fill(
   'I received the private academic guidance document. Thank you for the update.');
  await studentPage.locator('form[data-form=direct-reply]').getByRole('button',{name:'Send reply'}).click();
  await studentPage.getByText('Private reply recorded.').waitFor();
  await overflow(studentPage);
  await screen(studentPage,'21-student-direct-file-and-reply');
 });
 await pass('Root can inspect actual delivery queue and notification exceptions from administration',async()=>{
  await rootPage.locator('.sidebar').getByRole('button',{name:'Alerts & delivery'}).click();
  const panel=rootPage.locator('.panel').filter({has:rootPage.getByRole('heading',{name:'Written delivery operations',exact:true})});
  await panel.getByRole('heading',{name:'Written delivery operations',exact:true}).waitFor();
  await panel.getByText('Delivered',{exact:true}).first().waitFor();
  await panel.getByText('Cancelled',{exact:true}).first().waitFor();
  const cancelled=await mongo.db.collection('academic_notification_deliveries').findOne(
   {status:'cancelled'},{sort:{createdAt:-1}});
  assert.ok(cancelled?.id,'Lifecycle must preserve a genuinely cancelled delivery');
  const row=panel.locator('.record').filter({hasText:cancelled.id});
  await row.waitFor();
  assert.equal(await row.getByRole('button',{name:'Retry delivery'}).count(),0);
  assert.ok(!(await panel.innerText()).includes(cancelled.to||'unavailable-address-marker'));
  await overflow(rootPage);
  await screen(rootPage,'22-nyoro-private-delivery-monitor');
 });
 await pass('Communications manager can retry a current authorized notice; Communications staff can inspect but cannot retry',async()=>{
  const [commManager,commStaff]=await Promise.all([
   a.findOne({role:'manager',department:'communications',name:'Evaluation Communications Manager',status:'active'}),
   a.findOne({role:'staff',department:'communications',name:'Evaluation Communications Associate',status:'active'})
  ]);
  assert.ok(commManager?.email&&commStaff?.email,'The MongoDB lifecycle must create real Communications identities');
  rolesByEmail.set(commManager.email,'Communications Manager');rolesByEmail.set(commStaff.email,'Communications Staff');
  const id='OUT-BROWSER-COMM-RETRY-'+Date.now();
  const deliveries=mongo.db.collection('academic_notification_deliveries');
  // Synthetic failed-delivery fixture; no real recipient or provider is used.
  await deliveries.insertOne({id,accountId:vars.ROOT_EMAIL,to:vars.ROOT_EMAIL,
   channel:'email',kind:'communications',subject:'IPS isolated browser retry',
   text:'Synthetic non-sensitive IPS notice.',status:'failed',attempts:4,
   createdAt:new Date(),nextAttemptAt:new Date(Date.now()+3600000)});
  const managerView=await pageOpen(false),staffView=await pageOpen(false);
  await signIn(managerView,commManager.email,'CommunicationsAcademic2026!');
  await signIn(staffView,commStaff.email,'CommunicationsStaff2026!');
  const open=async p=>{
   await p.locator('.sidebar').getByRole('button',{name:'Updates & delivery',exact:true}).click();
   const panel=p.locator('.panel').filter({has:p.getByRole('heading',{name:'Written delivery operations',exact:true})});
   const row=panel.locator('.record').filter({hasText:id});
   await row.waitFor();
   return {panel,row};
  };
  const mv=await open(managerView),sv=await open(staffView);
  assert.equal(await sv.row.getByRole('button',{name:'Retry delivery'}).count(),0);
  assert.equal(await mv.row.getByRole('button',{name:'Retry delivery'}).count(),1);
  assert.ok(!(await mv.panel.innerText()).includes(vars.ROOT_EMAIL));
  assert.ok(!(await sv.panel.innerText()).includes(vars.ROOT_EMAIL));
  await overflow(staffView);await screen(staffView,'50-communications-staff-delivery-monitor');
  await overflow(managerView);await screen(managerView,'51-communications-manager-authorized-retry');
  await mv.row.getByRole('button',{name:'Retry delivery'}).click();
  await managerView.getByText('Failed notification queued for an automatic retry.').waitFor();
  let stored;for(let i=0;i<40;i++){stored=await deliveries.findOne({id});if(stored?.status==='synthetic_dispatched')break;await sleep(300)}
  assert.equal(stored?.status,'synthetic_dispatched');
  assert.equal(await mongo.db.collection('academic_evaluation_mail').countDocuments({idempotencyKey:id}),1);
 });
 const rootRecovery=await pageOpen(false);
 await pass('Nyoro Root login offers one-use email recovery and secure reset view',async()=>{
  await rootRecovery.goto(origin+'/root',{waitUntil:'domcontentloaded'});
  await rootRecovery.getByRole('button',{name:'Recover Root password by email'}).click();
  await rootRecovery.getByRole('heading',{name:'Reset your password'}).waitFor();
  await rootRecovery.locator('input[name=email]').fill(vars.ROOT_EMAIL);
  const filter={to:vars.ROOT_EMAIL,subject:'Nyoro IPS Root Admin password recovery'};
  const previous=await mongo.db.collection('academic_evaluation_mail').findOne(filter,{sort:{createdAt:-1}});
  await rootRecovery.getByRole('button',{name:'Email recovery link'}).click();
  await rootRecovery.getByText('If this account is verified, a one-use recovery link is being emailed now.').waitFor();
  const receipt=await waitForFreshMail(filter,previous?._id);
  if(previous)assert.notEqual(receipt.text,previous.text,'Root recovery must issue a fresh single-use challenge');
  assert.ok(receipt?.text,'Root recovery did not produce a synthetic email receipt');
  const match=receipt.text.match(/#recover=([A-Za-z0-9_-]{43})/);
  assert.ok(match,'Root reset link missing from email');
  await rootRecovery.goto(origin+'/root#recover='+match[1]+
   '&email='+encodeURIComponent(vars.ROOT_EMAIL),{waitUntil:'domcontentloaded'});
  await rootRecovery.getByRole('heading',{name:'Set a new password'}).waitFor();
  await rootRecovery.locator('input[name=confirmPassword]').waitFor();
  await overflow(rootRecovery);
  await screen(rootRecovery,'24-nyoro-root-email-recovery');
 });
 const rootDirect=await pageOpen(false);
 await pass('Direct /root URL authenticates Nyoro and stays within Root Administrator identity',async()=>{
  await rootDirect.goto(origin+'/root',{waitUntil:'domcontentloaded'});
  await rootDirect.getByRole('heading',{name:'Nyoro · Root Administration'}).waitFor();
  await rootDirect.locator('input[name=email]').fill(vars.ROOT_EMAIL);
  await rootDirect.locator('input[name=password]').fill(vars.ROOT_PASSWORD);
  await rootDirect.getByRole('button',{name:'Sign in as Nyoro Root Admin'}).click();
  // The login heading is visible before authentication; wait for the actual
  // authenticated workspace before probing the session.
  await rootDirect.locator('.workspace').waitFor({timeout:15000});
  await rootDirect.locator('.metric').first().waitFor({timeout:15000});
  const s=await rootDirect.evaluate(async()=>{const r=await fetch('/api/session');return (await r.json()).account.role});
  assert.equal(s,'root');
 });
 await pass('Root opens real Student workspace and then Specialist workspace with no login switching',async()=>{
  await rootDirect.locator('.sidebar').getByRole('button',{name:'Student workspace'}).click();
  const row=rootDirect.locator('tr[data-directory-row]',{hasText:'PrivateScholar'}).first();
  await row.getByRole('button',{name:'Open workspace'}).click();
  await rootDirect.getByText('NYORO ROOT ADMINISTRATION / ASSISTED WORKSPACE').waitFor();
  await rootDirect.locator('.sidebar').getByRole('button',{name:'My quotations'}).click();
  await rootDirect.getByText('Pediatric Nursing Research').first().waitFor();
  await rootDirect.getByRole('button',{name:'Return to Nyoro Root'}).click();
  await rootDirect.locator('.sidebar').getByRole('button',{name:'Specialist workspace'}).click();
  const spec=rootDirect.locator('tr[data-directory-row]',{hasText:'Evaluation Academic Nursing Editor'}).first();
  await spec.getByRole('button',{name:'Open workspace'}).click();
  await rootDirect.locator('.sidebar').getByRole('button',{name:'Assignments & files'}).click();
  await rootDirect.getByText('Academic Editing & Proofreading').first().waitFor();
  const session=await rootDirect.evaluate(async()=>{const r=await fetch('/api/session');return (await r.json()).account.role});
  assert.equal(session,'root','Root session must remain Root while assisted workspaces are open');
  await screen(rootDirect,'14-root-assisted-specialist-workspace');
  await rootDirect.getByRole('button',{name:'Return to Nyoro Root'}).click();
  await rootDirect.locator('#workbody .metrics').first().waitFor();
  await rootDirect.getByRole('heading',{name:'Work requiring action now'}).waitFor();
  await screen(rootDirect,'15-nyoro-command-centre');
 });
 const managerPage=await pageOpen(false);
 await pass('Department manager sees only academic Client Relations responsibility',async()=>{
  await signIn(managerPage,manager.email,'ManagerAcademic2026!');
  await managerPage.getByRole('button',{name:'Enquiries',exact:true}).click();
  await managerPage.getByText('Pediatric Nursing Research').first().waitFor();
  assert.equal(await managerPage.getByRole('button',{name:'Audit',exact:true}).count(),0);
  await managerPage.getByRole('button',{name:'My team'}).click();
  await managerPage.getByText('Academic Client Relations Associate').first().waitFor();
  await screen(managerPage,'10-academic-department-manager');
 });
 const staffPage=await pageOpen(false);
 await pass('Staff has written student support, no Root or finance controls',async()=>{
  // The preceding real lifecycle rotates this fictional staff password via
  // self-service recovery. Browser proof must use the recovered credential.
  await signIn(staffPage,staff.email,'RecoveredStaff2027!');
  await staffPage.getByRole('button',{name:'Support',exact:true}).click();
  await staffPage.getByText('Nursing editing document').first().waitFor();
  assert.equal(await staffPage.getByRole('button',{name:'Finance',exact:true}).count(),0);
  assert.equal(await staffPage.getByRole('button',{name:'Audit',exact:true}).count(),0);
  await screen(staffPage,'11-client-relations-staff');
 });
 await pass('Client Relations answers a new support case immediately; Student can reopen the same conversation',async()=>{
  const subject='Browser support reopened without another ticket';
  const created=await studentPage.evaluate(async subj=>{
   const r=await fetch('/api/support',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({subject:subj,message:
     'My independently authored literature review needs an explanation of its citation feedback.'})});
   return {status:r.status,body:await r.json()};
  },subject);
  assert.equal(created.status,201,JSON.stringify(created.body));
  const id=created.body.ticket.id;
  await staffPage.locator('.sidebar').getByRole('button',{name:'Support',exact:true}).click();
  const row=staffPage.locator('.record').filter({hasText:subject});
  await row.getByRole('button',{name:'Open conversation'}).click();
  await staffPage.locator('form[data-form=support-reply]').waitFor();
  assert.equal(await staffPage.locator('form[data-form=support-reply]').count(),1,
   'A legitimate Client Relations first response should not require a separate Claim operation');
  const reply=staffPage.locator('form[data-form=support-reply]');
  await reply.locator('textarea[name=message]').fill(
   'We have received your citation feedback question; IPS will clarify the permitted editorial changes.');
  await reply.getByRole('button',{name:'Send secure reply'}).click();
  await staffPage.getByText('IPS assigned this support case to you automatically.').waitFor();
  const assigned=await mongo.db.collection('academic_support_cases').findOne({id});
  assert.equal(assigned.assignedTo,staff.id);
  assert.equal(assigned.replies.length,2);
  await studentPage.locator('.sidebar').getByRole('button',{name:'Support',exact:true}).click();
  await studentPage.locator('.record').filter({hasText:subject})
   .getByRole('button',{name:'Open conversation'}).click();
  await studentPage.getByRole('button',{name:'Resolve support case'}).click();
  await studentPage.locator('form[data-form=support-reopen]').waitFor();
  assert.equal(await studentPage.locator('form[data-form=support-reply]').count(),0);
  await studentPage.locator('form[data-form=support-reopen] textarea[name=reason]')
   .fill('The referencing explanation is still incomplete; please confirm the required corrections.');
  await studentPage.locator('form[data-form=support-reopen]')
   .getByRole('button',{name:'Reopen support case'}).click();
  await studentPage.getByText('Support case reopened with its previous conversation').waitFor();
  const reopened=await mongo.db.collection('academic_support_cases').findOne({id});
  assert.equal(reopened.status,'open');
  assert.equal(reopened.reopenCount,1);
  assert.equal(reopened.replies.length,3);
  assert.equal(reopened.assignedTo,staff.id);
  await overflow(studentPage);
  await screen(studentPage,'43-reopen-original-support-conversation');
 });
 await pass('Independent complaint escalation preserves the case and excludes the original employee',async()=>{
  const subject='Browser support reopened without another ticket';
  await studentPage.locator('.sidebar').getByRole('button',{name:'Support',exact:true}).click();
  await studentPage.locator('.record').filter({hasText:subject}).getByRole('button',{name:'Open conversation'}).click();
  const escalate=studentPage.locator('form[data-form=support-escalate]');
  await escalate.locator('select[name=category]').selectOption('employee_conduct');
  await escalate.locator('textarea[name=reason]').fill('Please independently examine the previous fictional staff response while retaining the written record.');
  await escalate.getByRole('button',{name:'Request independent review'}).click();
  await studentPage.getByText('Original support case transferred to confidential independent review.').waitFor();
  const stored=await mongo.db.collection('academic_support_cases').findOne({subject});
  assert.ok(stored.independentReview.excludedActorIds.includes(staff.id));assert.equal(stored.assignedTo,'');
  await studentPage.getByText('Independent review allocation pending',{exact:false}).waitFor();
  await screen(studentPage,'49-confidential-complaint-escalated');
  await staffPage.locator('.sidebar').getByRole('button',{name:'Support',exact:true}).click();
  await staffPage.getByText('Support conversations',{exact:true}).waitFor();
  assert.equal(await staffPage.locator('.record').filter({hasText:subject}).count(),0);
  const reviewer=await mongo.db.collection('academic_accounts').findOne({role:'manager',department:'governance',name:'Evaluation Independent Governance Reviewer'});
  assert.ok(reviewer?.id);
  await rootPage.locator('.sidebar').getByRole('button',{name:'Support',exact:true}).click();
  await rootPage.locator('.record').filter({hasText:subject}).getByRole('button',{name:'Open conversation'}).click();
  const assign=rootPage.locator('form[data-form=support-assign]');
  await assign.locator('select[name=assigneeId]').selectOption(reviewer.id);
  await assign.locator('textarea[name=reason]').fill('Independent Governance reviewer was not involved in the original fictional support interaction.');
  await assign.locator('input[name=implicatedActorId]').fill(staff.id);
  await assign.locator('input[name=conflictChecked]').check();
  await assign.getByRole('button',{name:'Assign independent reviewer'}).click();
  await rootPage.getByText('Support ownership recorded; the responsible employee has been notified.').waitFor();
  await screen(rootPage,'50-conflict-checked-independent-allocation');
  const reviewerPage=await pageOpen(false);await signIn(reviewerPage,reviewer.email,'GovernanceAcademic2026!');
  await reviewerPage.locator('.sidebar').getByRole('button',{name:'Support',exact:true}).click();
  await reviewerPage.locator('.record').filter({hasText:subject}).getByRole('button',{name:'Open conversation'}).click();
  const outcome=reviewerPage.locator('form[data-form=support-review-resolve]');
  await outcome.locator('textarea[name=outcome]').fill('Independent review of the fictional exchange completed. Provide the remaining explanation and retain the evidence without presuming misconduct.');
  await outcome.getByRole('button',{name:'Conclude independent review'}).click();
  await reviewerPage.getByText('Independent investigation outcome recorded and shared with the complainant.').waitFor();
  const closed=await mongo.db.collection('academic_support_cases').findOne({id:stored.id});
  assert.equal(closed.closedBy,reviewer.id);assert.equal(closed.status,'closed');assert.equal(closed.reviewOutcomes.length,1);
  await screen(reviewerPage,'51-independent-review-outcome');
  await overflow(reviewerPage);
  console.log('SCENARIO WITNESS U06 U17: same confidential complaint, prior employee excluded, root allocated independent governance reviewer, written conclusion');
 });
 await pass('Verified serious public complaint receives conflict-checked independent allocation, reviewed outcome and one real evaluation email',async()=>{
  assert.ok(seriousComplaintId);
  const reviewer=await mongo.db.collection('academic_accounts').findOne({role:'manager',department:'governance',name:'Evaluation Independent Governance Reviewer'});
  assert.ok(reviewer?.id);
  const rp=await pageOpen(false);await signIn(rp,reviewer.email,'GovernanceAcademic2026!');
  const endpoint='/api/administration/public-contacts/'+seriousComplaintId;
  const post=async(page,suffix,data)=>page.evaluate(async({endpoint,suffix,data})=>(await fetch(endpoint+suffix,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,{endpoint,suffix,data});
  assert.equal((await staffPage.request.get(origin+endpoint)).status(),403);
  assert.equal((await managerPage.request.get(origin+endpoint)).status(),403);
  assert.equal((await rp.request.get(origin+endpoint)).status(),403);
  assert.equal(await post(rp,'/claim',{}),403);
  assert.equal(await post(rootPage,'/reply',{requestId:'blocked-root-before-allocation',message:'An unassigned reviewer must not send a reply.'}),403);
  assert.equal(await post(rootPage,'/allocate-complaint',{assigneeId:reviewer.id,reason:'The candidate is named as implicated and cannot investigate.',conflictChecked:true,implicatedActorId:reviewer.id}),403);
  await rootPage.locator('.sidebar').getByRole('button',{name:'Public contacts'}).click();
  await rootPage.locator('.record').filter({hasText:seriousComplaintSubject}).getByRole('button',{name:'Open request'}).click();
  const assign=rootPage.locator('form[data-form=contact-allocate-complaint]');
  await assign.locator('select[name=assigneeId]').selectOption(reviewer.id);
  await assign.locator('input[name=implicatedActorId]').fill(staff.id);
  await assign.locator('textarea[name=reason]').fill('The selected Governance reviewer had no prior involvement in the fictional public complaint.');
  await assign.locator('input[name=conflictChecked]').check();
  await assign.getByRole('button',{name:'Allocate independent complaint reviewer'}).click();
  await rootPage.getByText('Independent complaint reviewer allocated. No allegation has been determined.').waitFor();
  assert.equal((await staffPage.request.get(origin+endpoint)).status(),403);
  assert.equal(await post(rootPage,'/serious-review',{reviewVersion:0,summary:'Root is not the allocated reviewer and must not record a finding.'}),403);
  await rp.locator('.sidebar').getByRole('button',{name:'Public contacts'}).click();
  await rp.locator('.record').filter({hasText:seriousComplaintSubject}).getByRole('button',{name:'Open request'}).click();
  const review=rp.locator('form[data-form=contact-serious-review]');
  await review.locator('textarea[name=summary]').fill('Reviewed the fictional public report and original correspondence. Preserve the written facts, provide an explanation, and do not presume misconduct.');
  await review.getByRole('button',{name:'Record complaint outcome'}).click();
  await rp.getByText('Complaint outcome recorded; written delivery remains a separate action.').waitFor();
  assert.equal(await post(rp,'/serious-review',{reviewVersion:0,summary:'A stale second outcome must not replace the first independently reviewed outcome.'}),409);
  const store=mongo.db.collection('academic_public_contacts');
  const reviewed=await store.findOne({id:seriousComplaintId});
  assert.equal(reviewed.seriousReview.outcome.by,reviewer.id);assert.equal(reviewed.seriousReview.outcome.version,1);assert.equal(reviewed.message,seriousComplaintText);
  assert.equal(reviewed.status,'open');assert.equal(reviewed.replies.length,0);
  const reply=rp.locator('form[data-form=contact-reply]');
  await reply.locator('textarea[name=message]').fill('IPS independently reviewed your written concern and retained the original report. We will explain the documented follow-up in writing.');
  await reply.getByRole('button',{name:'Queue reply to verified sender'}).click();
  await rp.getByText('Your written response is recorded for delivery to the verified sender.',{exact:false}).waitFor();
  let final;for(let i=0;i<35;i++){final=await store.findOne({id:seriousComplaintId});if(final.status==='replied')break;await sleep(300)}
  assert.equal(final.status,'replied');assert.equal(final.replies.length,1);assert.equal(final.seriousReview.outcomeHistory.length,1);
  const messages=await mongo.db.collection('academic_evaluation_mail').find({to:seriousComplaintMail,subject:'IPS Academic Services — written response '+seriousComplaintId}).toArray();
  assert.equal(messages.length,1);assert.ok(messages[0].text.includes('independently reviewed your written concern'));
  await overflow(rp);await screen(rp,'56-independent-serious-public-complaint-outcome');await rp.close();
  console.log('SCENARIO WITNESS U18: actual verified guest complaint, confidential allocation, original report and versioned independent outcome, one real isolated email; unauthorized and stale operations denied');
 });
 await pass('Client Relations staff claims academic enquiry and opens private ownership workroom',async()=>{
  const created=await studentPage.evaluate(async()=>{
   const res=await fetch('/api/academic/quotes',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({serviceId:'academic-editing',academicLevel:'Undergraduate',
     subject:'Intake Ownership Browser Verification',
     requirements:'I need editorial feedback on my independently authored literature review and referencing.',
     institutionGuidance:'Use appropriate faculty reference guidance.',deadline:new Date(Date.now()+29*86400000).toISOString().slice(0,10),
     integrityAcknowledged:true,contactChannel:'workspace'})});
   return {status:res.status,body:await res.json()};
  });
  assert.equal(created.status,201,JSON.stringify(created.body).slice(0,500));
  await staffPage.locator('.sidebar').getByRole('button',{name:'Enquiries',exact:true}).click();
  const row=staffPage.locator('.record').filter({hasText:'Intake Ownership Browser Verification'});
  await row.waitFor({timeout:12000});
  await row.getByRole('button',{name:'Open enquiry'}).click();
  await staffPage.getByRole('button',{name:'Take this enquiry'}).click();
  await staffPage.getByText('You are now accountable for this academic enquiry.').waitFor();
  assert.equal(await staffPage.locator('form[data-form=quote-assign]').count(),0,
   'Routine staff ownership must not display a management handoff form');
  await staffPage.getByText(staff.id,{exact:false}).first().waitFor();
  await overflow(staffPage);
  await screen(staffPage,'22-client-relations-accountable-ownership');
 });
 await pass('Nyoro reviews an unowned enquiry directly without a separate claim or handoff form',async()=>{
  const id='IPS-Q-CHROME-DIRECT-REVIEW';
  const at=new Date();
  await mongo.db.collection('academic_quotations').insertOne({
   id,studentId:student.id,contactEmail:student.email,username:student.username,
   serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',
   academicLevel:'Undergraduate',subject:'Direct enquiry review without claim',
   requirements:'Student-authored draft needs citation-consistency and structure feedback.',
   status:'received',scopeDecision:'pending',contactVerified:true,
   integrityAcknowledged:true,createdAt:at,updatedAt:at,synthetic:true
  });
  await rootPage.locator('.sidebar').getByRole('button',{name:'Enquiries',exact:true}).click();
  const row=rootPage.locator('.record').filter({hasText:'Direct enquiry review without claim'});
  await row.getByRole('button',{name:'Review enquiry'}).click();
  assert.equal(await rootPage.getByRole('button',{name:'Claim this enquiry'}).count(),0);
  const delegate=rootPage.locator('details.optional-admin-tools');
  await delegate.waitFor();
  assert.ok((await delegate.innerText()).includes('responsible'),
   'Secondary case management must remain available when eligible employees exist');
  assert.equal(await delegate.getAttribute('open'),null,'Routine handoff must stay collapsed');
  assert.equal(await rootPage.locator('form[data-form=scope]').count(),1);
  await rootPage.getByRole('heading',{name:'Academic feasibility review'}).waitFor();
  assert.match(await rootPage.locator('[data-feasibility-summary]').innerText(),/Eligible with open capacity:/);
  await rootPage.locator('form[data-form=scope] textarea[name=note]')
   .fill('Permitted editorial guidance on a verified student-owned manuscript.');
  await rootPage.locator('form[data-form=scope]').getByRole('button',{name:'Record review'}).click();
  await rootPage.getByText('Academic scope decision has been recorded.').waitFor();
  const owned=await mongo.db.collection('academic_quotations').findOne({id});
  assert.equal(owned.assignedTo,vars.ROOT_EMAIL,
   'Root review must automatically claim an unowned enquiry');
  assert.equal(owned.status,'scoped');
  await rootPage.getByRole('heading',{name:'Send written quotation'}).waitFor();
  await overflow(rootPage);
  await screen(rootPage,'42-nyoro-direct-enquiry-review');
 });
 await pass('Student clarification and Root revised quotation forms work in authenticated browser',async()=>{
  const q=await studentPage.evaluate(async()=>{
   const r=await fetch('/api/academic/quotes',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({serviceId:'academic-editing',academicLevel:'Undergraduate',
     subject:'Browser Academic Clarification Workflow',
     requirements:'I require legitimate editorial comments on student-authored academic research text.',
     institutionGuidance:'Faculty style instructions will be supplied after clarification.',
     deadline:new Date(Date.now()+29*86400000).toISOString().slice(0,10),contactChannel:'workspace',integrityAcknowledged:true})});
   return {status:r.status,body:await r.json()};
  });
  assert.equal(q.status,201,JSON.stringify(q.body));
  const id=q.body.quote.id;
  const scope=await rootPage.evaluate(async id=>{
   const r=await fetch('/api/academic/quotes/'+encodeURIComponent(id)+'/scope',
    {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({decision:'clarify',
      note:'Please confirm the existing manuscript, institutional instructions and permissible feedback scope.'})});
   return {status:r.status,body:await r.json()};
  },id);
  assert.equal(scope.status,200,JSON.stringify(scope.body));
  await studentPage.locator('.sidebar').getByRole('button',{name:'My quotations'}).click();
  await studentPage.locator('.record').filter({hasText:'Browser Academic Clarification Workflow'})
   .getByRole('button',{name:'Open enquiry'}).click();
  await studentPage.getByRole('heading',{name:'Clarification requested by IPS'}).waitFor();
  await studentPage.locator('form[data-form=quote-resubmit] textarea[name=clarification]')
   .fill('My source manuscript and the faculty rules are ready; I request permitted writing clarity feedback.');
  await studentPage.locator('form[data-form=quote-resubmit]')
   .getByRole('button',{name:'Resubmit for academic scope review'}).click();
  await studentPage.getByText('Your clarification was received').waitFor();
  await overflow(studentPage);
  await screen(studentPage,'23-student-clarification-submitted');
  const ready=await rootPage.evaluate(async id=>{
   const base='/api/academic/quotes/'+encodeURIComponent(id);
   const opts=body=>({method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const scope=await fetch(base+'/scope',opts({scopeRevision:1,decision:'approved',
    note:'Verified student-authored content for permitted editorial and citation feedback.'}));
   const offer=await fetch(base+'/offer',opts({
    scopeRevision:1,revisionAllowance:2,priceMinor:12500,deliverables:'Editorial notes on existing student-authored text.',
    terms:'No ghostwriting, fabricated references or unpermitted academic assistance.'}));
   return {scope:scope.status,offer:offer.status,body:await offer.json()};
  },id);
  assert.equal(ready.scope,200);
  assert.equal(ready.offer,200,JSON.stringify(ready.body));
  await rootPage.locator('.sidebar').getByRole('button',{name:'Enquiries',exact:true}).click();
  await rootPage.locator('.record').filter({hasText:'Browser Academic Clarification Workflow'})
   .getByRole('button',{name:'Open enquiry'}).click();
  await rootPage.getByRole('heading',{name:'Revise written quotation'}).waitFor();
  const form=rootPage.locator('form[data-form=quote-revise]');
  assert.equal(await form.locator('input[name=offerVersion]').inputValue(),'1');
  assert.equal(await form.locator('select[name=revisionAllowance]').inputValue(),'2');
  const agreedDeadline=new Date(Date.now()+32*86400000).toISOString().slice(0,10);
  await form.locator('input[name=deliveryDeadline]').fill(agreedDeadline);
  await form.locator('input[name=pricePLN]').fill('155');
  await form.locator('textarea[name=deliverables]')
   .fill('Expanded English editing feedback for an existing student research document.');
  await form.locator('textarea[name=terms]')
   .fill('All authorial work remains the Student’s; two consultations and no invented findings.');
  await form.locator('textarea[name=reason]')
   .fill('Additional permitted academic clarity questions require more consultation time.');
  await form.getByRole('button',{name:'Issue revised quotation'}).click();
  await rootPage.getByText('New quotation version issued').waitFor();
  await rootPage.getByText('Quotation version:').waitFor();
  const persisted=await mongo.db.collection('academic_quotations').findOne({id});
  assert.equal(persisted.offerVersion,2);assert.equal(persisted.revisionAllowance,2);
  assert.equal(persisted.deliveryDeadline,agreedDeadline);
  assert.equal(persisted.offerHistory[0].revisionAllowance,2);
  assert.equal(persisted.offerHistory[1].deliveryDeadline,agreedDeadline);
  await overflow(rootPage);
  await screen(rootPage,'24-root-versioned-written-quotation');
 });
 const mobile=await pageOpen(true);
 await pass('Mobile academic homepage and Root workspace have no glare or horizontal overflow',async()=>{
  await mobile.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await mobile.getByText('IPS ACADEMIC SERVICES').first().waitFor();
  await mobile.locator('details.mobile-nav summary').click();
  assert.equal(await mobile.locator('details.mobile-nav button[data-nav="login"]').isVisible(),true,
   'Actual mobile menu must expose sign-in without horizontal scrolling');
  assert.equal(await mobile.locator('details.mobile-nav button[data-nav="contact"]').isVisible(),true,
   'Mobile IPS contact must be accessible without horizontal scrolling');
  await mobile.locator('details.mobile-nav summary').click();
  await overflow(mobile);await screen(mobile,'12-mobile-academic-homepage');
  await signIn(mobile,vars.ROOT_EMAIL,vars.ROOT_PASSWORD);
  await mobile.locator('.workspace').waitFor();
  await overflow(mobile);await screen(mobile,'13-mobile-nyoro-root');
 });
 await pass('Responsive academic workspaces also fit tablet and laptop viewports',async()=>{
  await verifyResponsiveRootSession({mobile,origin,rootEmail:vars.ROOT_EMAIL,
   openPage:(width,storageState)=>pageOpen(false,{width,height:850},storageState),
   onPage:page=>{const videoEntry=proofPages.find(p=>p.page===page);if(videoEntry)videoEntry.role='Nyoro Root Admin'},
   checkViewport:async(page,width)=>{
    await overflow(page);
    const y=await page.locator('.metric').first().evaluate(x=>x.getBoundingClientRect().top);
    assert.ok(y<650,'Academic dashboard controls must appear above fold, not hidden in blank space '+width+' '+y);
    if(width===768)await screen(page,'18-tablet-root-workspace');
   }
  });
 });
 // A SINGLE manually started, uninterrupted Edge browser visits actual workspaces
 // and follows ONE quotation through fictional commissioning, Specialist, QA,
 // revision and closure. Existing individual tests do not substitute for this.
 if(tourEnabled)await pass('Manual-start IPS academic company: 21 connected stages, including restricted research and independent authorship review',async()=>{
  const seeding={...vars,
   IPS_REVIEW_STUDENT_PASSWORD:'IsolatedTourStudent2026!',
   IPS_REVIEW_SPECIALIST_PASSWORD:'IsolatedTourSpecialist2026!',
   IPS_REVIEW_MANAGER_PASSWORD:'IsolatedTourManager2026!',
   IPS_REVIEW_STAFF_PASSWORD:'IsolatedTourStaff2026!'};
  const seed=spawn(process.execPath,['scripts/seed-review.mjs'],{
   env:seeding,stdio:['ignore','pipe','pipe']});
  let seedLog='';
  for(const stream of [seed.stdout,seed.stderr])stream.on('data',d=>
   seedLog=(seedLog+String(d)).slice(-1700));
  const exit=await new Promise((resolve,reject)=>{
   seed.once('error',reject);seed.once('close',code=>resolve(code));
  });
  assert.equal(exit,0,'Fictional 17-role test seeding failed: '+seedLog);
  const tour=await pageOpen(false);
  const tourTraffic=[];
  tour.on('response',async response=>{
   const url=new URL(response.url());if(url.origin!==origin)return;
   if(!/^\/api\/(?:session|review\/enter|academic\/assignment-offers|academic\/commissions(?:\/[^/]+\/(?:assignment-offer|assignment-decision|quality))?)$/.test(url.pathname))return;
   const body=await response.json().catch(()=>({}));
   tourTraffic.push({path:url.pathname,method:response.request().method(),status:response.status(),
    actor:body.account?{id:body.account.id,role:body.account.role}:undefined,
    offers:Array.isArray(body.offers)?body.offers.map(o=>({id:o.id,version:o.offerVersion})):undefined,
    offered:body.offered,offerVersion:body.offerVersion});
   if(tourTraffic.length>60)tourTraffic.shift();
  });
  await tour.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await tour.locator('#ips-company-tour').waitFor({state:'attached',timeout:15000});
  assert.match(await tour.locator('#ips-tour-state').textContent(),/IDLE/);
  const rowsBefore=await mongo.db.collection('academic_commissions').countDocuments({
   subject:{$regex:/^\[IPS-TOUR\] /}});
  assert.equal(rowsBefore,0,'A tour cannot start before the owner clicks Start');
  await tour.locator('.topnav button[data-action="tour-toggle"]').click();
  let release;const held=new Promise(resolve=>{release=resolve});
  await tour.route('**/api/review/enter',async route=>{
   try{const response=await route.fetch();await held;await route.fulfill({response})}catch(err){await route.abort().catch(()=>{});throw err}
  },{times:1});
  const entered=tour.waitForRequest(req=>req.url().endsWith('/api/review/enter')&&req.method()==='POST');
  try{
   await tour.locator('#ips-company-tour [data-tour-control="start"]').click();await entered;
   await tour.waitForFunction(()=>document.getElementById('app')?.dataset.ipsBusy==='true');
   await tour.locator('[data-tour-control="pause"]').click();assert.match(await tour.locator('#ips-tour-state').innerText(),/^PAUSED/);
   await tour.locator('[data-tour-control="resume"]').click();assert.match(await tour.locator('#ips-tour-state').innerText(),/^RUNNING/);
   await tour.locator('[data-tour-control="pause"]').click();await tour.locator('[data-tour-control="stop"]').click();
   assert.match(await tour.locator('#ips-tour-state').innerText(),/^STOPPING/);assert.equal(await tour.locator('[data-tour-control="restart"]').isEnabled(),false);
  }finally{release()}
  await tour.waitForFunction(()=>document.querySelector('#ips-tour-state')?.textContent==='STOPPED');
  assert.equal(await tour.locator('#ips-tour-history .pass').count(),0);
  assert.equal(await tour.locator('#ips-tour-history .blocked').count(),1);
  assert.equal(await mongo.db.collection('academic_quotations').countDocuments({subject:{$regex:/^\[IPS-TOUR\] /}}),0,'Stopped tour must not create an enquiry');
  // Hold a real QA claim response during the connected case. The in-flight
  // ownership write must expose the same busy/restart fence as role entry.
  let releaseClaim;const claimHeld=new Promise(resolve=>{releaseClaim=resolve});
  const claimPath=/\/api\/operations\/[^/]+\/claim$/;
  let claims=0;
  const observeClaim=req=>{if(req.method()==='POST'&&claimPath.test(new URL(req.url()).pathname))claims++};
  tour.on('request',observeClaim);
  await tour.route('**/api/operations/*/claim',async route=>{
   try{const response=await route.fetch();await claimHeld;await route.fulfill({response})}
   catch(err){await route.abort().catch(()=>{});throw err}
  },{times:1});
  const claimEntered=tour.waitForRequest(req=>req.method()==='POST'&&claimPath.test(new URL(req.url()).pathname),{timeout:150000});
  try{
   await tour.locator('[data-tour-control="restart"]').click();
   await claimEntered;
   await tour.waitForFunction(()=>document.getElementById('app')?.dataset.ipsBusy==='true');
   await tour.locator('[data-tour-control="pause"]').click();
   assert.match(await tour.locator('#ips-tour-state').innerText(),/^PAUSED/);
   assert.equal(await tour.locator('[data-tour-control="restart"]').isEnabled(),false);
   releaseClaim();
   await tour.locator('[data-tour-control="resume"]').click();
  }finally{releaseClaim()}
  await tour.waitForFunction(()=>{
   const value=document.querySelector('#ips-tour-state')?.textContent||'';
   return value.startsWith('COMPLETE')||value.startsWith('FAILED')||value.startsWith('STOPPED');
  },undefined,{timeout:230000});
  const result=await tour.locator('#ips-tour-state').innerText();
  await screen(tour,result.startsWith('COMPLETE')?
   '46-manual-start-one-connected-academic-company-journey':
   '46-failed-connected-academic-company-journey');
  const label=await tour.locator('#ips-tour-chapter').innerText();
  if(result!=='COMPLETE'){
   const cases=await mongo.db.collection('academic_commissions').find({subject:{$regex:/^\[IPS-TOUR\] /}},{projection:{_id:0,id:1,status:1,assignmentVersion:1,specialistId:1,'assignmentOffer.specialistId':1,'assignmentOffer.version':1,assignmentHistory:1,qaOwnerId:1,releasedFileId:1}}).toArray();
   const demo=await mongo.db.collection('academic_accounts').findOne({id:'SPC-DEMO-2026'},{projection:{_id:0,id:1,status:1,verified:1,approved:1,expertise:1,availabilityStatus:1,maxConcurrentCases:1,activeAssignments:1}});
   const browserState=await tour.evaluate(()=>({activeTab:document.querySelector('.sidebar button.active')?.dataset.tab,
    loadedAccount:document.querySelector('#workbody')?.dataset.loadedAccount,loadedTab:document.querySelector('#workbody')?.dataset.loadedTab,
    loadFailed:document.querySelector('#workbody')?.dataset.loadFailed,offerForms:[...document.querySelectorAll('form[data-form="assignment-decision"]')].map(f=>({id:f.querySelector('[name="commissionId"]')?.value,version:f.querySelector('[name="offerVersion"]')?.value})),
    error:(document.querySelector('#workbody .notice.error')?.textContent||'').slice(0,180)}));
   console.error('IPS_CONNECTED_TOUR_DIAGNOSTICS',JSON.stringify({cases,demo,browserState,tourTraffic}));
  }
  assert.equal(result,'COMPLETE','Actual in-product company tour failed: '+result+' / '+label);
  assert.equal(await tour.locator('#ips-tour-history .pass').count(),21);
  assert.equal(await tour.locator('#ips-tour-history .fail').count(),0);
  tour.off('request',observeClaim);
  assert.equal(claims,1,'Pause/resume of an in-flight QA claim must not duplicate ownership writes');
  const completed=await mongo.db.collection('academic_commissions')
   .find({subject:{$regex:/^\[IPS-TOUR\] /}}).sort({createdAt:-1}).limit(2).toArray();
  assert.equal(completed.length,1,'One and only one connected tour case expected');
  const project=completed[0];
  assert.equal(project.status,'completed');
  assert.equal(project.paymentStatus,'synthetic_test_only');
  assert.equal(project.fictionalTourOnly,true);
  assert.equal(project.revisionCount,1);
  assert.equal(project.studentId,'STU-DEMO-2026');
  assert.equal(project.specialistId,'SPC-DEMO-2026');
  assert.equal(project.qaOwnerId,'EMP-MANAGER-QUALITY_ASSURANCE-2026');
  assert.equal(project.qaReviewer,'EMP-MANAGER-QUALITY_ASSURANCE-2026');
  const quote=await mongo.db.collection('academic_quotations').findOne({id:project.quoteId});
  assert.equal(quote?.status,'accepted');
  assert.equal(quote?.subject,project.subject);
  const files=await mongo.db.collection('academic_private_files')
   .find({commissionId:project.id}).toArray();
  assert.equal(files.length,2,'A genuine initial file and corrected file must be persisted');
  assert.ok(files.every(f=>f.blobId&&f.sha256&&f.byteLength>30));
  const extract=await mongo.db.collection('academic_research_references').findOne({commissionId:project.id});
  assert.equal(extract?.declaration?.classification,'deidentified');
  assert.equal(extract.grant,null,'The tour must finish with Specialist research access revoked');
  assert.deepEqual(extract.grantHistory.map(e=>e.decision),['share','revoke']);
  const attribution=await mongo.db.collection('academic_support_cases').findOne({
   category:'authorship_dispute','supportContext.reference':project.id});
  assert.equal(attribution?.status,'closed');
  assert.equal(attribution.reviewOutcomes.at(-1)?.authorshipDisposition,'insufficient_evidence');
  assert.equal(attribution.supportContext.fileId,project.releasedFileId);

  const tourAudit=await mongo.db.collection('academic_audit_events')
   .findOne({action:'academic_review_tour_fictional_commission',ref:project.id});
  assert.ok(tourAudit,'The review-only, explicitly fictional commissioning must be audited');
  console.log('IPS_ACADEMIC_SINGLE_CASE_VISUAL_TOUR_GREEN',JSON.stringify({
   quoteId:quote.id,commissionId:project.id,stages:21,privateDocuments:files.length,
   finalStatus:project.status,paymentStatus:project.paymentStatus,realPayments:false
  }));
 });
 console.log('IPS_ACADEMIC_'+browserLabel+'_QUALIFICATION_GREEN '+count+' desktop/mobile role journeys and visual evidence');
}catch(err){console.error('IPS_ACADEMIC_'+browserLabel+'_FAIL',String(err),log.slice(-1600));process.exitCode=1}
finally{
 const videos=[],recordingFailures=[];
 let isolatedBusinessState=null;
 if(proofEnabled&&browser){
  for(const item of proofPages){
   try{
    await item.page.context().close();
    const video=item.page.video();
    if(!video)throw Error('Missing Playwright video');
    const file=await video.path(),meta=await stat(file);
    if(meta.size<2048)throw Error('Video file is empty or incomplete');
    const digest=createHash('sha256');
    for await(const part of createReadStream(file))digest.update(part);
    videos.push({name:basename(file),role:item.role,viewport:item.viewport,
     bytes:meta.size,sha256:digest.digest('hex')});
   }catch(error){recordingFailures.push({role:item.role,errorType:error?.name||'Error',
    explanation:String(error?.message||error).slice(0,180)});}
  }
  if(videos.length<6||recordingFailures.length){
   process.exitCode=1;
   console.error('IPS_EDGE_VIDEO_PROOF_INCOMPLETE',{recorded:videos.length,errors:recordingFailures.length});
  }
 }
 try{
  if(mongo?.db){
   const names=['academic_accounts','academic_quotations','academic_commissions',
    'academic_private_files','academic_support_cases','academic_case_messages',
    'academic_notification_deliveries','academic_audit_events'];
   const counts={};
   for(const name of names)counts[name]=await mongo.db.collection(name).countDocuments({});
   isolatedBusinessState={counts,independentProductionEvidence:false,
    source:'real_isolated_mongodb_after_browser_actions'};
   if(counts.academic_quotations<1||counts.academic_commissions<1||
      counts.academic_audit_events<1)throw Error('Missing persisted academic business outcomes');
  }else if(proofEnabled)throw Error('Isolated MongoDB was not available for result verification');
  const screenshots=[];
  for(const entry of await readdir(evidenceRoot,{withFileTypes:true})){
   if(!entry.isFile()||!entry.name.endsWith('.png'))continue;
   const file=join(evidenceRoot,entry.name),meta=await stat(file);
   const digest=createHash('sha256');
   for await(const part of createReadStream(file))digest.update(part);
   screenshots.push({name:entry.name,bytes:meta.size,sha256:digest.digest('hex')});
  }
  if(proofEnabled&&screenshots.length<25){
   process.exitCode=1;recordingFailures.push({role:'Whole company',
    errorType:'MissingVisualEvidence',explanation:'Fewer than 25 genuine browser screenshots'});
  }
  const manifest={product:'IPS Academic Services',environment:'ISOLATED_TEST_MONGODB',
   sourceCommit:process.env.GITHUB_SHA||null,platform:process.platform,browser:browserLabel,
   fictionalTestAccounts:true,realProviderReceiptsVerified:false,paymentsVerified:false,
   generatedAt:new Date().toISOString(),result:process.exitCode?'FAILED_OR_INCOMPLETE':'PASSED_TEST_SCOPE_ONLY',
   executedChecks:proofChecks,passed:proofChecks.filter(x=>x.status==='PASS').length,
   failed:proofChecks.filter(x=>x.status==='FAIL').length,
   videos,recordingFailures,screenshots,isolatedBusinessState,
   individualCompanyScenarioRegisterAccepted:false};
  await writeFile(join(evidenceRoot,'SOURCE_BOUND_PROOF_MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log('IPS_SOURCE_BOUND_VISUAL_EVIDENCE',{checks:manifest.passed,videos:videos.length,
   screenshots:screenshots.length,result:manifest.result});
 }catch(error){process.exitCode=1;console.error('IPS_VISUAL_EVIDENCE_EXPORT_FAIL',error);}
 try{await browser?.close()}catch{}
 try{await mongo?.close()}catch{}
 proc.kill('SIGTERM');
}
