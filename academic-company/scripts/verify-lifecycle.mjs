// True academic-service lifecycle acceptance against independent MongoDB 7, not production records.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import mongoose from 'mongoose';
import {SPECIALIST_AGREEMENT} from '../src/specialist-agreement.mjs';
import {Throttle,createSecurity,hashPassword} from '../src/security.mjs';
import {caseStaffScope,caseFilter} from '../src/case-access.mjs';
import {qualityTransition,clientDecisionTransition,studentDocumentVisible} from '../src/case-lifecycle.mjs';
import {startFakeClamd} from './scan-test-server.mjs';
import {setTimeout as sleep} from 'node:timers/promises';

const mockScanner=await startFakeClamd();
const browserCase=process.env.IPS_CASE_BROWSER_PROOF?await import('./case-proof-browser.mjs'):null;
const url='http://127.0.0.1:18122';
const dbName='ips_academic_sandbox';
const vars={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',IPS_ACADEMIC_TEST_SETTLEMENT:'true',
 MONGODB_URI:'mongodb://127.0.0.1:27017/'+dbName,PORT:'18122',PUBLIC_APP_URL:url,
 ROOT_EMAIL:'nyoro.ips-academic-test@example.org',ROOT_PASSWORD:'AcademicRootTest2026!',
 SESSION_SECRET:'Academic-test-only-HMAC-secret-of-sufficient-length-2026-abcdefghijklmnopqrstuvwxyz',
 RESEND_API_KEY:'',FROM_EMAIL:'',
 RESEND_WEBHOOK_SECRET:'whsec_'+Buffer.from('AcademicResendSignatureTestKey-2026').toString('base64'),
 IPS_TELEGRAM_BOT_USERNAME:'IPSAcademicReviewBot',
 TELEGRAM_BOT_TOKEN:'synthetic-no-live-provider-token',
 IPS_TELEGRAM_WEBHOOK_SECRET:'Academic_2026_Synthetic_Webhook_Secret_Only',
 IPS_CLAMAV_HOST:'127.0.0.1',
 IPS_CLAMAV_PORT:String(mockScanner.port)};
const server=spawn(process.execPath,['src/app.mjs'],{env:vars,stdio:['ignore','pipe','pipe']});
let stderr='';for(const stream of [server.stdout,server.stderr])stream.on('data',d=>{stderr=(stderr+String(d)).slice(-2700)});
let client;let db;let checks=0;
const random=()=>crypto.randomBytes(5).toString('hex');
const emailFor=p=>p+'-'+random()+'@example.org';
const assertCheck=async(title,fn)=>{await fn();checks++;console.log('PASS ACADEMIC '+title)};
async function request(endpoint,{method='GET',body,cookie,origin=url,rootTarget}={}){
 const res=await fetch(url+'/api'+endpoint,{method,headers:{...(body?{'Content-Type':'application/json','Origin':origin}:{}),...(cookie?{Cookie:cookie}:{}),...(rootTarget?{'X-IPS-Root-Workspace-Target':rootTarget}:{})},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(14000)});
 const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data={raw}};
 return {status:res.status,data,cookie:(res.headers.get('set-cookie')||'').split(';')[0],headers:res.headers};
}
async function call(endpoint,opts={},expected=200){
 const r=await request(endpoint,opts);
 assert.equal(r.status,expected,endpoint+': '+JSON.stringify(r.data).slice(0,350));
 return r;
}
async function inbox(emailAddr,fragment){
 let doc=[];
 for(let i=0;i<30;i++){
  doc=await db.collection('academic_evaluation_mail').find({to:emailAddr,subject:{$regex:fragment}}).sort({createdAt:-1}).limit(1).toArray();
  if(doc.length)break;await sleep(300);
 }
 assert.equal(doc.length,1,'Expected one real sandbox outbox record for '+fragment);return doc[0];
}
const token=(doc,name)=>{const m=doc.text.match(new RegExp('#'+name+'=([A-Za-z0-9_-]{43})'));assert.ok(m,name+' email token missing');return m[1]};
const withAuth=(cookie,body)=>({method:'POST',cookie,body:body||{}});
async function signIn(mail,password){const r=await call('/auth/login',{method:'POST',body:{email:mail,password}});assert.ok(r.cookie.startsWith('ips_academic_session='));return r.cookie}
const brief=(serviceId='academic-editing')=>({
 serviceId,academicLevel:'Undergraduate',subject:'Pediatric Nursing Research',
 requirements:'I need academic editing feedback on my independently written literature review, with tracked clarity and citation comments.',
 institutionGuidance:'Follow university author-contribution and academic integrity policy.',
 deadline:new Date(Date.now()+14*86400000).toISOString().slice(0,10),integrityAcknowledged:true,contactChannel:'workspace'
});
let rootCookie,studentCookie,specialistCookie,managerCookie,staffCookie,otherCookie;
let studentMail,specialistMail,pendingSpecialistMail,managerMail,staffMail,guestReference,commissionId,quoteId,academicFileId;
async function testEmployee(department,role='manager'){
 const at=new Date(), id='EMP-CASE-'+random();
 await db.collection('academic_accounts').insertOne({id,role,name:'Fictional Case '+department,
  email:emailFor('case-'+department),department,status:'active',verified:true,sessionVersion:1,
  createdAt:at,updatedAt:at,synthetic:true});
 const cookie='ips_academic_session='+createSecurity(vars,{sandbox:true}).issue({role,id,version:1});
 assert.equal((await call('/session',{cookie})).data.account.id,id);
 return {id,cookie};
}
try{
 for(let i=0;i<100;i++){try{const r=await request('/health');if(r.status===200&&r.data.ready)break}catch{}if(i===99)throw Error('Academic API failed boot: '+stderr);await sleep(220)}
 client=await mongoose.createConnection(vars.MONGODB_URI).asPromise();db=client.db;
 await assertCheck('Verified academic company identity and 16 genuine academic services',async()=>{
  const r=await call('/catalogue');assert.equal(r.data.company,'IPS Academic Services');assert.equal(r.data.services.length,16);
  assert.ok(r.data.services.some(x=>x.id==='thesis-dissertation'));assert.ok(r.data.services.every(x=>x.questions.length));
  const h=await call('/health');assert.equal(h.data.environment,'ISOLATED_ACADEMIC_REVIEW');
  assert.equal(h.data.payments,'integration-pending');
  // Public workspace selection must NEVER activate in ordinary isolated CI,
  // production or staging without exact dedicated review credentials.
  await call('/review/roles',{},404);
  await call('/review/enter',{method:'POST',body:{role:'root'}},404);
  await call('/review/workforce-run',{method:'POST',body:{}},404);
  await call('/review/support-clock',{method:'POST',body:{}},404);
  await call('/review/tour-mailbox',{method:'POST',body:{}},404);
  await call('/review/tour-mailbox/link',{method:'POST',body:{}},404);
 });
 await assertCheck('Distributed production abuse limits are atomic, shared, private and fail closed',async()=>{
  const collection=db.collection('academic_abuse_rate_windows');
  const first=new Throttle(),second=new Throttle();
  first.attach(collection,{production:true,secret:vars.SESSION_SECRET});
  second.attach(collection,{production:true,secret:vars.SESSION_SECRET});
  const req={ip:'198.51.100.73'},action='production-test-'+random();
  const decisions=await Promise.all(Array.from({length:18},(_,i)=>
   (i%2?first:second).limited(req,action,6)));
  assert.equal(decisions.filter(x=>x===false).length,6,
   'Concurrent workers must never admit more than the configured shared limit');
  assert.equal(decisions.filter(x=>x===true).length,12);
  assert.equal(await first.limited(req,action,6),true);
  assert.equal(await first.limited(req,action+'-other',6),false);
  const record=await collection.findOne({action});
  assert.ok(record?record._id.length===64:false,'Throttle key must be hashed');
  assert.equal(record.attempts,19);
  assert.ok(record.expiresAt instanceof Date);
  const leaked=JSON.stringify(record);
  assert.ok(!leaked.includes(req.ip),'MongoDB abuse counters must not expose a raw IP');
  const unavailable=new Throttle();
  unavailable.attach({findOneAndUpdate:async()=>{throw Error('simulated_db_unavailable')}},
   {production:true,secret:vars.SESSION_SECRET});
  await assert.rejects(()=>unavailable.limited(req,'fails-closed',4),/simulated_db_unavailable/);
  assert.throws(()=>new Throttle().attach(null,{production:true,secret:'short'}),
   /shared MongoDB abuse limiter/);
  const parser=createSecurity(vars,{sandbox:true});
  const signed=parser.issue({id:'STU-FICTIONAL-PARSER',role:'student',version:1});
  const [body,sig]=signed.split('.');
  const cookieRequest=value=>({get:name=>name==='cookie'?'ips_academic_session='+value:''});
  assert.equal(parser.read(cookieRequest(signed)).id,'STU-FICTIONAL-PARSER');
  for(const malformed of [body+'.'+'é'.repeat(43),signed+'.extra',body+'.'+sig.slice(1),
   body+'.'+'A'.repeat(43),'.'+sig,'invalid',''])
   assert.equal(parser.read(cookieRequest(malformed)),null,'Malformed signed session must never throw or authorize');
  console.log('SCENARIO WITNESS X12: strict session parser denies malformed, non-ASCII and extended signatures');
 });
 await assertCheck('Nyoro Root is environment-controlled, has no manager and no deletable row',async()=>{
  rootCookie=await signIn(vars.ROOT_EMAIL,vars.ROOT_PASSWORD);
  const s=await call('/session',{cookie:rootCookie});assert.equal(s.data.account.name,'Nyoro');assert.equal(s.data.account.role,'root');
  assert.equal(await db.collection('academic_accounts').countDocuments({role:'root'}),0);
 });
 await assertCheck('Student / Researcher signs up anonymously and MUST verify real email',async()=>{
  studentMail=emailFor('private-student');const user='PrivateScholar'+random();
  await call('/auth/register',{method:'POST',body:{role:'student',email:studentMail,username:user,
   password:'StudentAcademic2026!',confirmPassword:'StudentAcademic2026!',privacyConsent:true}},202);
  await call('/auth/login',{method:'POST',body:{email:studentMail,password:'StudentAcademic2026!'}},403);
  const pendingRow=await db.collection('academic_accounts').findOne({email:studentMail});
  assert.equal(pendingRow.verificationDelivery.status,'synthetic_dispatched');
  const m=await inbox(studentMail,'Confirm your IPS Academic Services email');
  assert.ok(!JSON.stringify(pendingRow).includes(token(m,'verify')),'Raw token must not be stored in account');
  // Model interruption after durable challenge recording but before acknowledgement.
  await db.collection('academic_accounts').updateOne({id:pendingRow.id},{$set:{'verificationDelivery.status':'pending','verificationDelivery.nextAttemptAt':new Date(0)}});
  for(let i=0;i<35;i++){
   const current=await db.collection('academic_accounts').findOne({id:pendingRow.id});
   if(current.verificationDelivery.status==='synthetic_dispatched')break;await sleep(300);
  }
  assert.equal((await db.collection('academic_accounts').findOne({id:pendingRow.id})).verificationDelivery.status,'synthetic_dispatched');
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({idempotencyKey:pendingRow.verificationDelivery.id}),1);
  // C07/C08: fault injection changes the deadline only; recovery and consumption are real API operations.
  const originalToken=token(m,'verify');
  await db.collection('academic_accounts').updateOne({id:pendingRow.id},{$set:{challengeUntil:new Date(0)}});
  await call('/auth/verify',{method:'POST',body:{email:studentMail,token:originalToken}},400);
  assert.equal((await db.collection('academic_accounts').findOne({id:pendingRow.id})).verified,false);
  await call('/auth/resend-verification',{method:'POST',body:{email:studentMail}},202);
  const renewed=await db.collection('academic_accounts').findOne({id:pendingRow.id});
  assert.notEqual(renewed.verificationDelivery.id,pendingRow.verificationDelivery.id);
  let replacement;
  for(let i=0;i<30;i++){
   replacement=await db.collection('academic_evaluation_mail').findOne({idempotencyKey:renewed.verificationDelivery.id});
   if(replacement)break;await sleep(250);
  }
  assert.ok(replacement?.text);
  const newToken=token(replacement,'verify');assert.notEqual(newToken,originalToken);
  const guessed=crypto.randomBytes(32).toString('base64url');
  assert.notEqual(guessed,newToken);
  await call('/auth/verify',{method:'POST',body:{email:studentMail,token:guessed}},400);
  assert.equal((await db.collection('academic_accounts').findOne({id:pendingRow.id})).verified,false);
  console.log('SCENARIO WITNESS X02: well-formed guessed challenge cannot verify an account');
  await call('/auth/verify',{method:'POST',body:{email:studentMail,token:originalToken}},400);
  const verified=await call('/auth/verify',{method:'POST',body:{email:studentMail,token:newToken}});
  const replayed=await call('/auth/verify',{method:'POST',body:{email:studentMail,token:newToken}},400);
  assert.equal(replayed.cookie,'');
  console.log('SCENARIO WITNESS C07 C08: expired verification, replacement and rejected token replay');
  studentCookie=verified.cookie;assert.ok(studentCookie.startsWith('ips_academic_session='));
  await call('/session',{cookie:studentCookie+'.extra'},401);
  const badSignature=studentCookie.slice(0,studentCookie.lastIndexOf('.')+1)+'é'.repeat(43);
  await call('/session',{cookie:badSignature},401);
  await call('/session',{cookie:studentCookie});
  const row=await db.collection('academic_accounts').findOne({email:studentMail});
  assert.equal(row.name,'');assert.equal(row.verified,true);assert.ok(row.username.startsWith('PrivateScholar'));
  await call('/profile/academic-details',{method:'PATCH',cookie:studentCookie,body:{institution:'Optional Evaluation University'}});
  assert.equal((await call('/session',{cookie:studentCookie})).data.account.institution,'Optional Evaluation University');
  await call('/profile/academic-details',{method:'PATCH',cookie:studentCookie,body:{institution:''}});
  const aliasCookie=await signIn(row.username,'StudentAcademic2026!');
  assert.ok(aliasCookie.startsWith('ips_academic_session='));
  await call('/auth/login',{method:'POST',body:{email:row.username,password:'IncorrectAcademic2026!'}},401);
 });
 await assertCheck('Sign-up rejects mismatched password confirmation',async()=>{
  await call('/auth/register',{method:'POST',body:{role:'student',email:emailFor('mismatch'),
   username:'MismatchedStudent'+random(),password:'StudentAcademic2026!',confirmPassword:'DifferentAcademic2026!',
   privacyConsent:true}},400);
  assert.equal(await db.collection('academic_accounts').countDocuments({usernameKey:{$regex:'^mismatchedstudent'}}),0);
 });
 await assertCheck('Specialist application publishes immutable confidentiality terms and rejects unsigned identities',async()=>{
  const terms=(await call('/specialist/agreement')).data;
  assert.equal(terms.version,SPECIALIST_AGREEMENT.version);
  assert.equal(terms.sha256,crypto.createHash('sha256').update(terms.text).digest('hex'));
  const baseline={role:'specialist',email:emailFor('unsigned-specialist'),
   password:'ResearchEditor2026!',confirmPassword:'ResearchEditor2026!',
   fullName:'Academic Research Consultant',qualification:'MA Research Methods',
   expertise:['academic-editing'],privacyConsent:true};
  await call('/auth/register',{method:'POST',body:baseline},400);
  await call('/auth/register',{method:'POST',body:{
   ...baseline,email:emailFor('mismatched-signature'),
   specialistAgreementVersion:terms.version,specialistAgreementAccepted:true,
   specialistSignature:'Someone Else'}},400);
  assert.equal(await db.collection('academic_accounts').countDocuments({
   email:baseline.email}),0);
 });
 await assertCheck('Qualified Specialist verifies email and cannot work until approved',async()=>{
  specialistMail=emailFor('academic-specialist');
  await call('/auth/register',{method:'POST',body:{role:'specialist',email:specialistMail,password:'SpecialistAcademic2026!',confirmPassword:'SpecialistAcademic2026!',
   fullName:'Evaluation Academic Nursing Editor',qualification:'MSc Nursing Research',experience:'Editorial and methodology consultation',declaredTools:'Microsoft Word, Zotero',
   expertise:['academic-editing','thesis-dissertation'],privacyConsent:true,
   specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   specialistAgreementAccepted:true,specialistSignature:'Evaluation Academic Nursing Editor'}},202);
  const m=await inbox(specialistMail,'Confirm your IPS Academic Services email');
  const r=await call('/auth/verify',{method:'POST',body:{email:specialistMail,token:token(m,'verify')}});
  assert.equal(r.data.reviewRequired,true);
  await call('/auth/login',{method:'POST',body:{email:specialistMail,password:'SpecialistAcademic2026!'}},403);
  const person=await db.collection('academic_accounts').findOne({email:specialistMail});
  assert.deepEqual(person.declaredTools,['microsoft word','zotero']);assert.ok(!person.approvedTools?.length);
  assert.equal(person.specialistAgreementVersion,SPECIALIST_AGREEMENT.version);
  assert.equal(person.specialistAgreementSha256,SPECIALIST_AGREEMENT.sha256);
  assert.equal(person.specialistAgreementSignature,'Evaluation Academic Nursing Editor');
  const application=await call('/administration/people/'+person.id+'/application',{cookie:rootCookie});
  assert.equal(application.data.application.qualification,'MSc Nursing Research');
  await call('/administration/people/'+person.id+'/application',{cookie:studentCookie},403);
  const access=await call('/specialist/application/access',{method:'POST',body:{email:specialistMail,password:'SpecialistAcademic2026!'}});
  assert.equal(access.data.workAccess,false);
  await call('/academic/commissions',{cookie:access.cookie},401);
  const credentials=await call('/specialist/application/evidence',withAuth(access.cookie,{version:application.data.application.version,
   filename:'evaluation-credential.txt',mime:'text/plain',data:Buffer.from('Synthetic credential witness for independent academic review.').toString('base64')}),201);
  const file=credentials.data.application.files[0];
  assert.equal(file.scanStatus,'clean');
  await call('/administration/people/'+person.id+'/application/credentials/'+file.id,{cookie:studentCookie},403);
  await call('/administration/people/'+person.id+'/application/credentials/'+file.id,{cookie:rootCookie});
  const requested=await call('/administration/people/'+person.id+'/request-credentials',withAuth(rootCookie,{
   version:credentials.data.application.version,message:'Provide a clear explanation of your professional academic editing experience.'}));
  const currentApplication=(await call('/specialist/application',{cookie:access.cookie})).data.application;
  assert.equal(currentApplication.version,requested.data.application.version);
  assert.ok(currentApplication.requests.length);
  await call('/administration/people/'+person.id+'/decision',withAuth(rootCookie,{decision:'approve_specialist',applicationVersion:1,
   credentialEvidenceReviewed:true,reviewNote:'An old credential review cannot approve an updated professional application.'}),409);
  await call('/administration/people/'+person.id+'/decision',withAuth(rootCookie,
   {decision:'approve_specialist'}),400);
  await call('/administration/people/'+person.id+'/decision',withAuth(rootCookie,{
   decision:'approve_specialist',
   reviewNote:'Verified professional MSc qualification, nursing research skills and institutional experience using independent credential evidence.'}),400);
  await call('/administration/people/'+person.id+'/decision',withAuth(rootCookie,{
   decision:'approve_specialist',applicationVersion:currentApplication.version,credentialEvidenceReviewed:true,
   reviewNote:'Verified professional MSc qualification, nursing research skills and institutional experience using independent credential evidence.'}));
  await call('/specialist/application',{cookie:access.cookie},403);
  const accepted=await db.collection('academic_accounts').findOne({id:person.id});
  assert.equal(accepted.credentialEvidenceReviewed,true);assert.deepEqual(accepted.approvedTools,['microsoft word','zotero']);
  assert.ok(accepted.credentialReviewNote.includes('independent credential'));
  specialistCookie=await signIn(specialistMail,'SpecialistAcademic2026!');
  await call('/specialist/agreement/accept',withAuth(specialistCookie,{
   specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   specialistAgreementAccepted:true,specialistSignature:'Another Person'}),400);
  const receipt=await call('/specialist/agreement/accept',withAuth(specialistCookie,{
   specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   specialistAgreementAccepted:true,specialistSignature:'Evaluation Academic Nursing Editor'}));
  assert.equal(receipt.data.agreementVersion,SPECIALIST_AGREEMENT.version);
  const proposed=await call('/specialist/expertise-change',withAuth(specialistCookie,{expertise:['academic-editing','thesis-dissertation','research-methods'],reason:'Synthetic review witness for an additional research methods qualification.'}),202);
  assert.ok(!proposed.data.currentExpertise.includes('research-methods'));
  const review='/administration/people/'+person.id+'/expertise-review';
  const decision={proposalId:proposed.data.proposal.id,decision:'approve',credentialEvidenceReviewed:true,reviewNote:'Synthetic independent review of research methods professional qualification.'};
  await call(review,withAuth(studentCookie,decision),403);
  await call(review,withAuth(rootCookie,{...decision,proposalId:'stale'}),409);
  await call(review,withAuth(rootCookie,{...decision,credentialEvidenceReviewed:false}),400);
  const applied=await call(review,withAuth(rootCookie,decision));assert.ok(applied.data.currentExpertise.includes('research-methods'));
  await call(review,withAuth(rootCookie,decision),409);
  const original=await call('/specialist/expertise-change',withAuth(specialistCookie,{expertise:['academic-editing','thesis-dissertation'],reason:'Restore original fictional professional eligibility after the review witness.'}),202);
  await call(review,withAuth(rootCookie,{...decision,proposalId:original.data.proposal.id}));
 });
 await assertCheck('Authorized operational pause/resume preserves unpaid stage and rejects stale or unauthorized changes',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const id='IPS-A-HOLD-'+random(),at=new Date();
  await db.collection('academic_commissions').insertOne({id,quoteId:'IPS-Q-HOLD-'+random(),studentId:student.id,
   specialistId:'',status:'awaiting_payment_integration',paymentStatus:'not_collected',
   serviceId:'academic-editing',subject:'Synthetic hold test',revisionCount:0,createdAt:at,updatedAt:at});
  const reason='Investigate an outstanding academic scope concern before permitting work.';
  await call('/operations/'+id+'/hold',withAuth(studentCookie,{decision:'pause',reason,expectedStatus:'awaiting_payment_integration'}),403);
  const held=await call('/operations/'+id+'/hold',withAuth(rootCookie,{decision:'pause',reason,expectedStatus:'awaiting_payment_integration'}));
  assert.equal(held.data.status,'on_hold');assert.ok(held.data.holdId);
  await call('/evaluation/confirm-synthetic-payment/'+id,withAuth(rootCookie,{}),409);
  await call('/operations/'+id+'/hold',withAuth(rootCookie,{decision:'resume',reason,expectedStatus:'on_hold',holdId:'stale'}),409);
  const resumed=await call('/operations/'+id+'/hold',withAuth(rootCookie,{decision:'resume',reason,expectedStatus:'on_hold',holdId:held.data.holdId}));
  assert.equal(resumed.data.status,'awaiting_payment_integration');
  const record=await db.collection('academic_commissions').findOne({id});
  assert.equal(record.paymentStatus,'not_collected');assert.equal(record.holdHistory.length,2);
  assert.equal(record.operationalHold,undefined);
  await call('/operations/'+id+'/hold',withAuth(rootCookie,{decision:'resume',reason,expectedStatus:'on_hold',holdId:held.data.holdId}),409);
  const linked=await call('/academic/quotes',withAuth(studentCookie,{...brief(),priorCommissionId:id}),201);
  assert.equal(linked.data.quote.priorCommissionId,id);
  assert.equal(linked.data.quote.status,'received');
  await db.collection('academic_quotations').deleteOne({id:linked.data.quote.id});
  await db.collection('academic_commissions').deleteOne({id});
 });
 await assertCheck('Root appoints manager, manager invites department staff, staff cannot invite',async()=>{
  managerMail=emailFor('clientrelations-manager');
  const m=await call('/administration/invite',withAuth(rootCookie,{name:'Academic Client Relations Manager',
   email:managerMail,department:'client_relations'}),201);
  assert.equal(m.data.employee.role,'manager');
  const oldInvite=token(await inbox(managerMail,'Your IPS Academic Services department invitation'),'invite');
  // H04: expired invitation must not activate a manager account before reissue.
  await db.collection('academic_accounts').updateOne({id:m.data.employee.id},{$set:{invitationUntil:new Date(0)}});
  await call('/auth/invitation/accept',{method:'POST',body:{email:managerMail,token:oldInvite,password:'ManagerAcademic2026!',confirmPassword:'ManagerAcademic2026!'}},400);
  const expiredInvite=await db.collection('academic_accounts').findOne({id:m.data.employee.id});
  assert.equal(expiredInvite.status,'invited');assert.equal(expiredInvite.verified,false);
  await call('/administration/people/'+m.data.employee.id+'/resend-invitation',withAuth(rootCookie,{}),202);
  const mt=token(await inbox(managerMail,'Your IPS Academic Services department invitation'),'invite');
  assert.notEqual(mt,oldInvite);
  await call('/auth/invitation/accept',{method:'POST',body:{email:managerMail,token:oldInvite,password:'ManagerAcademic2026!',confirmPassword:'ManagerAcademic2026!'}},400);
  managerCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:managerMail,token:mt,password:'ManagerAcademic2026!',confirmPassword:'ManagerAcademic2026!'}})).cookie;
  console.log('SCENARIO WITNESS H04: expired invitation rejected and authorized reissue accepted');
  staffMail=emailFor('clientrelations-staff');
  const s=await call('/administration/invite',withAuth(managerCookie,{name:'Academic Client Relations Associate',email:staffMail}),201);
  assert.equal(s.data.employee.role,'staff');assert.equal(s.data.employee.department,'client_relations');
  const st=token(await inbox(staffMail,'Your IPS Academic Services department invitation'),'invite');
  staffCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:staffMail,token:st,password:'StaffAcademic2026!',confirmPassword:'StaffAcademic2026!'}})).cookie;
  // H05: real staff self-service reset, role preservation and session revocation.
  const beforeStaffRecovery=await db.collection('academic_accounts').findOne({email:staffMail});
  await call('/auth/recovery/request',{method:'POST',body:{email:staffMail}},202);
  const staffRecoveryToken=token(await inbox(staffMail,'Your private IPS password recovery'),'recover');
  const recoveredStaff=await call('/auth/recovery/complete',{method:'POST',body:{email:staffMail,token:staffRecoveryToken,password:'RecoveredStaff2027!',confirmPassword:'RecoveredStaff2027!'}});
  await call('/session',{cookie:staffCookie},401);
  staffCookie=recoveredStaff.cookie;
  const restoredStaff=(await call('/session',{cookie:staffCookie})).data.account;
  assert.equal(restoredStaff.role,'staff');assert.equal(restoredStaff.id,beforeStaffRecovery.id);
  const afterStaffRecovery=await db.collection('academic_accounts').findOne({email:staffMail});
  assert.equal(afterStaffRecovery.managerId,beforeStaffRecovery.managerId);
  assert.equal(afterStaffRecovery.department,beforeStaffRecovery.department);
  assert.equal(afterStaffRecovery.sessionVersion,beforeStaffRecovery.sessionVersion+1);
  console.log('SCENARIO WITNESS H05: staff self-service recovery preserved role and revoked session');
  await call('/administration/invite',withAuth(staffCookie,{name:'Unauthorized Manager',email:emailFor('unauthorized'),department:'governance'}),403);
 });
 await assertCheck('Client Relations staff claims an unowned enquiry and managers perform audited handoff',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/claim',withAuth(studentCookie,{}),403);
  await call('/academic/quotes/'+q.id+'/claim',withAuth(specialistCookie,{}),403);
  const claimed=await call('/academic/quotes/'+q.id+'/claim',withAuth(staffCookie,{}));
  const staff=await db.collection('academic_accounts').findOne({email:staffMail});
  const manager=await db.collection('academic_accounts').findOne({email:managerMail});
  assert.equal(claimed.data.quote.assignedTo,staff.id);
  await call('/academic/quotes/'+q.id+'/claim',withAuth(managerCookie,{}),409);
  await call('/academic/quotes/'+q.id+'/messages',{cookie:staffCookie});
  await call('/academic/quotes/'+q.id+'/assign',withAuth(staffCookie,{
   assigneeId:manager.id,reason:'This enquiry requires Client Relations oversight.'}),403);
  const assigned=await call('/academic/quotes/'+q.id+'/assign',withAuth(managerCookie,{
   assigneeId:manager.id,reason:'Manager takes responsibility for revised academic scope.'}));
  assert.equal(assigned.data.quote.assignedTo,manager.id);
  const same=await call('/academic/quotes/'+q.id+'/assign',
   withAuth(managerCookie,{assigneeId:manager.id}));
  assert.equal(same.data.alreadyAssigned,true);
  // Ordinary handoff to another eligible employee requires selection, not a
  // second typed justification. The standard reason remains in the audit.
  const back=await call('/academic/quotes/'+q.id+'/assign',
   withAuth(managerCookie,{assigneeId:staff.id}));
  assert.equal(back.data.quote.assignedTo,staff.id);
  const auditHandoff=(await call('/academic/quotes/'+q.id+'/ownership',
   {cookie:managerCookie})).data.history.at(-1);
  assert.equal(auditHandoff.from,manager.id);
  assert.match(auditHandoff.reason,/Responsibility transferred/);
  const returnToManager=await call('/academic/quotes/'+q.id+'/assign',
   withAuth(managerCookie,{assigneeId:manager.id}));
  assert.equal(returnToManager.data.quote.assignedTo,manager.id);
  await call('/academic/quotes/'+q.id+'/messages',{cookie:staffCookie},403);
  await call('/academic/quotes/'+q.id+'/files',{cookie:staffCookie},403);
  assert.ok(!(await call('/academic/quotes',{cookie:staffCookie})).data.quotes.some(x=>x.id===q.id));
  const student=await call('/academic/quotes',{cookie:studentCookie});
  const studentQuote=student.data.quotes.find(x=>x.id===q.id);
  assert.ok(studentQuote);
  assert.equal(Object.hasOwn(studentQuote,'ownershipHistory'),false);
  assert.equal(Object.hasOwn(studentQuote,'assignedBy'),false);
  await call('/academic/quotes/'+q.id+'/ownership',{cookie:studentCookie},403);
  const history=await call('/academic/quotes/'+q.id+'/ownership',{cookie:managerCookie});
  assert.equal(history.data.history.length,4);
  assert.equal(history.data.history[1].from,staff.id);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'academic_enquiry_reassigned',ref:q.id}));
 });
 await assertCheck('Competing enquiry claims cannot silently assign two different employees',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  const outcomes=await Promise.all([
   request('/academic/quotes/'+q.id+'/claim',withAuth(rootCookie,{})),
   request('/academic/quotes/'+q.id+'/claim',withAuth(staffCookie,{}))
  ]);
  assert.deepEqual(outcomes.map(x=>x.status).sort((a,b)=>a-b),[200,409]);
  const saved=await db.collection('academic_quotations').findOne({id:q.id});
  assert.equal(saved.ownershipHistory.length,1);
  assert.ok([vars.ROOT_EMAIL,(await db.collection('academic_accounts').findOne({email:staffMail})).id]
   .includes(saved.assignedTo));
 });
 await assertCheck('Private quotation authority follows Client Relations, not general department membership',async()=>{
  const deliveryEmail=emailFor('separate-academic-delivery-manager');
  await call('/administration/invite',withAuth(rootCookie,{name:'Test Academic Delivery Manager',
   email:deliveryEmail,department:'academic_delivery'}),201);
  const invitation=token(await inbox(deliveryEmail,
   'Your IPS Academic Services department invitation'),'invite');
  const deliveryCookie=(await call('/auth/invitation/accept',{method:'POST',body:{
   email:deliveryEmail,token:invitation,password:'DeliveryReview2026!',
   confirmPassword:'DeliveryReview2026!'}})).cookie;
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes',{cookie:deliveryCookie},403);
  await call('/academic/quotes/'+q.id+'/scope',withAuth(deliveryCookie,{
   decision:'approved',note:'A delivery team cannot independently approve private intake.'}),403);
  await call('/academic/quotes/'+q.id+'/messages',{cookie:deliveryCookie},403);
  const noPrivateIntake=await call('/academic/dashboard',{cookie:deliveryCookie});
  assert.equal(noPrivateIntake.data.metrics.enquiries,0);
  const intakeBefore=await call('/academic/quotes',{cookie:staffCookie});
  assert.ok(intakeBefore.data.quotes.some(x=>x.id===q.id),'Unassigned work must be available to responsible intake staff');
  const intakeUser=await db.collection('academic_accounts').findOne({email:staffMail});
  const scopedFilter={status:{$ne:'awaiting_contact_verification'},$or:[{assignedTo:intakeUser.id},{assignedTo:''},{assignedTo:null},
   {assignedTo:{$exists:false}}]};
  assert.equal((await call('/academic/dashboard',{cookie:staffCookie})).data.metrics.enquiries,
   await db.collection('academic_quotations').countDocuments(scopedFilter),
   'Staff dashboard must reflect precisely their authorized intake queue');
  assert.ok((await call('/academic/quotes',{cookie:managerCookie})).data.quotes.some(x=>x.id===q.id));
  assert.ok((await call('/academic/quotes',{cookie:rootCookie})).data.quotes.some(x=>x.id===q.id));
  assert.ok((await call('/academic/quotes',{cookie:studentCookie})).data.quotes.some(x=>x.id===q.id));
  const reviewed=await call('/academic/quotes/'+q.id+'/scope',withAuth(managerCookie,{
   decision:'approved',note:'Client Relations manager approved permitted editing only.'}));
  assert.equal(reviewed.data.quote.status,'scoped');
  assert.equal(reviewed.data.quote.assignedTo,
   (await db.collection('academic_accounts').findOne({email:managerMail})).id);
  assert.ok(!(await call('/academic/quotes',{cookie:staffCookie})).data.quotes.some(x=>x.id===q.id));
  assert.equal((await call('/academic/dashboard',{cookie:staffCookie})).data.metrics.enquiries,
   await db.collection('academic_quotations').countDocuments(scopedFilter));
 });
 await assertCheck('Past, impossible and malformed academic deadlines fail before opening guest or student cases',async()=>{
  const before=await db.collection('academic_quotations').countDocuments();
  for(const deadline of ['2020-01-01','2032-02-30','2030-00-01','01-01-2030']){
   await call('/academic/quotes',
    withAuth(studentCookie,{...brief('academic-editing'),deadline}),400);
  }
  // One negative guest request exercises the shared validator without
  // consuming the public five-request anti-abuse window.
  await call('/academic/guest-quote',{method:'POST',body:{
   ...brief('academic-editing'),email:studentMail,username:'DeadlineTestGuest',
   contactChannel:'email',privacyConsent:true,deadline:'2020-01-01'}},400);
  assert.equal(await db.collection('academic_quotations').countDocuments(),before,
   'Invalid academic deadlines must never enter the private company work queue');
 });
 await assertCheck('Guest sends real subject-specific academic quote without supplying legal name',async()=>{
  const guestEmail=studentMail;
  const payload={...brief('literature-reviews'),username:'AnonymousResearcher',
   email:guestEmail,contactChannel:'email',privacyConsent:true,requestId:crypto.randomUUID()};
  const q=await call('/academic/guest-quote',{method:'POST',body:payload},202);
  guestReference=q.data.reference;
  // Model an accepted provider call whose worker lost the acknowledgment. The
  // original stored token, reference and stable provider key must be reused.
  const quoteCollection=db.collection('academic_quotations'),mailCollection=db.collection('academic_evaluation_mail');
  const recorded=await quoteCollection.findOne({id:guestReference});
  assert.equal(recorded.guestVerificationDelivery.status,'synthetic_dispatched');
  const original=await inbox(guestEmail,'Confirm your confidential IPS Academic Services quotation request');
  const originalCode=token(original,'guestconfirm');
  assert.ok(!JSON.stringify(recorded).includes(originalCode));
  await quoteCollection.updateOne({id:guestReference},{$set:{
   'guestVerificationDelivery.status':'pending','guestVerificationDelivery.nextAttemptAt':new Date(0)}});
  for(let i=0;i<35;i++){
   const row=await quoteCollection.findOne({id:guestReference});
   if(row.guestVerificationDelivery.status==='synthetic_dispatched')break;await sleep(250);
  }
  assert.equal((await quoteCollection.findOne({id:guestReference})).guestVerificationDelivery.status,'synthetic_dispatched');
  assert.equal(await mailCollection.countDocuments({idempotencyKey:recorded.guestVerificationDelivery.id}),1);
  const replay=await call('/academic/guest-quote',{method:'POST',body:payload},202);
  // No employee can read or respond to the unverified guest's private brief.
  for(const cookie of [rootCookie,managerCookie,staffCookie]){
   assert.ok(!(await call('/academic/quotes',{cookie})).data.quotes.some(x=>x.id===guestReference));
   await call('/academic/quotes/'+guestReference+'/messages',{cookie},403);
   await call('/academic/quotes/'+guestReference+'/files',{cookie},403);
   const privateInbox=await call('/operations/inbox?search='+encodeURIComponent(guestReference),{cookie});
   assert.ok(!privateInbox.data.inbox.some(x=>x.id===guestReference));
  }
  assert.equal(replay.data.reference,guestReference);
  assert.equal(await db.collection('academic_quotations').countDocuments({id:guestReference}),1);
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({
   to:guestEmail,subject:'Confirm your confidential IPS Academic Services quotation request'}),1,
   'Retry must not issue a second verification email');
  await quoteCollection.updateOne({id:guestReference},{$set:{verifyUntil:new Date(0)}});
  await call('/academic/guest-confirm',{method:'POST',body:{email:guestEmail,reference:guestReference,token:originalCode}},400);
  const wrong=await call('/academic/guest-confirm/resend',{method:'POST',body:{email:'wrong-'+guestEmail,reference:guestReference}},202);
  assert.equal((await quoteCollection.findOne({id:guestReference})).guestVerificationDelivery.id,recorded.guestVerificationDelivery.id);
  const reissue=await call('/academic/guest-confirm/resend',{method:'POST',body:{email:guestEmail,reference:guestReference}},202);
  assert.deepEqual(reissue.data,wrong.data,'Resend must not disclose email/reference ownership');
  const fresh=await quoteCollection.findOne({id:guestReference});
  assert.notEqual(fresh.guestVerificationDelivery.id,recorded.guestVerificationDelivery.id);
  let doc;for(let i=0;i<30;i++){doc=await mailCollection.findOne({idempotencyKey:fresh.guestVerificationDelivery.id});if(doc)break;await sleep(250)}
  assert.ok(doc?.text);const vt=token(doc,'guestconfirm');assert.notEqual(vt,originalCode);
  await call('/academic/guest-confirm/resend',{method:'POST',body:{email:guestEmail,reference:guestReference}},202);
  assert.equal((await quoteCollection.findOne({id:guestReference})).guestVerificationDelivery.id,fresh.guestVerificationDelivery.id);
  assert.equal(await quoteCollection.countDocuments({id:guestReference}),1);
  await call('/academic/guest-confirm',{method:'POST',body:{email:guestEmail,reference:guestReference,token:originalCode}},400);
  await call('/academic/guest-confirm',{method:'POST',body:{email:guestEmail,reference:guestReference,token:vt}});
  await call('/academic/guest-confirm',{method:'POST',body:{email:guestEmail,reference:guestReference,token:vt}},400);
  const r=await call('/academic/quotes/claim',withAuth(studentCookie,{reference:guestReference}));
  assert.equal(r.data.quote.serviceId,'literature-reviews');
  assert.equal(r.data.alreadyLinked,true);
  assert.equal(r.data.quote.studentId,(await db.collection('academic_accounts').findOne({email:studentMail})).id);
  assert.equal((await quoteCollection.findOne({id:guestReference})).guestVerificationDelivery,undefined);
  await call('/academic/guest-confirm/resend',{method:'POST',body:{email:guestEmail,reference:guestReference}},202);
  assert.equal((await quoteCollection.findOne({id:guestReference})).guestVerificationDelivery,undefined);
 });
 await assertCheck('Parallel signed-in enquiry retries create one case and reject conflicting reuse',async()=>{
  const payload={...brief('academic-editing'),subject:'Retry qualification '+random(),requestId:crypto.randomUUID()};
  const results=await Promise.all(Array.from({length:3},()=>call('/academic/quotes',withAuth(studentCookie,payload),201)));
  const id=results[0].data.quote.id;
  assert.ok(results.every(r=>r.data.quote.id===id&&!Object.hasOwn(r.data.quote,'intakeRetryKey')));
  assert.equal(await db.collection('academic_quotations').countDocuments({subject:payload.subject}),1);
  assert.equal(await db.collection('academic_audit_events').countDocuments({action:'academic_quote_created',ref:id}),1);
  assert.equal(await db.collection('academic_notifications').countDocuments({kind:'intake',message:{$regex:id}}),2);
  await call('/academic/quotes',withAuth(studentCookie,{...payload,subject:'Changed instructions'}),409);
  const separate=await call('/academic/quotes',withAuth(studentCookie,{...payload,requestId:crypto.randomUUID()}),201);
  assert.notEqual(separate.data.quote.id,id,'A separate intentional enquiry must be allowed');
 });
 await assertCheck('Academic enquiry cannot be priced before managerial academic-scope approval',async()=>{
  const r=await call('/academic/quotes',withAuth(studentCookie,brief()),201);quoteId=r.data.quote.id;
  await call('/academic/quotes/'+quoteId+'/offer',withAuth(rootCookie,{priceMinor:25000,
   deliverables:'Academic editing with tracked clarity suggestions.',terms:'Academic language feedback, one revision, no independent authorship.'}),409);
  await call('/academic/quotes/'+quoteId+'/scope',withAuth(staffCookie,{decision:'approved',note:'Permitted academic editing on independently authored materials.'}),403);
  await call('/academic/quotes/'+quoteId+'/scope',withAuth(rootCookie,{decision:'approved',note:'Legitimate editing feedback on student-authored nursing literature review.'}));
  await call('/academic/quotes/'+quoteId+'/offer',withAuth(staffCookie,{priceMinor:25000,
   deliverables:'Tracked language feedback on student-written research.',terms:'One editorial revision, no ghostwriting.'}),403);
  const offer=await call('/academic/quotes/'+quoteId+'/offer',withAuth(managerCookie,{priceMinor:25000,
   deliverables:'Tracked editing, clarity notes and verified reference-format feedback.',
   terms:'Consultation and comments on existing text; one revision within seven days.'}));
  assert.equal(offer.data.quote.status,'offered');assert.equal(offer.data.quote.priceMinor,25000);
  assert.ok(offer.data.quote.assignedTo,'Human-reviewed written offers must have an accountable company owner');
 });
 await assertCheck('Workspace quotation is private and never generates an unsolicited offer email',async()=>{
  const row=await db.collection('academic_quotations').findOne({id:quoteId});
  assert.equal(row.contactChannel,'workspace');
  assert.equal(row.status,'offered');
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({
   to:studentMail,subject:{$regex:'your reviewed quotation'}}),0);
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({
   accountId:student.id,kind:'quotation'}),0);
 });
 await assertCheck('Explicit quotation email preference queues generic notices; private terms stay inside IPS',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,{
   ...brief('academic-editing'),contactChannel:'email'}),201)).data.quote;
  assert.equal(q.contactChannel,'email');
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Academic scope is eligible for private editorial feedback.'}));
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:32100,deliverables:'Highly confidential academic editing scope for this test.',
   terms:'Private fee agreement and subject details must never appear in an email notice.'}));
  const queue=db.collection('academic_notification_deliveries');
  const notices=await queue.find({to:studentMail,kind:'quotation'}).toArray();
  assert.equal(notices.length,1,'Offer must queue one generic notice for explicit email opt-in');
  assert.ok(notices[0].text.includes('secure workspace'));
  assert.ok(!notices[0].text.includes('321.00')&&!notices[0].text.includes('Highly confidential')&&
   !notices[0].text.includes('Private fee agreement'));
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({
   to:studentMail,subject:{$regex:'your reviewed quotation'}}),0);
  await call('/academic/quotes/'+q.id+'/messages',withAuth(rootCookie,{
   body:'A confidential private academic clarification is available in IPS only.',
   audience:'student'}),201);
  const messageNotices=await queue.find({to:studentMail,kind:'quote_message'}).toArray();
  assert.equal(messageNotices.length,1);
  assert.ok(!messageNotices[0].text.includes('academic clarification'));
 });
 await assertCheck('One-use Telegram bot linking verifies private chat ownership and safely queues private updates',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const queue=db.collection('academic_notification_deliveries');
  const priorEmail=await queue.countDocuments({to:studentMail,kind:'quotation'});
  const unlinked=await call('/contact/telegram/status',{cookie:studentCookie});
  assert.equal(unlinked.data.available,true);assert.equal(unlinked.data.linked,false);
  await call('/profile',{method:'PATCH',cookie:studentCookie,body:{contactPreference:'telegram'}},409);
  await call('/academic/quotes',withAuth(studentCookie,{
   ...brief(),contactChannel:'telegram'}),409);
  await call('/academic/guest-quote',{method:'POST',body:{
   ...brief(),username:'GuestTgResearch'+random(),email:emailFor('guest-telegram'),
   contactChannel:'telegram',privacyConsent:true}},409);
  const link=await call('/contact/telegram/link',withAuth(studentCookie,{}));
  const startPayload=new URL(link.data.url).searchParams.get('start');
  assert.ok(/^ips_[A-Za-z0-9_-]{43}$/.test(startPayload));
  const update={update_id:21001,message:{
   text:'/start '+startPayload,chat:{id:487654321,type:'private'},
   from:{id:487654321,username:'PrivateAcademicTester'}}};
  const webhook=async (secret,payload)=>fetch(url+'/api/integrations/telegram/webhook',{
   method:'POST',headers:{'Content-Type':'application/json',
    'X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify(payload)});
  const unauthorized=await webhook('invalid-token',update);
  assert.equal(unauthorized.status,401);
  const mismatch=await webhook(vars.IPS_TELEGRAM_WEBHOOK_SECRET,{...update,message:{
   ...update.message,from:{id:999999999}}});
  assert.equal(mismatch.status,200);assert.equal((await mismatch.json()).linked,false);
  const accepted=await webhook(vars.IPS_TELEGRAM_WEBHOOK_SECRET,update);
  assert.equal(accepted.status,200);assert.equal((await accepted.json()).linked,true);
  const replay=await webhook(vars.IPS_TELEGRAM_WEBHOOK_SECRET,update);
  assert.equal(replay.status,200);assert.equal((await replay.json()).linked,false);
  assert.equal((await call('/contact/telegram/status',{cookie:studentCookie})).data.linked,true);
  const account=await db.collection('academic_accounts').findOne({id:student.id});
  assert.equal(account.telegramChatId,487654321);
  assert.equal(account.telegramConnectionStatus,'confirmed');
  assert.equal(account.telegramLinkHash,undefined);
  const confirmation=await db.collection('academic_evaluation_mail').findOne({
   to:'telegram:487654321',provider:'telegram-sandbox'});
  assert.ok(confirmation,'No synthetic Telegram bot confirmation was recorded');
  await call('/profile',{method:'PATCH',cookie:studentCookie,body:{contactPreference:'telegram'}});
  const q=(await call('/academic/quotes',withAuth(studentCookie,{
   ...brief('academic-editing'),contactChannel:'telegram'}),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Legitimate academic guidance and editorial feedback approved.'}));
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:19900,deliverables:'Permitted editorial guidance on student-owned academic work.',
   terms:'The reviewed academic scope and price are available only inside the private IPS workspace.'}));
  const outbound=await queue.findOne({accountId:student.id,channel:'telegram',kind:'quotation'});
  assert.ok(outbound,'A chosen verified Telegram channel must queue a real provider job');
  assert.equal(outbound.chatId,487654321);
  assert.ok(!outbound.text.includes('199.00')&&!outbound.text.includes('Permitted editorial'));
  assert.equal(await queue.countDocuments({to:studentMail,kind:'quotation'}),priorEmail,
   'Telegram choice must never silently switch to an email notice');
  let sent;
  for(let i=0;i<35;i++){
   sent=await queue.findOne({id:outbound.id});
   if(sent?.status==='synthetic_dispatched')break;
   await sleep(300);
  }
  assert.equal(sent?.status,'synthetic_dispatched',
   'Sandbox Telegram should be recorded as synthetic, never as a human receipt');
  assert.equal(sent?.provider,'telegram-sandbox');
  // Account-linked inbound Telegram text must be visible and replyable to authorized personnel.
  const incoming={update_id:21002,message:{message_id:773,chat:{id:487654321,type:'private'},
   from:{id:487654321,username:'PrivateAcademicTester'},
   text:'Hello IPS, I have a question about how to contact your team.'}};
  const incomingResult=await webhook(vars.IPS_TELEGRAM_WEBHOOK_SECRET,incoming);
  assert.equal(incomingResult.status,200);
  assert.equal((await incomingResult.json()).accepted,true);
  const repeated=await webhook(vars.IPS_TELEGRAM_WEBHOOK_SECRET,incoming);
  assert.equal((await repeated.json()).duplicate,true);
  assert.equal(await db.collection('academic_telegram_messages').countDocuments({
   accountId:student.id,direction:'inbound'}),1,'Telegram replay must not duplicate the message');
  await call('/communications/telegram/threads',{cookie:studentCookie},403);
  await call('/communications/telegram/threads',{cookie:managerCookie},403);
  const threads=await call('/communications/telegram/threads',{cookie:rootCookie});
  assert.ok(threads.data.threads.some(x=>x.accountId===student.id&&x.unread===1));
  const conversation=await call('/communications/telegram/threads/'+student.id,{cookie:rootCookie});
  assert.equal(conversation.data.messages.length,1);
  assert.ok(conversation.data.messages[0].body.includes('contact your team'));
  await call('/communications/telegram/threads/'+student.id+'/reply',
   withAuth(rootCookie,{body:'Confidential details belong inside your secure IPS workspace.'}),400);
  const telegramPayload={body:'Please sign in to IPS to share the details securely.',requestId:'TG-REPLY-'+random(),privacyConfirmed:true};
  const reply=await call('/communications/telegram/threads/'+student.id+'/reply',withAuth(rootCookie,telegramPayload),202);
  const replayReply=await call('/communications/telegram/threads/'+student.id+'/reply',withAuth(rootCookie,telegramPayload),202);
  assert.equal(replayReply.data.messageId,reply.data.messageId);assert.equal(replayReply.data.duplicate,true);
  await call('/communications/telegram/threads/'+student.id+'/reply',withAuth(rootCookie,{...telegramPayload,body:'Different correspondence cannot reuse the same request.'}),409);
  assert.equal(reply.data.queued,true);
  const job=await db.collection('academic_notification_deliveries').findOne({
   telegramMessageId:reply.data.messageId});
  assert.equal(job.channel,'telegram');
  assert.equal(job.telegramGeneration,account.telegramGeneration);
  assert.equal(await queue.countDocuments({telegramMessageId:reply.data.messageId}),1);
  for(let i=0;i<35;i++){
   const status=await db.collection('academic_telegram_messages').findOne({id:reply.data.messageId});
   if(status?.status==='synthetic_dispatched')break;
   await sleep(300);
  }
  const sentReply=await db.collection('academic_telegram_messages').findOne({
   id:reply.data.messageId});
  assert.equal(sentReply.status,'synthetic_dispatched');
  await call('/communications/telegram/threads/'+student.id+'/read',withAuth(rootCookie,{}));
  const read=await db.collection('academic_telegram_messages').findOne({
   accountId:student.id,direction:'inbound'});
  assert.equal(read.read,true);
  const pendingId='IPS-TELEGRAM-REVOKE-'+random();
  await queue.insertOne({id:pendingId,accountId:student.id,chatId:487654321,
   channel:'telegram',kind:'telegram_revocation',telegramGeneration:account.telegramGeneration,
   text:'A generic IPS update.',status:'pending',attempts:0,
   nextAttemptAt:new Date(Date.now()+60000),createdAt:new Date()});
  await call('/contact/telegram/unlink',withAuth(studentCookie,{}));
  const cancelled=await queue.findOne({id:pendingId});
  assert.equal(cancelled.status,'cancelled',
   'Revoking a chat must cancel outstanding Telegram deliveries immediately');
  assert.equal((await call('/contact/telegram/status',{cookie:studentCookie})).data.linked,false);
  const after=await db.collection('academic_accounts').findOne({id:student.id});
  assert.equal(after.contactPreference,'workspace');
  assert.equal(after.telegramChatId,undefined);
  const afterRevocation=await webhook(vars.IPS_TELEGRAM_WEBHOOK_SECRET,{
   update_id:21003,message:{message_id:774,chat:{id:487654321,type:'private'},
    from:{id:487654321},text:'This unlinked chat must not be accepted.'}});
  assert.equal((await afterRevocation.json()).accepted,false);
  await call('/communications/telegram/threads/'+student.id+'/reply',
   withAuth(rootCookie,{body:'A reply after revocation must fail.',requestId:'TG-REVOKED-'+random(),privacyConfirmed:true}),409);
  await call('/academic/quotes',withAuth(studentCookie,{
   ...brief(),contactChannel:'telegram'}),409);
 });
 await assertCheck('Signed Resend webhook tracks delivery, rejects forgeries/replays and escalates bounces',async()=>{
  const emailId='re-ips-academic-'+random(),jobId='OUT-RESEND-'+random();
  const queue=db.collection('academic_notification_deliveries');
  await queue.insertOne({id:jobId,provider:'resend',providerMessageId:emailId,
   status:'provider_accepted',kind:'academic_test_notification',
   accountId:'',to:emailFor('provider-proof'),attempts:0,createdAt:new Date()});
  const webhook=async(id,payload,opts={})=>{
   const stamp=opts.timestamp??Math.floor(Date.now()/1000);
   const raw=JSON.stringify(payload);
   const signature=crypto.createHmac('sha256',
    Buffer.from(vars.RESEND_WEBHOOK_SECRET.slice(6),'base64'))
    .update(id+'.'+stamp+'.'+raw).digest('base64');
   const response=await fetch(url+'/api/integrations/resend/webhook',{
    method:'POST',headers:{'Content-Type':'application/json',
     'svix-id':id,'svix-timestamp':String(stamp),
     'svix-signature':'v1,'+(opts.invalidSignature?'not-a-signature':signature)},
    body:raw});
   return {status:response.status,data:await response.json()};
  };
  const delivered={type:'email.delivered',data:{email_id:emailId}};
  assert.equal((await webhook('msg_bad-'+random(),delivered,{invalidSignature:true})).status,401);
  assert.equal((await webhook('msg_stale-'+random(),delivered,
   {timestamp:Math.floor(Date.now()/1000)-400})).status,401);
  const deliveredId='msg_delivered-'+random();
  const valid=await webhook(deliveredId,delivered);
  assert.equal(valid.status,200);assert.equal(valid.data.duplicate,false);
  assert.equal((await queue.findOne({id:jobId})).status,'delivered');
  // Simulate process loss after signed event recording and before delivery projection.
  await queue.updateOne({id:jobId},{$set:{status:'provider_accepted'}});
  const duplicate=await webhook(deliveredId,delivered);
  assert.equal(duplicate.status,200);assert.equal(duplicate.data.duplicate,true);
  assert.equal((await queue.findOne({id:jobId})).status,'delivered','Duplicate signed event repairs interrupted projection');
  assert.equal(await db.collection('academic_provider_delivery_events').countDocuments({id:deliveredId}),1);
  await webhook('msg_delayed-'+random(),{type:'email.delivery_delayed',data:{email_id:emailId}});
  assert.equal((await queue.findOne({id:jobId})).status,'delivered',
   'A delayed out-of-order event cannot erase provider delivery proof');
  await webhook('msg_bounce-'+random(),{type:'email.bounced',data:{email_id:emailId}});
  assert.equal((await queue.findOne({id:jobId})).status,'bounced');
  const incident=await db.collection('academic_notifications').findOne({
   kind:'communication_failure',ref:'resend:'+emailId});
  assert.ok(incident,'Permanent email failure must reach company management');
  const status=await call('/operations/delivery-status',{cookie:rootCookie});
  assert.ok(status.data.exceptions.some(x=>x.id===jobId&&x.status==='bounced'));
  await call('/operations/delivery/'+jobId+'/retry',withAuth(rootCookie,{}),409);
  await webhook('msg_complaint-'+random(),{type:'email.complained',data:{email_id:emailId}});
  assert.equal((await queue.findOne({id:jobId})).status,'complained');
 });
 await assertCheck('Verified guest receives queued generic offer notice without academic or financial content',async()=>{
  const guestEmail=emailFor('guest-quote');
  const q=(await call('/academic/guest-quote',{method:'POST',body:{
   ...brief('literature-reviews'),username:'GuestResearch'+random(),
   email:guestEmail,contactChannel:'email',privacyConsent:true}},202)).data.reference;
  const confirm=await inbox(guestEmail,'Confirm your confidential IPS Academic Services quotation request');
  const code=token(confirm,'guestconfirm'), bytes=Buffer.from('Fictional independent research instructions for permitted literature-search feedback.');
  const upload=(credential,body,requestId=crypto.randomUUID(),reference=q)=>fetch(url+'/api/academic/guest-reference/'+reference+'/file',{method:'POST',headers:{Origin:url,'Content-Type':'application/octet-stream','X-IPS-File-Name':'guest-instructions.txt','X-IPS-File-Type':'text/plain','X-IPS-Guest-Reference-Token':credential,'X-IPS-Guest-Reference-Request':requestId},body,signal:AbortSignal.timeout(25000)});
  assert.equal((await upload(code,bytes)).status,404,'Unverified email challenge cannot authorize a file');
  const verified=await call('/academic/guest-confirm',{method:'POST',body:{email:guestEmail,reference:q,token:code}});
  const initial=verified.data.guestReference.token, quotes=db.collection('academic_quotations'), files=db.collection('academic_quote_files');
  const view=(credential,reference=q,expected=200)=>call('/academic/guest-reference/view',{method:'POST',body:{reference,token:credential}},expected);
  assert.equal((await view(initial)).data.upload.remaining,10);
  await view(initial,'IPS-Q-000000000000000000',404);
  await view('x'.repeat(43),q,404);
  const adminQuote=(await call('/academic/quotes',{cookie:rootCookie})).data.quotes.find(x=>x.id===q);
  for(const key of ['guestReferenceHash','guestReferenceDelivery','guestReferenceHistory','guestReferenceUntil'])assert.ok(!Object.hasOwn(adminQuote,key),'Private grant leaked: '+key);
  await quotes.updateOne({id:q},{$set:{guestReferenceUntil:new Date(0)}});
  await view(initial,q,404);
  const requestLink=email=>call('/academic/guest-reference/request',{method:'POST',body:{reference:q,email}},202);
  await requestLink('unrelated-'+guestEmail);
  assert.equal((await quotes.findOne({id:q})).guestReferenceDelivery,undefined);
  await requestLink(guestEmail);
  const replacement=token(await inbox(guestEmail,'Your private IPS academic supporting-document link'),'guestreference');
  assert.notEqual(replacement,initial);
  await view(initial,q,404);await view(replacement);
  await call('/academic/quotes/'+q+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'The proposed literature-search feedback is within legitimate services.'}));
  const before=await files.countDocuments({quoteId:q});
  assert.equal((await upload(replacement,Buffer.from('This harmless synthetic test carries IPS_SYNTHETIC_EICAR_TEST inside.'))).status,422);
  assert.equal(await files.countDocuments({quoteId:q}),before);
  const rid=crypto.randomUUID(), response=await upload(replacement,bytes,rid);
  assert.equal(response.status,201,await response.clone().text());
  const receipt=(await response.json()).file, stored=await files.findOne({id:receipt.id});
  assert.equal(stored.scanStatus,'clean');assert.equal(stored.guestReference,true);
  const changed=await quotes.findOne({id:q});
  assert.equal(changed.status,'received');assert.equal(changed.scopeDecision,'pending');assert.equal(changed.scopeRevision,1);
  assert.equal(changed.guestReferenceHistory[0].priorStatus,'scoped');
  const duplicate=await upload(replacement,bytes,rid);assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).file.id,receipt.id);
  assert.equal((await upload(replacement,Buffer.from('Different academic reference cannot reuse the same request identity.'),rid)).status,409);
  assert.equal(await files.countDocuments({quoteId:q}),before+1);
  assert.equal(await quotes.countDocuments({contactEmail:guestEmail}),1);
  const download=await fetch(url+'/api/academic/quote-files/'+receipt.id,{headers:{Cookie:rootCookie}});
  assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
  await call('/academic/quote-files/'+receipt.id,{cookie:studentCookie},403);
  assert.equal((await view(replacement)).data.upload.files[0].id,receipt.id);
  await call('/academic/quotes/'+q+'/scope',withAuth(rootCookie,{decision:'approved',note:'Old scope version cannot authorize these new instructions.'}),409);
  await call('/academic/quotes/'+q+'/offer',withAuth(rootCookie,{priceMinor:54000,deliverables:'Stale scope must not produce an offer.',terms:'These terms were not reviewed after the new attachment.'}),409);
  await call('/academic/quotes/'+q+'/scope',withAuth(rootCookie,{scopeRevision:1,
   decision:'approved',note:'Reviewed the original permitted feedback scope together with the guest instructions.'}));
  await call('/academic/quotes/'+q+'/offer',withAuth(rootCookie,{
   scopeRevision:1,priceMinor:54000,deliverables:'Privately discussed research consultation and permitted reference verification.',
   terms:'Private academic service agreement and permitted scope acceptance in the secured workspace.'}));
  await view(replacement,q,404);assert.equal((await upload(replacement,bytes)).status,404);
  console.log('SCENARIO WITNESS V11: verified private guest supporting instructions, recovery, scanner rejection, idempotency, exact readback, unrelated Student denial and fresh scope review; no duplicate enquiry');
  const items=await db.collection('academic_notification_deliveries').find({
   to:guestEmail,kind:'quotation'}).toArray();
  assert.equal(items.length,1);
  assert.equal(items[0].accountId,'');
  assert.equal(items[0].guestNoticeType,'offer_link');
  assert.equal(items[0].guestOfferVersion,1);
  assert.match(items[0].guestOfferGeneration,/^[a-f0-9]{64}$/);
  const scopeNotice=await db.collection('academic_notification_deliveries').findOne({to:guestEmail,kind:'quotation_scope'});
  assert.equal(scopeNotice?.guestNoticeType,'enquiry_update');
  assert.ok(!Object.hasOwn(scopeNotice,'guestOfferVersion')&&!scopeNotice.text.includes('#guestoffer='));
  assert.ok(!items[0].text.includes('540.00')&&!items[0].text.includes('research consultation'));
  assert.ok(!items[0].text.includes('Private academic service agreement'));
  const offeredUrl=items[0].text.match(/#guestoffer=([A-Za-z0-9_-]{43})&ref=/);
  assert.ok(offeredUrl,'The verified guest must receive a private view link, not a forced registration');
  const firstToken=offeredUrl[1];
  const access={reference:q,token:firstToken};
  const viewed=await call('/academic/guest-offer/view',{method:'POST',body:access});
  assert.equal(viewed.data.registrationRequiredToView,false);
  assert.equal(viewed.data.offer.priceMinor,54000);
  assert.equal(viewed.data.offer.subject,(await db.collection('academic_quotations').findOne({id:q})).subject);
  assert.ok(!JSON.stringify(viewed.data).includes(guestEmail));
  assert.ok(!JSON.stringify(viewed.data).includes('guestOfferNonce'));
  await call('/academic/guest-offer/view',{method:'POST',
   body:{reference:q,token:firstToken.slice(0,-1)+(firstToken.endsWith('A')?'B':'A')}},404);
  await call('/academic/guest-offer/view',{method:'POST',
   body:{reference:'IPS-Q-000000000000000000',token:firstToken}},404);
  const requested=await call('/academic/guest-offer/request-changes',{
   method:'POST',body:{...access,note:'Please include an additional research-methods consultation in this scoped quotation.'}},202);
  assert.equal(requested.data.success,true);
  await call('/academic/guest-offer/request-changes',{method:'POST',
   body:{...access,note:'This second request must not silently overwrite the first request.'}},409);
  assert.equal(await db.collection('academic_quote_messages').countDocuments({
   quoteId:q,actorRole:'guest'}),1);
  const listed=await call('/academic/quotes',{cookie:rootCookie});
  assert.ok(!Object.hasOwn(listed.data.quotes.find(x=>x.id===q),'guestOfferNonce'));
  const revised=await call('/academic/quotes/'+q+'/revise-offer',withAuth(rootCookie,{
   offerVersion:1,priceMinor:57500,
   deliverables:'Updated research consultation, literature feedback and permitted reference-format checks.',
   terms:'Expanded advisory guidance within the academic integrity policy and the verified student-owned scope.',
   reason:'Guest requested a revised academic consultation package and documented scope.'}));
  assert.equal(revised.data.quote.offerVersion,2);
  const newest=await db.collection('academic_notification_deliveries').find({
   to:guestEmail,kind:'quotation'}).sort({createdAt:-1}).limit(1).toArray();
  const secondToken=newest[0].text.match(/#guestoffer=([A-Za-z0-9_-]{43})&ref=/)?.[1];
  assert.ok(secondToken&&secondToken!==firstToken,'New offer versions must rotate old access');
  await call('/academic/guest-offer/view',{method:'POST',body:access},404);
  const newAccess={reference:q,token:secondToken};
  assert.equal((await call('/academic/guest-offer/view',{method:'POST',body:newAccess})).data.offer.priceMinor,57500);
  await call('/academic/guest-offer/resend',{method:'POST',body:{reference:q,email:'wrong-'+guestEmail}},202);
  const beforeResend=await db.collection('academic_notification_deliveries').countDocuments({to:guestEmail,kind:'quotation'});
  await call('/academic/guest-offer/resend',{method:'POST',body:{reference:q,email:guestEmail}},202);
  const afterResend=await db.collection('academic_notification_deliveries').countDocuments({to:guestEmail,kind:'quotation'});
  assert.equal(afterResend,beforeResend+1);
  const refreshed=await db.collection('academic_notification_deliveries').find({
   to:guestEmail,kind:'quotation'}).sort({createdAt:-1}).limit(1).toArray();
  const finalToken=refreshed[0].text.match(/#guestoffer=([A-Za-z0-9_-]{43})&ref=/)?.[1];
  assert.ok(finalToken&&finalToken!==secondToken);
  await call('/academic/guest-offer/view',{method:'POST',body:newAccess},404);
  const finalAccess={reference:q,token:finalToken};
  await call('/academic/guest-offer/resend',{method:'POST',body:{reference:q,email:guestEmail}},202);
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({
   to:guestEmail,kind:'quotation'}),afterResend,'Resend must be throttled per actual quote');
  // Force a delayed old-generation job and an unclassified legacy guest job
  // through the real delivery worker while the same offer version remains valid.
  assert.equal(refreshed[0].guestOfferVersion,newest[0].guestOfferVersion);
  assert.notEqual(refreshed[0].guestOfferGeneration,newest[0].guestOfferGeneration);
  const queue=db.collection('academic_notification_deliveries');
  const staleId='OUT-GUEST-STALE-'+random(),legacyId='OUT-GUEST-LEGACY-'+random();
  const delayed={id:staleId,notificationId:'NT-'+random(),accountId:'',to:guestEmail,
   channel:'email',quoteId:q,guestNoticeType:'offer_link',guestOfferVersion:newest[0].guestOfferVersion,
   guestOfferGeneration:newest[0].guestOfferGeneration,kind:'quotation',
   subject:newest[0].subject,text:newest[0].text,status:'failed',attempts:4,
   createdAt:new Date(),nextAttemptAt:new Date(Date.now()+3600000)};
  await queue.insertOne(delayed);
  const staleView=await call('/operations/delivery-status',{cookie:rootCookie});
  assert.equal(staleView.data.exceptions.find(x=>x.id===staleId)?.retryAllowed,false,
   'An obsolete link must not be presented as safe to retry');
  assert.ok(!JSON.stringify(staleView.data).includes(guestEmail));
  assert.ok(!JSON.stringify(staleView.data).includes(newest[0].guestOfferGeneration));
  await call('/operations/delivery/'+staleId+'/retry',withAuth(rootCookie,{}),409);
  await queue.updateOne({id:staleId},{$set:{status:'pending',attempts:0,nextAttemptAt:new Date()}});
  await queue.insertOne({id:legacyId,notificationId:'NT-'+random(),accountId:'',
   to:guestEmail,channel:'email',quoteId:q,kind:'quotation',subject:delayed.subject,
   text:'Synthetic unclassified historical guest notice',status:'pending',attempts:0,
   createdAt:new Date(),nextAttemptAt:new Date()});
  let stale,legacy,fresh;
  for(let i=0;i<50;i++){
   [stale,legacy,fresh]=await Promise.all([queue.findOne({id:staleId}),
    queue.findOne({id:legacyId}),queue.findOne({id:refreshed[0].id})]);
   if(stale?.status==='cancelled'&&legacy?.status==='cancelled'&&fresh?.status==='synthetic_dispatched')break;
   await sleep(300);
  }
  assert.equal(stale?.status,'cancelled');
  assert.equal(legacy?.status,'cancelled');
  assert.equal(fresh?.status,'synthetic_dispatched');
  const cancelledView=await call('/operations/delivery-status',{cookie:rootCookie});
  for(const id of [staleId,legacyId]){
   const item=cancelledView.data.exceptions.find(x=>x.id===id);
   assert.equal(item?.status,'cancelled');assert.equal(item?.retryAllowed,false);
  }
  const mail=db.collection('academic_evaluation_mail');
  assert.equal(await mail.countDocuments({idempotencyKey:{$in:[staleId,legacyId]}}),0);
  assert.equal(await mail.countDocuments({idempotencyKey:refreshed[0].id}),1);
  await db.collection('academic_quotations').updateOne({id:q},
   {$set:{guestOfferUntil:new Date(0)}});
  await call('/academic/guest-offer/view',{method:'POST',body:finalAccess},404);
  await db.collection('academic_quotations').updateOne({id:q},
   {$set:{guestOfferUntil:new Date(Date.now()+86400000)}});
  const declined=await call('/academic/guest-offer/decline',{method:'POST',body:finalAccess});
  assert.equal(declined.data.decision,'declined');
  assert.equal(declined.data.paymentCollected,false);
  assert.equal((await db.collection('academic_quotations').findOne({id:q})).status,'declined');
  assert.equal(await db.collection('academic_commissions').countDocuments({quoteId:q}),0);
  await call('/academic/guest-offer/view',{method:'POST',body:finalAccess},404);
  await call('/academic/guest-offer/decline',{method:'POST',body:finalAccess},404);
 });
 await assertCheck('Clarification creates a complete Student-to-IPS review loop, not a dead-end',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  const clarification=await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'clarify',note:'We need the specific formatting style and the current student-authored draft.'}));
  assert.equal(clarification.data.quote.status,'clarify');
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'No approval without Student clarification.'}),409);
  await call('/academic/quotes/'+q.id+'/resubmit',withAuth(rootCookie,{
   clarification:'Unauthorized approval of another Student account.'}),403);
  const revisedBrief='I need permitted academic proofreading and reference guidance for my existing student-authored manuscript.';
  const reply=await call('/academic/quotes/'+q.id+'/resubmit',withAuth(studentCookie,{
   clarification:'My faculty requires APA format, and I have provided my original author-owned draft.',
   requirements:revisedBrief}));
  assert.equal(reply.data.quote.status,'received');
  assert.equal(reply.data.quote.requirements,revisedBrief);
  assert.equal(reply.data.quote.scopeRevision,1);
  const messages=await call('/academic/quotes/'+q.id+'/messages',{cookie:studentCookie});
  assert.ok(messages.data.messages.some(x=>x.body.includes('faculty requires APA')));
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   scopeRevision:0,decision:'approved',note:'Stale academic review must not approve changed instructions.'}),409);
  const approved=await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   scopeRevision:1,decision:'approved',note:'Student-authorized editing and citation checks are now clearly scoped.'}));
  assert.equal(approved.data.quote.status,'scoped');
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   scopeRevision:0,priceMinor:12500,deliverables:'Old editorial scope must not override updated instructions.',
   terms:'A stale form may not issue a quotation against a new academic brief.'}),409);
  assert.equal((await db.collection('academic_quotations').findOne({id:q.id})).status,'scoped');
  console.log('SCENARIO WITNESS Q05 O09: stale brief review and offer denied after revised instructions');
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'academic_quotation_clarification_submitted',ref:q.id}));
 });
 await assertCheck('Revised written offers retain prior prices, scope, expiry and reason history',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Legitimate editorial support on student-authored academic materials.'}));
  const first=await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:14000,revisionAllowance:2,deliverables:'Permitted English language editing with written feedback.',
   terms:'Student retains authorship. Initial editing service only; no fabricated references.'}));
  assert.equal(first.data.quote.offerVersion,1);
  assert.equal(first.data.quote.offerHistory.length,1);
  assert.ok(first.data.quote.expires>new Date().toISOString().slice(0,10));
  await call('/academic/quotes/'+q.id+'/revise-offer',withAuth(studentCookie,{
   priceMinor:22000,deliverables:'Client cannot revise a manager-issued price.',
   terms:'This access must be rejected and must not change the approved quotation.',
   reason:'Student has no finance authority.'}),403);
  const newDeadline=new Date(Date.now()+21*86400000).toISOString().slice(0,10);
  const revision={offerVersion:1,priceMinor:22000,deliveryDeadline:newDeadline,
   deliverables:'Additional annotated reference-format guidance on existing academic writing.',
   terms:'Author-owned editing and documented reference-format checks with two review rounds.',
   reason:'The verified faculty guidance requires additional reference review.'};
  const endpoint='/academic/quotes/'+q.id+'/revise-offer';
  await call(endpoint,withAuth(rootCookie,{...revision,offerVersion:undefined}),400);
  await call(endpoint,withAuth(rootCookie,{...revision,deliveryDeadline:'2020-01-01'}),400);
  await call(endpoint,withAuth(rootCookie,{...revision,deliveryDeadline:'2026-02-31'}),400);
  await call(endpoint,withAuth(rootCookie,{...revision,expires:new Date(Date.now()+25*86400000).toISOString().slice(0,10)}),400);
  const competing=await Promise.all([request(endpoint,withAuth(rootCookie,revision)),
   request(endpoint,withAuth(managerCookie,revision))]);
  assert.deepEqual(competing.map(x=>x.status).sort((a,b)=>a-b),[200,409]);
  const second=competing.find(x=>x.status===200);
  assert.equal(second.data.quote.offerVersion,2);
  assert.equal(second.data.quote.priceMinor,22000);
  assert.equal(second.data.quote.offerHistory.length,2);
  assert.equal(second.data.quote.offerHistory[0].priceMinor,14000);
  assert.equal(second.data.quote.offerHistory[1].priceMinor,22000);
  assert.equal(second.data.quote.offerHistory[1].note,'The verified faculty guidance requires additional reference review.');
  assert.equal(second.data.quote.revisionAllowance,2,'Omitted allowance must preserve reviewed terms');
  assert.equal(second.data.quote.deliveryDeadline,newDeadline);
  assert.equal(second.data.quote.deadline,first.data.quote.deadline,'Original request must remain intact');
  assert.equal(second.data.quote.offerHistory[0].deliveryDeadline,first.data.quote.deliveryDeadline);
  assert.equal(second.data.quote.offerHistory[1].deliveryDeadline,newDeadline);
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:q.id,action:'academic_written_offer_revised'}),1);
  await call(endpoint,withAuth(rootCookie,{...revision,priceMinor:100}),409);
  const reduced=await call(endpoint,withAuth(rootCookie,{...revision,offerVersion:2,priceMinor:9000,
   revisionAllowance:0,deliverables:'One short review of the student-authored reference list only.',
   terms:'The client receives reference-list feedback only, with no included revision rounds.',
   reason:'Client requests an explicitly reduced scope and a lower price.'}));
  assert.equal(reduced.data.quote.offerVersion,3);
  assert.equal(reduced.data.quote.offerHistory[1].revisionAllowance,2);
  assert.equal(reduced.data.quote.offerHistory[2].revisionAllowance,0);
  await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:2}),409);
  const accepted=await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:3}));
  assert.equal(accepted.data.commission.acceptedOfferVersion,3);
  assert.equal(accepted.data.commission.priceMinor,9000);
  assert.equal(accepted.data.commission.revisionAllowance,0);
  assert.equal(accepted.data.commission.deadline,newDeadline);
  assert.equal(accepted.data.commission.requestedDeadline,first.data.quote.deadline);
  assert.equal(accepted.data.commission.paymentStatus,'not_collected');
  console.log('SCENARIO WITNESS O10 O17: version-bound reduced scope, agreed delivery date, allowance and explicit client acceptance');
 });
 await assertCheck('Expired quote cannot be accepted; worker expires it and a fresh offer reopens acceptance',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Permitted editorial guidance and verifiable research-reference checks.'}));
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:19500,deliverables:'Permitted editorial feedback on student-authored work.',
   terms:'The recorded scope and fee expire on the stated UTC calendar date.'}));
  const yesterday=new Date(Date.now()-2*86400000).toISOString().slice(0,10);
  await db.collection('academic_quotations').updateOne({id:q.id},{$set:{expires:yesterday}});
  await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}),409);
  let expired;
  for(let i=0;i<24;i++){
   expired=await db.collection('academic_quotations').findOne({id:q.id});
   if(expired?.status==='expired')break;
   await sleep(400);
  }
  assert.equal(expired?.status,'expired','Automatic expiry worker must update the actual MongoDB quotation');
  const reopened=await call('/academic/quotes/'+q.id+'/revise-offer',withAuth(rootCookie,{
   offerVersion:1,priceMinor:20500,deliverables:'A refreshed and appropriately reviewed academic editing service.',
   terms:'Updated expiry, unchanged student authorship and truthful consultant responsibilities.',
   reason:'Original quotation expired before the Student gave a decision.'}));
  assert.equal(reopened.data.quote.status,'offered');
  assert.equal(reopened.data.quote.offerVersion,2);
  await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}),409);
  await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept'}),400);
  const accepted=await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:2}));
  assert.equal(accepted.data.commission.paymentStatus,'not_collected');
  const saved=await db.collection('academic_quotations').findOne({id:q.id});
  assert.equal(saved.acceptedOfferVersion,2);
  const projected=accepted.data.commission;
  assert.equal(projected.acceptedOfferVersion,2);
  // Model a worker interruption after the commission write but before billing.
  await db.collection('academic_billing_records').deleteOne({commissionId:projected.id});
  await db.collection('academic_quotations').updateOne({id:q.id},{$set:{commissionProjectionPending:true}});
  const retries=await Promise.all(Array.from({length:3},()=>call('/academic/quotes/'+q.id+'/decision',
   withAuth(studentCookie,{decision:'accept',offerVersion:2}))));
  assert.ok(retries.every(x=>x.data.commission.id===projected.id&&x.data.duplicate===true));
  assert.equal(await db.collection('academic_commissions').countDocuments({quoteId:q.id}),1);
  assert.equal(await db.collection('academic_billing_records').countDocuments({commissionId:projected.id}),1);
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:q.id,action:'academic_quote_accept'}),1);
 });
 await assertCheck('Approaching quote expiry creates exactly one timely private reminder',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Legitimate academic methodology consultation is permitted.'}));
  const soon=new Date(Date.now()+86400000).toISOString().slice(0,10);
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:12000,deliverables:'Consultative written academic language feedback only.',
   terms:'Appropriate student-owned support with no academic ghostwriting or invented findings.',
   expires:soon}));
  let marked;
  for(let i=0;i<24;i++){
   marked=await db.collection('academic_quotations').findOne({id:q.id});
   if(marked?.reminderSentAt)break;
   await sleep(400);
  }
  assert.ok(marked?.reminderSentAt,'Expiry reminder should be automatically scheduled');
  const one=await db.collection('academic_notifications').countDocuments({
   accountId:marked.studentId,kind:'quotation_expiry_reminder',
   message:{$regex:q.id}});
  assert.equal(one,1,'Exactly one private reminder is generated for the expiring quotation');
  await sleep(1500);
  assert.equal(await db.collection('academic_notifications').countDocuments({
   accountId:marked.studentId,kind:'quotation_expiry_reminder',
   message:{$regex:q.id}}),one);
 });
 await assertCheck('Student accepts actual reviewed quotation; production payment remains blocked',async()=>{
  const r=await call('/academic/quotes/'+quoteId+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}));
  commissionId=r.data.commission.id;assert.equal(r.data.commission.status,'awaiting_payment_integration');
  assert.equal(r.data.commission.paymentStatus,'not_collected');
  const specialist=(await db.collection('academic_accounts').findOne({email:specialistMail}));
  await call('/academic/commissions/'+commissionId+'/assign',withAuth(rootCookie,{specialistId:specialist.id}),409);
 });
 await assertCheck('Students can withdraw an accepted unpaid commission without refund or orphaned finance records',async()=>{
  const original=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+original.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Permitted tracked editing on the independent student draft.'}));
  const scoped=(await db.collection('academic_quotations').findOne({id:original.id}));
  assert.ok(scoped.assignedTo,'Verified scope must have a responsible employee before quote issuance');
  await call('/academic/quotes/'+original.id+'/offer',withAuth(rootCookie,{
   priceMinor:35000,deliverables:'One supervised feedback round on student-authored research.',
   terms:'One revision within seven days; no authorship or final grades guaranteed.'}));
  const accepted=await call('/academic/quotes/'+original.id+'/decision',
   withAuth(studentCookie,{decision:'accept',offerVersion:1}));
  const work=accepted.data.commission;
  assert.equal(work.coordinatorId,scoped.assignedTo);
  assert.equal(work.status,'awaiting_payment_integration');
  await call('/academic/commissions/'+work.id+'/withdraw',withAuth(rootCookie,{
   reason:'Owner cannot impersonate client withdrawal.'}),403);
  await call('/academic/commissions/'+work.id+'/withdraw',withAuth(studentCookie,{
   reason:'This service is no longer needed before commissioning.'}));
  await call('/academic/commissions/'+work.id+'/withdraw',withAuth(studentCookie,{
   reason:'Withdrawal cannot be applied twice.'}),409);
  const cancelled=await db.collection('academic_commissions').findOne({id:work.id});
  const bill=await db.collection('academic_billing_records').findOne({commissionId:work.id});
  assert.equal(cancelled.status,'cancelled');
  assert.equal(cancelled.paymentStatus,'not_collected');
  assert.equal(bill.state,'cancelled_before_payment');
  assert.equal((await db.collection('academic_quotations').findOne({id:original.id})).status,'withdrawn');
  const replay=await call('/academic/commissions/'+work.id+'/withdraw',withAuth(studentCookie,{
   reason:'This service is no longer needed before commissioning.'}));
  assert.equal(replay.data.duplicate,true);
  assert.equal(await db.collection('academic_billing_records').countDocuments({commissionId:work.id}),1);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'academic_unpaid_commission_withdrawn',ref:work.id}));
 });
 await assertCheck('Accepted academic quotation produces truthful non-payable billing and private access',async()=>{
  const student=await call('/finance/my-billing',{cookie:studentCookie});
  const bill=student.data.records.find(x=>x.commissionId===commissionId);
  assert.ok(bill,'A quotation was accepted but no billing preparation was recorded');
  assert.equal(bill.state,'payment_provider_pending');
  assert.equal(bill.paymentStatus,'not_collected');
  assert.equal(bill.receiptIssued,false);
  assert.equal(bill.invoiceNumber,null);
  assert.equal(student.data.paymentsEnabled,false);
  await call('/finance/my-billing',{cookie:rootCookie},403);
  await call('/finance/overview',{cookie:studentCookie},403);
  await call('/finance/overview',{cookie:managerCookie},403);
  const summary=await call('/finance/overview',{cookie:rootCookie});
  assert.ok(summary.data.billing.some(x=>x.commissionId===commissionId));
  assert.equal(summary.data.totals.issuedReceipts,0);
  assert.equal(summary.data.totals.collectedAmountMinor,0);
  assert.equal(await db.collection('academic_billing_records').countDocuments({
   commissionId}),1,'Each accepted commission must have one billing preparation');
 });
 await assertCheck('Student billing concerns are governed without fictitious refunds',async()=>{
  await call('/finance/disputes',withAuth(rootCookie,{commissionId,reason:'Not the student'}),403);
  const created=await call('/finance/disputes',withAuth(studentCookie,{
   commissionId,reason:'Please clarify whether the accepted quote can be revised before payments become available.'}),201);
  const disputeId=created.data.dispute.id;
  const studentDisputes=await call('/finance/disputes',{cookie:studentCookie});
  assert.ok(studentDisputes.data.disputes.some(d=>d.id===disputeId));
  await call('/finance/disputes/'+disputeId+'/review',withAuth(studentCookie,{
   decision:'resolved_without_settlement',note:'Student should not approve own finance resolution.'}),403);
  const reviewed=await call('/finance/disputes/'+disputeId+'/review',withAuth(rootCookie,{
   decision:'resolved_without_settlement',
   note:'IPS has clarified the quote in writing. No payment or refund has occurred.'}));
  assert.equal(reviewed.data.refundsEnabled,false);
  assert.equal(reviewed.data.dispute.status,'resolved_without_settlement');
 });
 await assertCheck('Finance obligations transfer with recorded continuity and only the receiving reviewer may decide',async()=>{
  async function activateFinance(label,role='manager',managerId=''){
   const at=new Date(), id='EMP-F18-'+random();
   await db.collection('academic_accounts').insertOne({id,role,managerId,
    name:'Fictional Finance '+label,email:emailFor('finance-'+role),department:'finance',
    status:'active',verified:true,sessionVersion:1,createdAt:at,updatedAt:at,synthetic:true});
   const cookie='ips_academic_session='+createSecurity(vars,{sandbox:true}).issue({role,id,version:1});
   assert.equal((await call('/session',{cookie})).data.account.id,id);
   return {id,cookie};
  }
  const former=await activateFinance('Outgoing Manager');
  const next=await activateFinance('Receiving Manager');
  const staff=await activateFinance('Staff','staff',next.id);
  const started=await call('/finance/disputes',withAuth(studentCookie,{
   commissionId,reason:'Handover rehearsal: please explain the accepted editorial quotation in writing.'}),201);
  const id=started.data.dispute.id, endpoint='/finance/disputes/'+id+'/review';
  const reviewNote='Review started; the original academic quotation and requested clarification are kept on this case.';
  const resolving={decision:'resolved_without_settlement',
   note:'The receiving Finance reviewer clarified the exact quote. No payment, receipt, refund or payout was created.'};
  await call(endpoint,withAuth(staff.cookie,{decision:'reviewing',note:reviewNote}),403);
  const claimed=await call(endpoint,withAuth(former.cookie,{decision:'reviewing',note:reviewNote}));
  assert.equal(claimed.data.dispute.assignedTo,former.id);assert.equal(claimed.data.dispute.mayReview,true);
  await call(endpoint,withAuth(next.cookie,resolving),403);
  const personPath='/administration/people/'+former.id;
  const before=await call(personPath+'/workload',{cookie:rootCookie});
  assert.equal(before.data.counts.billingDisputes,1);
  assert.ok(before.data.choices.some(x=>x.id===next.id));assert.ok(!before.data.choices.some(x=>x.id===staff.id));
  const reason='Approved continuity handover for this fictional active Finance obligation.';
  await call(personPath+'/handover',withAuth(managerCookie,{replacementId:next.id,reason}),403);
  await call(personPath+'/handover',withAuth(rootCookie,{replacementId:staff.id,reason}),409);
  const handover='/finance/disputes/'+id+'/handover';
  const directed={replacementId:next.id,expectedAssignedTo:former.id,reason};
  await call(handover,withAuth(former.cookie,directed),403);
  await call(handover,withAuth(rootCookie,{...directed,replacementId:staff.id}),409);
  const transfer=await call(handover,withAuth(rootCookie,directed));
  assert.equal(transfer.data.dispute.assignedTo,next.id);
  assert.equal((await call(personPath+'/workload',{cookie:rootCookie})).data.counts.billingDisputes,0);
  await call(handover,withAuth(rootCookie,directed),409);
  async function view(c){return (await call('/finance/disputes',{cookie:c})).data.disputes.find(d=>d.id===id);}
  assert.equal((await view(former.cookie)).mayReview,false);
  const received=await view(next.cookie);assert.equal(received.mayReview,true);assert.equal(received.decisionNote,reviewNote);
  await call(endpoint,withAuth(former.cookie,resolving),403);
  await call(endpoint,withAuth(managerCookie,resolving),403);
  await call(endpoint,withAuth(studentCookie,resolving),403);
  await browserCase?.financeProof({origin:url,former:former.cookie,next:next.cookie,disputeId:id});
  const resolved=await call(endpoint,withAuth(next.cookie,resolving));
  assert.equal(resolved.data.refundsEnabled,false);assert.equal(resolved.data.dispute.mayReview,false);
  assert.equal(resolved.data.dispute.assignedTo,next.id);
  const student=await view(studentCookie);assert.equal(student.status,'resolved_without_settlement');
  assert.equal(student.decisionNote,resolving.note);assert.equal(student.mayReview,false);
  await browserCase?.financeStudentProof({origin:url,student:studentCookie,decisionNote:resolving.note});
  const stored=await db.collection('academic_billing_disputes').findOne({id});
  assert.deepEqual(stored.ownershipHistory.map(x=>[x.action,x.from,x.to]),[
   ['finance_review_claim','',former.id],['finance_case_handover',former.id,next.id]]);
  const audit=await db.collection('academic_audit_events').findOne({ref:id,action:'academic_finance_case_handed_over'});
  assert.equal(audit.details.to,next.id);
  await call(endpoint,withAuth(next.cookie,resolving),409);
  console.log('SCENARIO WITNESS F18: Student opens; Finance Manager assumes; Nyoro transfers to an eligible manager; prior and unrelated actors denied; receiving manager resolves; Student reads exact outcome; persisted history and audit survive.');
 });
 await assertCheck('Accountable Finance preserves suspected fraud for separate Governance without changing billing',async()=>{
  const finance=await testEmployee('finance'),unrelatedFinance=await testEmployee('finance');
  const governance=await testEmployee('governance'),unassignedGovernance=await testEmployee('governance');
  const support=db.collection('academic_support_cases'),billCollection=db.collection('academic_billing_records');
  const originalBill=await billCollection.findOne({commissionId});
  assert.equal(originalBill.paymentStatus,'not_collected');
  const created=(await call('/finance/disputes',withAuth(studentCookie,{commissionId,
   reason:'Fictional billing concern about a conflicting payment claim in written correspondence.'}),201)).data.dispute;
  const disputes=db.collection('academic_billing_disputes');
  const route='/finance/disputes/'+created.id;
  const reason='An unverified settlement claim conflicts with the original unpaid fictional billing record. Refer for independent assessment.';
  const referral={reason,preserveAndRefer:true};
  await call(route+'/fraud-referral',withAuth(finance.cookie,referral),403);
  await call(route+'/review',withAuth(finance.cookie,{decision:'reviewing',note:'Finance is preserving the agreed written quote and checking the alleged payment claim.'}));
  const exactDispute=await disputes.findOne({id:created.id});
  for(const cookie of [studentCookie,managerCookie,unrelatedFinance.cookie,rootCookie])
   await call(route+'/fraud-referral',withAuth(cookie,referral),403);
  await call(route+'/fraud-referral',withAuth(finance.cookie,{...referral,preserveAndRefer:false}),400);
  const browserId=await browserCase?.financeFraudFile({origin:url,manager:finance.cookie,disputeId:created.id,reason});
  const filed=browserId?(await call('/support/'+browserId,{cookie:finance.cookie})).data.ticket:
   (await call(route+'/fraud-referral',withAuth(finance.cookie,referral),201)).data.ticket;
  const source=await support.findOne({id:filed.id}), path='/support/'+filed.id;
  assert.equal(filed.fraudPreservation,undefined,'Reporting Finance must not see the reviewer-only evidence object');
  assert.equal(filed.financeReferral.disputeId,created.id);
  assert.equal(source.financeReferral.billingRecordId,originalBill.id);
  assert.equal(source.fraudPreservation.payload.financeReferral.paymentStatus,'not_collected');
  assert.equal(source.fraudPreservation.payload.originalReport.message,reason);
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(source.fraudPreservation.payload)).digest('hex'),filed.evidencePreserved.sha256);
  const duplicate=await call(route+'/fraud-referral',withAuth(finance.cookie,referral));
  assert.equal(duplicate.data.ticket.id,filed.id);assert.equal(duplicate.data.duplicate,true);
  await call(route+'/fraud-referral',withAuth(finance.cookie,{...referral,reason:reason+' Different report.'}),409);
  assert.equal(await support.countDocuments({'financeReferral.disputeId':created.id}),1);
  for(const cookie of [studentCookie,managerCookie,staffCookie,unrelatedFinance.cookie,governance.cookie]){
   await call(path,{cookie},404);
   const inbox=await call('/operations/inbox?search='+encodeURIComponent(filed.id),{cookie});
   assert.ok(!inbox.data.inbox.some(x=>x.id===filed.id));
  }
  const assignment={reason:'This independent Governance employee did not participate in the written billing matter.',conflictChecked:true};
  await call(path+'/assign',withAuth(rootCookie,{...assignment,assigneeId:finance.id}),403);
  await call(path+'/assign',withAuth(rootCookie,{...assignment,assigneeId:vars.ROOT_EMAIL}),403);
  await call(path+'/assign',withAuth(rootCookie,{...assignment,assigneeId:governance.id}));
  await call(path,{cookie:unassignedGovernance.cookie},404);
  assert.ok(!(await call('/administration/audit',{cookie:unassignedGovernance.cookie})).data.events.some(e=>e.ref===filed.id));
  assert.ok((await call('/administration/audit',{cookie:governance.cookie})).data.events.some(e=>e.ref===filed.id));

  const outcome='No supporting settlement evidence was verified. Preserve the accounting record and continue authorized verification without payment, refund or receipt.';
  await call(path+'/resolve',withAuth(finance.cookie,{outcome}),403);
  await call(path+'/resolve',withAuth(governance.cookie,{outcome}),400);
  if(browserCase)await browserCase.governanceFraudClose({origin:url,reviewer:governance.cookie,caseId:filed.id,billingId:originalBill.id,outcome});
  else await call(path+'/resolve',withAuth(governance.cookie,{outcome,fraudDisposition:'insufficient_evidence',
   financeEvidenceReviewed:true,reviewedFinanceEvidenceSha256:source.fraudPreservation.sha256}));
  const reporter=(await call(path,{cookie:finance.cookie})).data.ticket;
  assert.equal(reporter.status,'closed');assert.ok(reporter.replies.at(-1).message.includes(outcome));
  const result=await support.findOne({id:filed.id});
  assert.equal(result.reviewOutcomes.at(-1).fraudDisposition,'insufficient_evidence');
  assert.equal(result.reviewOutcomes.at(-1).reviewedFinanceEvidenceSha256,source.fraudPreservation.sha256);
  assert.equal(result.fraudPreservation.finding,'not_determined');
  assert.deepEqual(await billCollection.findOne({commissionId}),originalBill);
  assert.deepEqual(await disputes.findOne({id:created.id}),exactDispute);
  assert.deepEqual((await call('/finance/overview',{cookie:finance.cookie})).data.totals.collectedAmountMinor,0);
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:filed.id,action:'academic_finance_fraud_referred'}),1);
  console.log('SCENARIO WITNESS F17: one Finance-owned referral, exact immutable evidence, unrelated roles denied, separate Governance disposition, original payment and billing unchanged.');
 });
 await assertCheck('Only isolated test mode permits a declared synthetic financial witness',async()=>{
  const r=await call('/evaluation/confirm-synthetic-payment/'+commissionId,withAuth(rootCookie,{}));
  assert.equal(r.data.synthetic,true);assert.equal(r.data.commission.paymentStatus,'synthetic_test_only');
  assert.equal(r.data.commission.milestones.find(m=>m.name==='Commission/payment verification')?.status,'synthetic_test_only');
  const specialist=await db.collection('academic_accounts').findOne({email:specialistMail});
  const initially=await call('/specialist/availability',{cookie:specialistCookie});
  assert.equal(initially.data.availabilityStatus,'unavailable');
  await call('/academic/commissions/'+commissionId+'/assign',withAuth(rootCookie,{specialistId:specialist.id}),409);
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'available',maxConcurrentCases:1,turnaroundDays:5}});
  const a=await call('/academic/commissions/'+commissionId+'/assign',withAuth(rootCookie,{specialistId:specialist.id}));
  assert.equal(a.data.commission.status,'specialist_assigned');
  await call('/academic/commissions/'+commissionId+'/assign',withAuth(staffCookie,{specialistId:specialist.id}),403);
 });
 await assertCheck('Specialist work logs, fee consent and Finance authority are end-to-end but unpaid',async()=>{
  const payload={commissionId,minutes:85,workDate:'2026-11-20',
   summary:'Academic nursing manuscript corrections and literature source verification as agreed in the approved editorial brief.',
   requestId:'IPS-FIN-'+random()};
  await call('/finance/work-logs',{method:'POST',cookie:studentCookie,body:payload},403);
  const created=await call('/finance/work-logs',withAuth(specialistCookie,payload),201);
  const logId=created.data.log.id;
  const repeated=await call('/finance/work-logs',withAuth(specialistCookie,payload));
  assert.equal(repeated.data.duplicate,true);
  await call('/finance/work-logs',withAuth(specialistCookie,{...payload,minutes:payload.minutes+5}),409);
  assert.equal(await db.collection('academic_specialist_work_logs').countDocuments({
   specialistId:(await db.collection('academic_accounts').findOne({email:specialistMail})).id,
   requestId:payload.requestId}),1);
  const own=await call('/finance/work-logs',{cookie:specialistCookie});
  assert.ok(own.data.logs.some(w=>w.id===logId));
  await call('/finance/work-logs',{cookie:studentCookie},403);
  await call('/finance/work-logs/'+logId+'/decision',withAuth(managerCookie,{
   decision:'approve',note:'A Client Relations manager cannot approve Finance time records.'}),403);
  const reviewed=await call('/finance/work-logs/'+logId+'/decision',withAuth(rootCookie,{
   decision:'approve',note:'Confirmed the assigned academic editing and actual time stated.'}));
  assert.equal(reviewed.data.log.status,'approved');
  assert.equal(reviewed.data.payoutExecuted,false);
  await call('/finance/work-logs/'+logId+'/decision',withAuth(rootCookie,{
   decision:'approve',note:'This decision cannot be repeated.'}),409);
  const p=await db.collection('academic_commissions').findOne({id:commissionId});
  await call('/finance/compensation/'+commissionId+'/propose',withAuth(rootCookie,{
   feeMinor:p.priceMinor+1,reason:'Over-pricing must be rejected.'}),400);
  const proposed=await call('/finance/compensation/'+commissionId+'/propose',
   withAuth(rootCookie,{feeMinor:Math.max(1,Math.floor(p.priceMinor/2)),
    reason:'Proposed agreed specialist fee for the documented approved academic editing work.'}));
  assert.equal(proposed.data.proposal.status,'proposed');
  const visible=await call('/finance/compensation/'+commissionId,{cookie:specialistCookie});
  assert.equal(visible.data.proposal.status,'proposed');
  await call('/finance/compensation/'+commissionId+'/respond',withAuth(studentCookie,{
   decision:'accept'}),403);
  const revised=await call('/finance/compensation/'+commissionId+'/propose',withAuth(rootCookie,{
   feeMinor:Math.max(1,Math.floor(p.priceMinor/3)),reason:'Revised written Specialist fee proposal requires separate explicit consent.'}));
  assert.equal(revised.data.proposal.proposalVersion,2);
  await call('/finance/compensation/'+commissionId+'/respond',withAuth(specialistCookie,{decision:'accept',proposalVersion:1}),409);
  await call('/finance/compensation/'+commissionId+'/respond',withAuth(specialistCookie,{decision:'accept'}),400);
  const responded=await call('/finance/compensation/'+commissionId+'/respond',
   withAuth(specialistCookie,{decision:'accept',proposalVersion:2}));
  assert.equal(responded.data.proposal.proposedFeeMinor,revised.data.proposal.proposedFeeMinor);
  assert.ok((await call('/finance/my-compensation',{cookie:specialistCookie})).data.proposals.some(x=>x.commissionId===commissionId&&x.status==='accepted'));
  await call('/finance/my-compensation',{cookie:studentCookie},403);
  assert.equal(responded.data.proposal.status,'accepted');
  assert.equal(responded.data.payoutExecuted,false);
  await call('/finance/compensation/'+commissionId+'/propose',
   withAuth(rootCookie,{feeMinor:100,reason:'Attempt to overwrite agreed specialist terms.'}),409);
  const overview=await call('/finance/overview',{cookie:rootCookie});
  assert.equal(overview.data.totals.executedPayoutMinor,0);
  assert.ok(overview.data.workLogs.some(x=>x.id===logId&&x.status==='approved'));
 });
 let secondCommissionId,qaJudgmentReviewerId,qaJudgmentReviewerCookie,qaDisputeReviewerId,qaDisputeReviewerCookie;
 await assertCheck('A fully booked Specialist cannot be assigned a second academic case',async()=>{
  const specialist=await db.collection('academic_accounts').findOne({email:specialistMail});
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Permitted editing of independently authored academic content.'}));
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:21000,deliverables:'Editorial notes and verified citations for a student-owned manuscript.',
   terms:'Academic editing is limited to student-authored materials and requires independent review.'}));
  const r=await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}));
  secondCommissionId=r.data.commission.id;
  assert.notEqual(secondCommissionId,commissionId);
  const independent=await db.collection('academic_commissions').find({id:{$in:[commissionId,secondCommissionId]}}).toArray();
  assert.equal(independent.length,2);
  assert.equal(new Set(independent.map(x=>x.quoteId)).size,2);
  assert.equal(new Set(independent.map(x=>x.studentId)).size,1);
  assert.equal(await db.collection('academic_billing_records').countDocuments({commissionId:{$in:[commissionId,secondCommissionId]}}),2);
  console.log('SCENARIO WITNESS P07: simultaneous commissions for one Student retain distinct quote and billing identities');
  await call('/evaluation/confirm-synthetic-payment/'+secondCommissionId,withAuth(rootCookie,{}));
  await call('/academic/commissions/'+secondCommissionId+'/assign',
   withAuth(rootCookie,{specialistId:specialist.id}),409);
  const listing=await call('/operations/available-specialists?service=academic-editing',{cookie:rootCookie});
  assert.ok(!listing.data.specialists.some(x=>x.id===specialist.id));
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,1);
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'limited',maxConcurrentCases:0,turnaroundDays:5}},400);
 });
 const upload=async(text)=>call('/academic/commissions/'+commissionId+'/submission',
  withAuth(specialistCookie,{filename:'nursing-editing-feedback.txt',mime:'text/plain',data:Buffer.from(text).toString('base64')}),201);
 await assertCheck('Specialist submits a genuine private academic file to independent QA',async()=>{
  const r=await upload('IPS academic nursing manuscript feedback: improve citation consistency and avoid unsupported methodology claims.');
  academicFileId=r.data.submissionId;assert.ok(r.data.checksum.length===64);
  await call('/academic/files/'+academicFileId,{cookie:studentCookie},403);
  await call('/academic/commissions/'+commissionId+'/quality',withAuth(staffCookie,{decision:'approve',note:'Looks academically correct.'}),403);
 });
 await assertCheck('Specialist withdraws the exact mistaken draft before QA and submits the actual replacement',async()=>{
  const original=academicFileId,c=db.collection('academic_commissions'),f=db.collection('academic_private_files');
  const before=await c.findOne({id:commissionId});
  const endpoint='/academic/commissions/'+commissionId+'/withdraw-draft';
  const body={fileId:original,reason:'Fictional draft was uploaded by mistake; a corrected document follows.',confirmed:true};
  for(const cookie of [studentCookie,rootCookie,managerCookie,staffCookie])await call(endpoint,withAuth(cookie,body),403);
  await call(endpoint,withAuth(specialistCookie,{...body,fileId:'stale-draft'}),409);
  await call(endpoint,withAuth(specialistCookie,body));
  await call(endpoint,withAuth(specialistCookie,body),409);
  const withdrawn=await c.findOne({id:commissionId});
  assert.equal(withdrawn.status,'correction_requested');assert.equal(withdrawn.pendingFileId,undefined);
  assert.equal(withdrawn.revisionCount,before.revisionCount);assert.equal(withdrawn.releasedFileId,before.releasedFileId);
  assert.equal(withdrawn.draftWithdrawalHistory[0].fileId,original);assert.ok(await f.findOne({id:original}));
  await call('/academic/files/'+original,{cookie:studentCookie},403);
  academicFileId=(await upload('Replacement draft for actual IPS QA: verify references and clarify academic paper limitations.')).data.submissionId;
  assert.notEqual(academicFileId,original);
  await call('/academic/commissions/'+commissionId+'/quality',withAuth(rootCookie,{fileId:original,decision:'approve',note:'Stale review of a withdrawn document must be rejected.'}),409);
  console.log('SCENARIO WITNESS W07: owner withdraws mistaken private draft; stale QA denied and scanner-gated replacement enters review');
 });
 await assertCheck('Root QA returns substantive corrections; Specialist resubmits with actual bytes',async()=>{
  const qualityRoute='/academic/commissions/'+commissionId+'/quality';
  const findings=['referencing_style','unverifiable_reference','suspected_fabricated_findings','plagiarism_concern','outside_agreed_scope','document_formatting'];
  const reviewNote='Fictional QA exercise: verify citation style and missing reference details, investigate unsupported findings and attribution concerns without presuming misconduct, remove unagreed analysis and correct formatting.';
  await call(qualityRoute,withAuth(rootCookie,{fileId:academicFileId,decision:'approve',note:reviewNote,findings}),409);
  await call(qualityRoute,withAuth(rootCookie,{fileId:academicFileId,decision:'return_for_correction',note:reviewNote,findings:['invented_category']}),409);
  const q=await call(qualityRoute,withAuth(rootCookie,{fileId:academicFileId,decision:'return_for_correction',note:reviewNote,findings}));
  assert.equal(q.data.commission.status,'correction_requested');
  const flagged=await db.collection('academic_commissions').findOne({id:commissionId});
  const original=await db.collection('academic_private_files').findOne({id:academicFileId});
  assert.deepEqual(flagged.qaOpenFindings.kinds,findings);assert.equal(flagged.qaOpenFindings.lastReviewFileId,academicFileId);
  assert.deepEqual(flagged.qaReviewHistory.at(-1).findings,findings);assert.equal(flagged.qaReviewHistory.at(-1).sha256,original.sha256);
  const privateDraft=(await call('/academic/commissions/'+commissionId,{cookie:studentCookie})).data.commission;
  assert.equal(privateDraft.qaOpenFindings,undefined);assert.equal(privateDraft.qaReviewHistory,undefined);assert.equal(privateDraft.qaNote,undefined);
  const specialistReview=(await call('/academic/commissions/'+commissionId,{cookie:specialistCookie})).data.commission;
  assert.deepEqual(specialistReview.qaReviewHistory.at(-1).findings,findings);
  const judgmentInput={category:'quality_dispute',recordKind:'commission',recordReference:commissionId,documentReference:academicFileId,
   subject:'Contested original QA judgment',message:'The assigned Specialist requests an independent examination of the exact reviewed artifact and original correction reasons.'};
  await call('/support',withAuth(studentCookie,judgmentInput),403);
  const judgment=(await call('/support',withAuth(specialistCookie,judgmentInput),201)).data.ticket;
  assert.equal(judgment.supportContext.disputeMode,'qa_judgment');assert.equal(judgment.supportContext.filedJudgment.note,reviewNote);
  assert.deepEqual(judgment.supportContext.filedJudgment.findings,findings);
  assert.equal(judgment.supportContext.filedFileSha256,original.sha256);
  const disputeRoute='/support/'+judgment.id;
  assert.equal((await call(disputeRoute+'/diagnose',withAuth(specialistCookie,{}))).data.diagnosis.code,'qa_judgment_dispute_routed');
  const judgmentManagerMail=emailFor('qa-judgment-reviewer'),judgmentPassword='QualityJudgment2026!';
  const invitation=await call('/administration/invite',withAuth(rootCookie,{name:'Evaluation Independent QA Judgment Reviewer',email:judgmentManagerMail,department:'quality_assurance'}),201);
  qaJudgmentReviewerId=invitation.data.employee.id;
  qaJudgmentReviewerCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:judgmentManagerMail,token:token(await inbox(judgmentManagerMail,'Your IPS Academic Services department invitation'),'invite'),password:judgmentPassword,confirmPassword:judgmentPassword}})).cookie;
  await call(disputeRoute+'/review-document',{cookie:qaJudgmentReviewerCookie},403);
  await call(disputeRoute+'/assign',withAuth(rootCookie,{assigneeId:vars.ROOT_EMAIL,reason:'Original reviewer must not determine their own disputed judgment.',conflictChecked:true}),403);
  await call(disputeRoute+'/assign',withAuth(rootCookie,{assigneeId:qaJudgmentReviewerId,reason:'Independent QA manager not involved in the disputed original judgment.',conflictChecked:true}));
  await call('/academic/files/'+academicFileId,{cookie:qaJudgmentReviewerCookie},403);
  const evidence=await fetch(url+'/api'+disputeRoute+'/review-document',{headers:{Cookie:qaJudgmentReviewerCookie}});
  assert.equal(evidence.status,200);assert.equal(crypto.createHash('sha256').update(Buffer.from(await evidence.arrayBuffer())).digest('hex'),original.sha256);
  const judgmentOutcome={outcome:'Independent examination preserves the original review and refers the actual document for a fresh authorized QA review.',reviewedFileId:academicFileId,reviewedFileSha256:original.sha256,artifactReviewed:true};
  await call(disputeRoute+'/resolve',withAuth(qaJudgmentReviewerCookie,judgmentOutcome),400);
  const determined=await call(disputeRoute+'/resolve',withAuth(qaJudgmentReviewerCookie,{...judgmentOutcome,judgmentDisposition:'refer_for_fresh_review'}));
  assert.equal(determined.data.ticket.reviewOutcomes.at(-1).judgmentDisposition,'refer_for_fresh_review');
  await call(disputeRoute+'/review-document',{cookie:qaJudgmentReviewerCookie},403);
  const unchangedJudgment=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(unchangedJudgment.status,'correction_requested');assert.equal(unchangedJudgment.pendingFileId,academicFileId);
  assert.deepEqual(unchangedJudgment.qaOpenFindings,flagged.qaOpenFindings);assert.equal(unchangedJudgment.paymentStatus,flagged.paymentStatus);
  await call('/academic/files/'+academicFileId,{cookie:studentCookie},403);
  console.log('SCENARIO WITNESS QA10: exact original contested judgment and private draft routed to independent QA manager; original reviewer denied, actual artifact read, reasoned referral recorded without release or reversal');
  let corrected=await upload('Corrected nursing academic editing notes: citations are consistent and methodological limitations are clearly marked.');
  await call('/academic/commissions/'+commissionId+'/quality',withAuth(rootCookie,{
   fileId:academicFileId,decision:'approve',note:'A stale quality form must not release a replacement document.'}),409);
  await call('/academic/commissions/'+commissionId+'/quality',withAuth(rootCookie,{
   decision:'approve',note:'A missing reviewed file must not authorize delivery.'}),409);
  const qualityEndpoint='/academic/commissions/'+commissionId+'/quality';
  const reviewedId=corrected.data.submissionId;
  const note='Second editorial review confirmed consistency and correct ownership boundaries.';
  await call(qualityEndpoint,withAuth(rootCookie,{fileId:reviewedId,decision:'approve',note}),409);
  await call(qualityEndpoint,withAuth(rootCookie,{fileId:reviewedId,decision:'approve',note,findingsResolved:true,priorReviewFileId:'stale-artifact'}),409);
  const qaResults=await Promise.all([
   request(qualityEndpoint,withAuth(rootCookie,{fileId:reviewedId,decision:'approve',note,findingsResolved:true,priorReviewFileId:academicFileId})),
   request(qualityEndpoint,withAuth(rootCookie,{fileId:reviewedId,decision:'return_for_correction',note:'Concurrent review requests an additional citation clarification before release.'}))]);
  assert.deepEqual(qaResults.map(x=>x.status).sort((a,b)=>a-b),[200,409]);
  let approved=qaResults.find(x=>x.status===200);
  const outcome=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(outcome.status,qaResults[0].status===200?'client_delivery':'correction_requested');
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:commissionId,
   action:{$in:['academic_qa_approve','academic_qa_return_for_correction']},'details.reviewedFileId':reviewedId}),1);
  if(outcome.status==='correction_requested'){
   await call('/academic/files/'+reviewedId,{cookie:studentCookie},403);
   corrected=await upload('Corrected nursing academic editing notes with additional citation clarification.');
   approved=await call(qualityEndpoint,withAuth(rootCookie,{fileId:corrected.data.submissionId,decision:'approve',note,findingsResolved:true,priorReviewFileId:reviewedId}));
  }
  console.log('SCENARIO WITNESS QA14: competing contradictory decisions release or return exactly one reviewed file');
  assert.equal(approved.data.commission.status,'client_delivery');
  assert.equal(approved.data.commission.releasedFileId,corrected.data.submissionId);
  const atomic=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(atomic.releasedFileId,corrected.data.submissionId);
  assert.ok(atomic.releasedFileHistory.includes(corrected.data.submissionId));
  assert.equal(atomic.qaOpenFindings,undefined);
  assert.deepEqual(atomic.qaReviewHistory.at(-1).resolvedFindings,findings);
  assert.deepEqual(atomic.qaReviewHistory.find(r=>r.fileId===academicFileId).findings,findings);
  assert.equal(atomic.qaReviewHistory.at(-1).fileId,atomic.releasedFileId);
  for(const [scenario,kind] of [['QA04','referencing_style'],['QA05','unverifiable_reference'],['QA06','suspected_fabricated_findings'],['QA07','plagiarism_concern'],['QA08','outside_agreed_scope'],['QA09','document_formatting']]){
   assert.ok(atomic.qaReviewHistory.find(r=>r.fileId===academicFileId).findings.includes(kind));
   assert.ok(atomic.qaReviewHistory.at(-1).resolvedFindings.includes(kind));
   console.log('SCENARIO WITNESS '+scenario+': human-reviewed '+kind+' finding bound to original private draft; release blocked until exact corrected artifact and explicit resolution; historical decision retained');
  }
  assert.equal(atomic.milestones.find(x=>x.name==='Academic quality assurance').status,'complete');
  const rejected=await fetch(url+'/api/academic/files/'+academicFileId,{headers:{Cookie:studentCookie}});
  assert.equal(rejected.status,403,'Student must never download the QA-rejected academic draft');
  const released=await fetch(url+'/api/academic/files/'+corrected.data.submissionId,{headers:{Cookie:studentCookie}});
  assert.equal(released.status,200);assert.ok((await released.text()).startsWith('Corrected nursing'));
 });
 await assertCheck('IPS withdraws exactly one mistaken delivery and releases a newly reviewed replacement without consuming a client revision',async()=>{
  const c=db.collection('academic_commissions'),files=db.collection('academic_private_files');
  const original=await c.findOne({id:commissionId});
  const fileId=original.releasedFileId;
  const endpoint='/academic/commissions/'+commissionId+'/recall-delivery';
  const studentDecision='/academic/commissions/'+commissionId+'/student-decision';
  const note='Fictional quality incident: withdraw the wrong document and obtain a fresh independent review.';
  const body={fileId,reason:note,confirmed:true};
  for(const cookie of [studentCookie,specialistCookie,managerCookie,staffCookie])await call(endpoint,withAuth(cookie,body),403);
  await call(endpoint,withAuth(rootCookie,{...body,confirmed:false}),400);
  await call(endpoint,withAuth(rootCookie,{...body,fileId:'stale-delivery-id'}),409);
  await call('/academic/files/'+fileId,{cookie:studentCookie});
  const {establishSupportContext,disputedQualityArtifact}=await import('../src/support-context.mjs');
  const student={id:original.studentId,role:'student'};
  const disputeInput={recordKind:'commission',recordReference:commissionId,documentReference:fileId};
  const supportDb={projects:c,files};
  const dispute=await establishSupportContext(supportDb,'quality_dispute',disputeInput,student);
  assert.equal(dispute.fileId,fileId);
  const attempts=await Promise.all([request(endpoint,withAuth(rootCookie,body)),request(endpoint,withAuth(rootCookie,body))]);
  assert.deepEqual(attempts.map(x=>x.status).sort((a,b)=>a-b),[200,409]);
  const withdrawn=await c.findOne({id:commissionId});
  assert.equal(withdrawn.status,'correction_requested');assert.equal(withdrawn.releasedFileId,undefined);
  assert.equal(withdrawn.pendingFileId,undefined);assert.equal(withdrawn.revisionCount,original.revisionCount);
  assert.equal(withdrawn.paymentStatus,original.paymentStatus);assert.equal(withdrawn.assignmentVersion,original.assignmentVersion);
  assert.equal(withdrawn.deliveryRecallHistory.length,1);assert.equal(withdrawn.deliveryRecallHistory[0].fileId,fileId);
  assert.deepEqual(withdrawn.qaReviewHistory,original.qaReviewHistory);
  assert.equal(await establishSupportContext(supportDb,'quality_dispute',disputeInput,student),false);
  assert.equal((await disputedQualityArtifact(supportDb,{supportContext:dispute,ownerId:student.id,ownerRole:'student'},withdrawn)).id,fileId);
  assert.equal(await disputedQualityArtifact(supportDb,{supportContext:dispute,ownerId:'another-student',ownerRole:'student'},withdrawn),null);
  assert.ok(await files.findOne({id:fileId,commissionId}),'retain the withdrawn bytes for authorized investigation');
  await call('/academic/files/'+fileId,{cookie:studentCookie},403);
  for(const path of ['/academic/commissions/'+commissionId+'/files','/operations/'+commissionId+'/files']){
   const list=await call(path,{cookie:studentCookie});assert.ok(!list.data.files.some(f=>f.id===fileId));
  }
  await call(studentDecision,withAuth(studentCookie,{fileId,decision:'accept'}),409);
  const studentView=await call('/academic/commissions/'+commissionId,{cookie:studentCookie});
  assert.ok(studentView.data.commission.lastDeliveryRecallAt);
  assert.ok(!JSON.stringify(studentView.data).includes(note),'private recall reason must not be disclosed');
  const replacement=await upload('Independent review of the corrected fictional nursing academic support delivery.');
  const replacementId=replacement.data.submissionId,qa='/academic/commissions/'+commissionId+'/quality';
  await call('/academic/files/'+replacementId,{cookie:studentCookie},403);
  await call(qa,withAuth(rootCookie,{fileId,decision:'approve',note:'Stale QA cannot reinstate the recalled file.'}),409);
  await call(qa,withAuth(rootCookie,{fileId:replacementId,decision:'approve',note:'Independent QA confirmed the replacement is the correct document.'}));
  await call('/academic/files/'+replacementId,{cookie:studentCookie});
  await call('/academic/files/'+fileId,{cookie:studentCookie},403);
  await call(endpoint,withAuth(rootCookie,body),409);
  console.log('SCENARIO WITNESS D05: active wrong-delivery recall, private authorized retention, no revision consumed and new QA-bound release');
 });
 await assertCheck('Student requests revision; Specialist returns final file; Root QA approves; student accepts',async()=>{
  const initialDelivery=(await db.collection('academic_commissions').findOne({id:commissionId})).releasedFileId;
  await call('/academic/commissions/'+commissionId+'/student-decision',withAuth(studentCookie,{
   fileId:initialDelivery,decision:'request_revision',note:'Please clarify the editorial explanation of qualitative sampling limitations.'}));
  const duringRevision=await call('/academic/commissions/'+commissionId+'/files',{cookie:studentCookie});
  assert.equal(duringRevision.data.files.length,1,'Retain already approved delivery during a revision');
  await call('/academic/files/'+duringRevision.data.files[0].id,{cookie:studentCookie});
  await call('/academic/files/'+academicFileId,{cookie:studentCookie},403);
  const doc=await upload('Final corrected academic editing feedback: nursing literature citations checked and qualitative sampling limitations explained.');
  await call('/academic/commissions/'+commissionId+'/quality',withAuth(rootCookie,{fileId:doc.data.submissionId,decision:'approve',
   note:'IPS independent academic QA confirms corrected feedback and appropriate client release.'}));
  const exhausted=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(exhausted.revisionCount,exhausted.revisionAllowance);
  const excess=await call('/academic/commissions/'+commissionId+'/student-decision',withAuth(studentCookie,{
   fileId:doc.data.submissionId,decision:'request_revision',note:'An additional revision beyond the agreed written allowance.'}),409);
  assert.match(excess.data.error,/revision allowance is exhausted/);
  const stillDelivered=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(stillDelivered.status,'client_delivery');
  assert.equal(stillDelivered.revisionCount,exhausted.revisionCount);
  console.log('SCENARIO WITNESS D08: exhausted written revision allowance cannot open extra work');
  await call('/academic/commissions/'+commissionId+'/student-decision',withAuth(studentCookie,{fileId:initialDelivery,decision:'accept'}),409);
  await call('/academic/commissions/'+commissionId+'/student-decision',withAuth(studentCookie,{decision:'accept'}),409);
  const final=await call('/academic/commissions/'+commissionId+'/student-decision',withAuth(studentCookie,{fileId:doc.data.submissionId,decision:'accept'}));
  assert.equal(final.data.commission.status,'completed');
  const finalFiles=await call('/academic/commissions/'+commissionId+'/files',{cookie:studentCookie});
  assert.equal(finalFiles.data.files.length,2,'Student should retain both independently QA-approved delivery versions');
  assert.ok(finalFiles.data.files.some(x=>x.id===doc.data.submissionId));
  assert.ok(!finalFiles.data.files.some(x=>x.id===academicFileId),
   'QA-rejected drafts must never be included in the Student version history');
  const previousApproved=finalFiles.data.files.find(x=>x.id!==doc.data.submissionId);
  const historicalDownload=await call('/academic/files/'+previousApproved.id,{cookie:studentCookie});
  assert.equal(historicalDownload.status,200,'Previously approved feedback must remain recoverable');
  const rejectedDraft=await call('/academic/files/'+academicFileId,{cookie:studentCookie},403);
  assert.ok(rejectedDraft);
  assert.ok(await db.collection('academic_private_files').countDocuments({commissionId})>=3,
   'Academic correction versions should be retained for IPS governance');
  const stages=Object.fromEntries(final.data.commission.milestones.map(m=>[m.name,m.status]));
  assert.equal(stages['Commission/payment verification'],'synthetic_test_only');
  assert.equal(stages['Specialist assignment'],'complete');
  assert.equal(stages['Academic quality assurance'],'complete');
  assert.equal(stages['Secure final delivery'],'complete');
  const file=await fetch(url+'/api/academic/files/'+doc.data.submissionId,{headers:{Cookie:studentCookie}});
  assert.equal(file.status,200);assert.equal(file.headers.get('x-content-sha256'),doc.data.checksum);
 });
 await assertCheck('Centralized company relay prevents uncontrolled student–Specialist messaging',async()=>{
  await call('/academic/commissions/'+commissionId+'/messages',withAuth(studentCookie,{body:'Please coordinate my feedback with the academic editor.'}),201);
  const specialist=await call('/academic/commissions/'+commissionId+'/messages',{cookie:specialistCookie});
  assert.ok(!specialist.data.messages.some(x=>x.body.includes('coordinate my feedback')));
  const student=await call('/academic/commissions/'+commissionId+'/messages',{cookie:studentCookie});
  assert.ok(student.data.messages.some(x=>x.body.includes('coordinate my feedback')));
  await call('/academic/commissions/'+commissionId+'/messages',withAuth(rootCookie,{
   body:'IPS has completed quality review and shared the approved delivery.',audience:'shared'}),201);
  const shared=await call('/academic/commissions/'+commissionId+'/messages',{cookie:specialistCookie});
  assert.ok(shared.data.messages.some(x=>x.body.includes('completed quality review')));
 });
 await assertCheck('Separate client identities cannot inspect each other’s academic files and correspondence',async()=>{
  const otherMail=emailFor('other-student');
  await call('/auth/register',{method:'POST',body:{role:'student',email:otherMail,
   username:'SecondScholar'+random(),password:'OtherAcademic2026!',confirmPassword:'OtherAcademic2026!',privacyConsent:true}},202);
  const vt=token(await inbox(otherMail,'Confirm your IPS Academic Services email'),'verify');
  otherCookie=(await call('/auth/verify',{method:'POST',body:{email:otherMail,token:vt}})).cookie;
  await call('/academic/commissions/'+commissionId,{cookie:otherCookie},403);
  await call('/academic/commissions/'+commissionId+'/messages',{cookie:otherCookie},403);
  await call('/academic/files/'+academicFileId,{cookie:otherCookie},403);
  await call('/academic/quotes',{cookie:otherCookie});
 });
 await assertCheck('Additional scope and returning engagements obtain separate written approval without changing existing jobs',async()=>{
  for(const [priorId,kind,witness] of [[secondCommissionId,'additional_scope','W13'],[commissionId,'returning_engagement','D14']]){
   const projects=db.collection('academic_commissions'),before=await projects.findOne({id:priorId});
   assert.ok(before);
   const request={...brief(),subject:'Fictional separate '+kind,priorCommissionId:priorId};
   await call('/academic/quotes',withAuth(otherCookie,request),403);
   await call('/academic/quotes',withAuth(studentCookie,{...request,priorCommissionId:{id:priorId}}),400);
   const q=(await call('/academic/quotes',withAuth(studentCookie,request),201)).data.quote;
   assert.equal(q.priorCommissionId,priorId);assert.equal(q.engagementType,kind);
   await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}),409);
   await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{decision:'approved',note:'Review separate permissible editing instructions and scope.'}));
   await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{priceMinor:31500,deliverables:'Separate comments on independently authored student text.',terms:'Separate written scope; no amendment to previous obligations.'}));
   await call('/academic/quotes/'+q.id+'/decision',withAuth(otherCookie,{decision:'accept',offerVersion:1}),409);
   const accepted=(await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}))).data.commission;
   assert.notEqual(accepted.id,priorId);assert.equal(accepted.priorCommissionId,priorId);
   assert.equal(accepted.engagementType,kind);assert.equal(accepted.paymentStatus,'not_collected');
   assert.equal(accepted.status,'awaiting_payment_integration');
   const replay=(await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}))).data;
   assert.equal(replay.commission.id,accepted.id);assert.equal(replay.duplicate,true);
   const after=await projects.findOne({id:priorId});
   for(const k of ['priceMinor','acceptedTerms','deadline','paymentStatus','status','specialistId','revisionCount','quoteId','acceptedOfferVersion','deliverables'])assert.deepEqual(after[k],before[k],'Existing '+k+' must not change');
   assert.equal(await db.collection('academic_billing_records').countDocuments({commissionId:accepted.id}),1);
   await call('/academic/commissions/'+accepted.id+'/withdraw',withAuth(studentCookie,{reason:'Isolated qualification completed; no further service required.'}));
   console.log('SCENARIO WITNESS '+witness+': '+kind+' independently reviewed and accepted; original contract and payment unchanged; distinct unpaid commission and idempotent billing');
  }
 });
 await assertCheck('Client Relations staff records, answers and resolves written academic support cases',async()=>{
  const r=await call('/support',withAuth(studentCookie,{
   subject:'Nursing editing document',message:'Please clarify which reference corrections were included in my academic editing delivery.'}),201);
  const id=r.data.ticket.id;
  // A first authorized reply also claims an unowned ticket; no extra form.
  const first=await call('/support/'+id+'/reply',withAuth(staffCookie,{
   message:'IPS has logged the reference-format explanation for your review.'}));
  assert.equal(first.data.claimedAutomatically,true);
  const staff=(await db.collection('academic_accounts').findOne({email:staffMail}));
  const claimed=await db.collection('academic_support_cases').findOne({id});
  assert.equal(claimed.assignedTo,staff.id);
  assert.equal(claimed.ownershipHistory.length,1);
  await call('/support/'+id+'/claim',withAuth(managerCookie,{}),409);
  const all=await call('/support',{cookie:studentCookie});
  assert.ok(all.data.tickets.some(t=>t.id===id&&t.replies.length===2));
  await call('/support/'+id+'/resolve',withAuth(studentCookie,{}));
  await call('/support/'+id+'/reply',withAuth(staffCookie,{message:'Should not be appended.'}),409);
  await call('/support/'+id+'/reopen',withAuth(otherCookie,{
   reason:'Please let me see someone else’s private support history.'}),403);
  await call('/support/'+id+'/reopen',withAuth(staffCookie,{
   reason:'The company did not authorize me to reopen this ticket.'}),403);
  const reopened=await call('/support/'+id+'/reopen',withAuth(studentCookie,{
   reason:'I still require a detailed explanation of the referencing corrections.'}));
  assert.equal(reopened.data.ticket.status,'open');
  assert.equal(reopened.data.ticket.reopenCount,1);
  assert.ok(reopened.data.ticket.replies.at(-1).message.includes('Reopening request'));
  await call('/support/'+id+'/reopen',withAuth(studentCookie,{
   reason:'This second request should not count twice.'}),409);
  assert.equal((await db.collection('academic_support_cases').findOne({id}))
   .reopeningHistory.length,1);
  await call('/support/'+id+'/reply',withAuth(staffCookie,{
   message:'IPS has reviewed your reopened issue and will send the remaining clarification.'}));
  await call('/support/'+id+'/resolve',withAuth(studentCookie,{}));
 });
 await assertCheck('Confidential complaint escalates the same record; implicated staff cannot view, assign, reply or resolve',async()=>{
  const governanceMail=emailFor('independent-review-manager'),password='GovernanceAcademic2026!';
  const invited=await call('/administration/invite',withAuth(rootCookie,{name:'Evaluation Independent Governance Reviewer',email:governanceMail,department:'governance'}),201);
  const reviewerId=invited.data.employee.id;
  const reviewerCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:governanceMail,token:token(await inbox(governanceMail,'Your IPS Academic Services department invitation'),'invite'),password,confirmPassword:password}})).cookie;
  const created=await call('/support',withAuth(studentCookie,{subject:'Confidential escalation fictional support issue',message:'Please explain the original academic support interaction and preserve the private conversation.'}),201);
  const id=created.data.ticket.id,staff=await db.collection('academic_accounts').findOne({email:staffMail});
  await call('/support/'+id+'/reply',withAuth(staffCookie,{message:'Original fictional response retained as evidence.'}));
  await call('/support/'+id+'/resolve',withAuth(studentCookie,{}));
  await call('/support/'+id+'/escalate',withAuth(otherCookie,{category:'employee_conduct',reason:'An unrelated person cannot request an investigation into another case.'}),403);
  const escalated=await call('/support/'+id+'/escalate',withAuth(studentCookie,{category:'employee_conduct',reason:'Please independently review the previous employee response and preserve the original conversation.'}));
  assert.equal(escalated.data.ticket.id,id);assert.equal(escalated.data.ticket.status,'open');assert.equal(escalated.data.ticket.assignedTo,'');
  const store=db.collection('academic_support_cases'),current=await store.findOne({id});
  assert.ok(current.independentReview.excludedActorIds.includes(staff.id));assert.equal(current.escalationHistory[0].priorStatus,'closed');
  assert.equal(current.replies.length,3);
  assert.equal((await store.countDocuments({id})),1);
  for(const cookie of [staffCookie,managerCookie,otherCookie,reviewerCookie]){
   assert.ok(!(await call('/support',{cookie})).data.tickets.some(t=>t.id===id));
   assert.ok(!(await call('/operations/inbox?search='+encodeURIComponent(id),{cookie})).data.inbox.some(x=>x.type==='support'&&x.id===id),'Confidential case must not appear in unauthorized inbox');
   await call('/support/'+id+'/reply',withAuth(cookie,{message:'Unauthorized complaint response.'}),403);
   await call('/support/'+id+'/resolve',withAuth(cookie,{outcome:'Unauthorized conclusion.'}),403);
  }
  await call('/support/'+id+'/claim',withAuth(staffCookie,{}),409);
  await call('/support/'+id+'/assign',withAuth(managerCookie,{assigneeId:staff.id}),403);
  await call('/support/'+id+'/assign',withAuth(rootCookie,{assigneeId:staff.id,reason:'The previous employee cannot independently investigate.',conflictChecked:true}),403);
  await call('/support/'+id+'/assign',withAuth(rootCookie,{assigneeId:reviewerId,reason:'An assessment of independent reviewer allocation.'}),400);
  await call('/support/'+id+'/assign',withAuth(rootCookie,{assigneeId:reviewerId,reason:'The named implicated employee must not investigate.',conflictChecked:true,implicatedActorId:reviewerId}),403);
  await call('/support/'+id+'/assign',withAuth(rootCookie,{assigneeId:reviewerId,reason:'Independent Governance manager not involved in the original interaction; conflict checked.',conflictChecked:true,implicatedActorId:staff.id}));
  assert.ok((await call('/support',{cookie:reviewerCookie})).data.tickets.some(t=>t.id===id));
  const ownerProjection=(await call('/support/'+id,{cookie:studentCookie})).data.ticket;
  assert.ok(!JSON.stringify(ownerProjection).includes('Independent Governance manager not involved in the original interaction; conflict checked.'));
  assert.equal(ownerProjection.independentReview.excludedActorIds,undefined);
  assert.ok((await call('/support/'+id,{cookie:reviewerCookie})).data.ticket.independentReview.assignmentReason.includes('conflict checked'));
  await call('/support/'+id,{cookie:staffCookie},404);
  await call('/support/'+id+'/resolve',withAuth(studentCookie,{outcome:'Complainant cannot determine the investigation.'}),403);
  await call('/support/'+id+'/resolve',withAuth(reviewerCookie,{}),400);
  await call('/support/'+id+'/reply',withAuth(reviewerCookie,{message:'The original written exchange is under independent review.'}));
  await call('/support/'+id+'/resolve',withAuth(reviewerCookie,{outcome:'Reviewed the fictional exchange; provide a written explanation and preserve the underlying records. No misconduct finding is presumed.'}));
  const closed=await store.findOne({id});assert.equal(closed.closedBy,reviewerId);assert.equal(closed.reviewOutcomes.length,1);
  const reopened=await call('/support/'+id+'/reopen',withAuth(studentCookie,{reason:'Additional fictional information requires the same independent reviewer.'}));
  assert.equal(reopened.data.ticket.id,id);assert.equal(reopened.data.ticket.assignedTo,reviewerId);
  assert.equal((await store.findOne({id})).reviewOutcomes.length,1);
  const direct=await call('/support',withAuth(specialistCookie,{category:'confidentiality',subject:'Confidential Specialist concern',message:'Fictional Specialist reports a possible inappropriate disclosure for independent assessment.'}),201);
  assert.ok(direct.data.ticket.independentReview);assert.equal(direct.data.ticket.priority,'high');
  assert.ok(!(await call('/support',{cookie:staffCookie})).data.tickets.some(t=>t.id===direct.data.ticket.id));
  const employee=await call('/support',withAuth(staffCookie,{category:'specialist_conduct',subject:'Confidential employee concern',message:'Fictional employee reports a Specialist conduct concern for independent assessment.'}),201);
  assert.ok(employee.data.ticket.independentReview);await call('/support/'+employee.data.ticket.id+'/resolve',withAuth(staffCookie,{}),403);
  console.log('SCENARIO WITNESS U06 U07 U08 U17: confidential complaint route, independent allocation, conflict exclusion, prior evidence and outcome preserved across escalation/reopen; separate Specialist and employee reports');
 });
 await assertCheck('Student authorship concern preserves the precise released document and leads to independent attribution review',async()=>{
  const job=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(job.status,'completed');
  const file=await db.collection('academic_private_files').findOne({id:job.releasedFileId,commissionId:job.id});
  const input={category:'authorship_dispute',recordKind:'commission',recordReference:job.id,documentReference:file.id,
   subject:'Fictional research authorship concern',message:'Please review the author attribution on this exact released document; I am preserving the original work unchanged.'};
  await call('/support',withAuth(otherCookie,input),403);
  await call('/support',withAuth(specialistCookie,input),403);
  await call('/support',withAuth(studentCookie,{...input,documentReference:academicFileId}),403);
  const filed=(await call('/support',withAuth(studentCookie,input),201)).data.ticket;
  assert.equal(filed.supportContext.fileId,file.id);assert.equal(filed.supportContext.filedFileSha256,file.sha256);
  const path='/support/'+filed.id;
  const diagnosis=await call(path+'/diagnose',withAuth(studentCookie,{}));
  assert.equal(diagnosis.data.diagnosis.code,'authorship_dispute_routed');
  const reviewer={id:'EMP-D18-'+random()};
  const reviewAt=new Date();
  await db.collection('academic_accounts').insertOne({id:reviewer.id,email:emailFor('attribution-governance'),
   role:'manager',name:'Fictional Independent Attribution Reviewer',department:'governance',status:'active',
   verified:true,sessionVersion:1,createdAt:reviewAt,updatedAt:reviewAt,synthetic:true});
  const cookie='ips_academic_session='+createSecurity(vars,{sandbox:true}).issue({role:'manager',id:reviewer.id,version:1});
  assert.equal((await call('/session',{cookie})).data.account.id,reviewer.id);
  await call(path+'/review-document',{cookie},403);
  await call(path,{cookie:managerCookie},404);
  await call(path+'/assign',withAuth(rootCookie,{assigneeId:vars.ROOT_EMAIL,
   reason:'The original academic participant cannot issue an independent attribution determination.',conflictChecked:true}),403);
  await call(path+'/assign',withAuth(rootCookie,{assigneeId:reviewer.id,
   reason:'This independent Governance reviewer had no part in the original assignment or release.',conflictChecked:true}));
  await browserCase?.authorshipProof({origin:url,student:studentCookie,commissionId:job.id,fileId:file.id,reviewer:cookie,disputeId:filed.id});
  await call('/academic/files/'+file.id,{cookie},403);
  const body={outcome:'The exact artifact was preserved. The evidence is insufficient to determine authorship; preserve contributor records and request authorized clarification.',
   authorshipDisposition:'insufficient_evidence',reviewedFileId:file.id,reviewedFileSha256:file.sha256,artifactReviewed:true};
  await call(path+'/resolve',withAuth(cookie,body),409);
  await call(path+'/review-document',{cookie:staffCookie},403);
  const attachment=await fetch(url+'/api'+path+'/review-document',{headers:{Cookie:cookie}});
  assert.equal(attachment.status,200);assert.equal(attachment.headers.get('x-content-sha256'),file.sha256);
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await attachment.arrayBuffer())).digest('hex'),file.sha256);
  await call(path+'/resolve',withAuth(cookie,{...body,authorshipDisposition:''}),400);
  const closed=(await call(path+'/resolve',withAuth(cookie,body))).data.ticket;
  assert.equal(closed.reviewOutcomes.at(-1).authorshipDisposition,'insufficient_evidence');
  assert.equal(closed.reviewOutcomes.at(-1).reviewedFileSha256,file.sha256);
  const student=(await call(path,{cookie:studentCookie})).data.ticket;
  assert.equal(student.status,'closed');assert.ok(student.replies.at(-1).message.includes(body.outcome));
  await call(path+'/review-document',{cookie},403);
  const after=await db.collection('academic_commissions').findOne({id:job.id});
  assert.equal(after.status,job.status);assert.equal(after.releasedFileId,job.releasedFileId);
  assert.equal(after.paymentStatus,job.paymentStatus);
  assert.equal((await db.collection('academic_private_files').findOne({id:file.id})).sha256,file.sha256);
  console.log('SCENARIO WITNESS D18: exact private released document, unrelated actors and original reviewer denied, separate Governance review by digest, reasoned result read by Student, original delivery and payment unchanged.');
 });
 await assertCheck('Independent QA dispute routes the exact completed release and excludes the original reviewer; suspected fraud preserves the actual written evidence',async()=>{
  const job=await db.collection('academic_commissions').findOne({id:commissionId});
  assert.equal(job.status,'completed');assert.ok(job.releasedFileId);
  const artifact=await db.collection('academic_private_files').findOne({id:job.releasedFileId,commissionId:job.id});
  const input={category:'quality_dispute',recordKind:'commission',recordReference:job.id,documentReference:artifact.id,subject:'Disputed academic delivery quality',message:'Please independently review the exact released academic feedback for this completed case.'};
  await call('/support',withAuth(otherCookie,input),403);
  await call('/support',withAuth(studentCookie,{...input,documentReference:academicFileId}),403);
  const dispute=(await call('/support',withAuth(studentCookie,input),201)).data.ticket;
  const path='/support/'+dispute.id;
  assert.equal(dispute.supportContext.filedFileSha256,artifact.sha256);assert.ok(dispute.independentReview);
  assert.equal((await call(path+'/diagnose',withAuth(studentCookie,{}))).data.diagnosis.code,'quality_dispute_routed');
  await call(path+'/assign',withAuth(rootCookie,{assigneeId:vars.ROOT_EMAIL,reason:'The original reviewer must not decide the disputed release.',conflictChecked:true}),403);
  const qaMail=emailFor('independent-qa-dispute-manager'),password='QualityAcademic2026!';
  const invite=await call('/administration/invite',withAuth(rootCookie,{name:'Evaluation Independent Quality Dispute Reviewer',email:qaMail,department:'quality_assurance'}),201);
  const qaId=invite.data.employee.id;qaDisputeReviewerId=qaId;
  const qaCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:qaMail,token:token(await inbox(qaMail,'Your IPS Academic Services department invitation'),'invite'),password,confirmPassword:password}})).cookie;
  qaDisputeReviewerCookie=qaCookie;
  await call(path+'/review-document',{cookie:qaCookie},403);
  await call(path+'/assign',withAuth(rootCookie,{assigneeId:qaId,reason:'This independent QA manager had no involvement in the original reviewed artifact.',conflictChecked:true}));
  const reviewer=(await call(path,{cookie:qaCookie})).data.ticket;assert.equal(reviewer.assignedTo,qaId);
  await call('/academic/commissions/'+job.id,{cookie:qaCookie},403);
  await call('/academic/files/'+artifact.id,{cookie:qaCookie},403);
  await call(path+'/resolve',withAuth(qaCookie,{outcome:'Independent reviewer must inspect the exact released artifact first.'}),409);
  const download=await fetch(url+'/api'+path+'/review-document',{headers:{Cookie:qaCookie}});
  assert.equal(download.status,200);assert.equal(crypto.createHash('sha256').update(Buffer.from(await download.arrayBuffer())).digest('hex'),artifact.sha256);
  await call(path+'/review-document',{cookie:otherCookie},403);
  await call(path+'/resolve',withAuth(qaCookie,{outcome:'Reviewer must confirm the exact document instead of relying on a download authorization.'}),409);
  await call(path+'/resolve',withAuth(qaCookie,{outcome:'The actual disputed academic feedback was examined independently; any further work requires the existing authorized review of the agreed scope.',reviewedFileId:artifact.id,reviewedFileSha256:'0'.repeat(64),artifactReviewed:true}),409);
  await call(path+'/resolve',withAuth(qaCookie,{outcome:'The actual disputed academic feedback was examined independently; any further work requires the existing authorized review of the agreed scope.',reviewedFileId:artifact.id,reviewedFileSha256:artifact.sha256,artifactReviewed:true}));
  await call(path+'/review-document',{cookie:qaCookie},403);
  const unchanged=await db.collection('academic_commissions').findOne({id:job.id});
  assert.equal(unchanged.status,job.status);assert.equal(unchanged.revisionCount,job.revisionCount);assert.equal(unchanged.releasedFileId,job.releasedFileId);assert.equal(unchanged.paymentStatus,job.paymentStatus);
  console.log('SCENARIO WITNESS U11: exact historical release routed to unimplicated QA, original reviewer and unrelated users denied, narrow document read, reasoned outcome, commission unchanged');
  const allegation='Fictional reporter requests preservation of a suspected misrepresentation in written correspondence.';
  const fraudInput={category:'suspected_fraud',recordKind:'commission',recordReference:job.id,documentReference:artifact.id,subject:'Suspected conduct evidence',message:allegation};
  await call('/support',withAuth(otherCookie,fraudInput),403);
  await call('/support',withAuth(studentCookie,{...fraudInput,documentReference:academicFileId}),403);
  const made=(await call('/support',withAuth(studentCookie,fraudInput),201)).data.ticket;
  assert.ok(made.evidencePreserved?.sha256);assert.equal(made.fraudPreservation,undefined);
  const support=db.collection('academic_support_cases'),original=await support.findOne({id:made.id});
  assert.equal(original.fraudPreservation.finding,'not_determined');assert.equal(original.fraudPreservation.payload.originalReport.message,allegation);
  assert.equal(original.fraudPreservation.payload.linkedRecord.filedRecord.status,job.status);
  assert.equal(original.fraudPreservation.payload.linkedRecord.evidenceFile.sha256,artifact.sha256);
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(original.fraudPreservation.payload)).digest('hex'),original.fraudPreservation.sha256);
  await call('/support/'+made.id+'/reply',withAuth(studentCookie,{message:'Fictional supplemental information for the investigator.'}));
  const later=await support.findOne({id:made.id});assert.deepEqual(later.fraudPreservation,original.fraudPreservation);assert.equal(later.replies.length,2);
  await call('/support/'+made.id,{cookie:staffCookie},404);
  await call('/support/'+made.id+'/resolve',withAuth(studentCookie,{outcome:'Complainant cannot determine the allegation.'}),403);
  console.log('SCENARIO WITNESS U12: original suspected-fraud report and captured transcript digest retained privately across later information; no allegation finding or unauthorized closure');
 });
 await assertCheck('Record-linked support checks real assignment access and the exact quotation lifecycle without granting new permissions or altering terms',async()=>{
  const make=(cookie,category,kind,reference)=>call('/support',withAuth(cookie,{category,recordKind:kind,recordReference:reference,
   subject:'Linked academic support '+category,message:'Please check the real academic record associated with this verified account.'}),201);
  const job=(await db.collection('academic_commissions').findOne({id:commissionId}));
  assert.ok(job?.specialistId);
  const assignment=(await make(specialistCookie,'assignment_access','commission',job.id)).data.ticket;
  const endpoint=t=>'/support/'+t.id+'/diagnose';
  await call(endpoint(assignment),withAuth(otherCookie,{}),403);
  await call(endpoint(assignment),withAuth(staffCookie,{}),403);
  assert.equal((await call('/support/'+assignment.id,{cookie:specialistCookie})).data.ticket.id,assignment.id);
  await call('/support/'+assignment.id,{cookie:otherCookie},404);
  const oldSupportDate=new Date(Date.now()-365*86400000);
  await db.collection('academic_support_cases').updateOne({id:assignment.id},{$set:{updatedAt:oldSupportDate}});
  assert.equal((await call('/support/'+assignment.id,{cookie:specialistCookie})).data.ticket.id,assignment.id);
  const confirmed=await call(endpoint(assignment),withAuth(specialistCookie,{}));
  assert.equal(confirmed.data.diagnosis.code,'assignment_access_confirmed');assert.equal(confirmed.data.accessChanged,false);
  await call('/academic/commissions/'+job.id,{cookie:specialistCookie});
  await call('/support/'+assignment.id+'/claim',withAuth(staffCookie,{}));
  assert.equal((await call(endpoint(assignment),withAuth(staffCookie,{}))).data.diagnosis.code,'assignment_access_confirmed');
  // Simulate a real ownership withdrawal on a disposable case; do not grant the
  // former Specialist access merely because a historical support ticket exists.
  const projects=db.collection('academic_commissions');
  const currentSpecialist=job.specialistId;
  try{
   await projects.updateOne({id:job.id},{$set:{specialistId:''},$push:{assignmentHistory:{specialistId:currentSpecialist,decision:'accepted',version:99999,at:new Date()}}});
   assert.equal((await call(endpoint(assignment),withAuth(specialistCookie,{}))).data.diagnosis.code,'assignment_no_longer_current');
   await call('/academic/commissions/'+job.id,{cookie:specialistCookie},403);
  }finally{await projects.updateOne({id:job.id},{$set:{specialistId:currentSpecialist},$pull:{assignmentHistory:{version:99999}}})}
  await call('/academic/commissions/'+job.id,{cookie:specialistCookie});
  console.log('SCENARIO WITNESS U02: accepted Specialist record and actual access verified; revoked assignment remains denied despite historical support; authorized restoration fixture readback');
  const quote=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  const qrows=db.collection('academic_quotations');
  await call('/support',withAuth(otherCookie,{category:'quotation_delay',recordKind:'quote',recordReference:quote.id,subject:'Unauthorized academic enquiry support',message:'An unrelated account must not establish a reference to this enquiry.'}),403);
  await call('/support',withAuth(studentCookie,{category:'quotation_delay',recordKind:'constructor',recordReference:quote.id,subject:'Malformed academic enquiry support',message:'Prototype-shaped input must not crash or grant access.'}),403);
  await qrows.updateOne({id:quote.id},{$set:{scopeReviewRequestedAt:new Date(Date.now()-11*60000)}});
  const delay=(await make(studentCookie,'quotation_delay','quote',quote.id)).data.ticket;
  assert.equal((await call(endpoint(delay),withAuth(studentCookie,{}))).data.diagnosis.code,'quotation_review_overdue');
  assert.equal((await qrows.findOne({id:quote.id})).status,'received');
  await call('/academic/quotes/'+quote.id+'/scope',withAuth(rootCookie,{decision:'approved',note:'Reviewed permitted academic editing of independently authored student content.'}));
  assert.equal((await call(endpoint(delay),withAuth(studentCookie,{}))).data.diagnosis.code,'quotation_progressed');
  await call('/academic/quotes/'+quote.id+'/offer',withAuth(rootCookie,{priceMinor:42000,deliverables:'Permitted academic editing and reference-format guidance.',terms:'The Student remains the author and may review the written scope and price.'}));
  const dispute=(await make(studentCookie,'quotation_dispute','quote',quote.id)).data.ticket;
  assert.equal(dispute.supportContext.filedOfferVersion,1);
  assert.equal((await call(endpoint(dispute),withAuth(studentCookie,{}))).data.diagnosis.code,'quotation_version_confirmed');
  await call('/academic/quotes/'+quote.id+'/revise-offer',withAuth(rootCookie,{offerVersion:1,priceMinor:43000,deliverables:'Revised academic editing and reference-format guidance.',terms:'Permitted editing of independent academic work with written scope and price.',reason:'The original academic quotation requires a documented correction.'}));
  const latest=await call(endpoint(dispute),withAuth(studentCookie,{}));
  assert.equal(latest.data.diagnosis.code,'quotation_version_changed');assert.equal(latest.data.diagnosis.offerVersion,2);
  assert.equal(latest.data.ticket.supportContext.filedOfferVersion,1);assert.equal(latest.data.contractChanged,false);
  assert.equal((await qrows.findOne({id:quote.id})).priceMinor,43000);
  console.log('SCENARIO WITNESS U05 U10: slow quotation diagnosed against actual intake age; original disputed offer version retained through authorized revised quotation without unauthorized changes');
  // Historical identifiers need not match today's generated random format.
  // Age and list-cap fixtures are disposable; the original quotation is retained.
  const legacyId='IPS-Q-LEGACY-'+random(),historical=new Date(Date.now()-366*86400000),newerIds=[];
  const oldQuote={...(await qrows.findOne({id:quote.id})),id:legacyId,createdAt:historical,updatedAt:historical};
  delete oldQuote._id;delete oldQuote.intakeRetryKey;delete oldQuote.intakeRetryPayload;
  for(let i=0;i<101;i++)newerIds.push('IPS-Q-HISTORY-PAGE-'+random());
  try{
   await qrows.insertOne(oldQuote);
   await qrows.insertMany(newerIds.map(id=>({id,studentId:oldQuote.studentId,status:'declined',createdAt:new Date(),updatedAt:new Date()})));
   assert.ok(!(await call('/academic/quotes',{cookie:studentCookie})).data.quotes.some(q=>q.id===legacyId));
   const recovered=(await call('/academic/quotes/'+legacyId,{cookie:studentCookie})).data.quote;
   assert.equal(recovered.id,legacyId);assert.equal(recovered.offerVersion,oldQuote.offerVersion);
   await call('/academic/quotes/'+legacyId,{cookie:otherCookie},404);
   await call('/academic/quotes/'+legacyId,{cookie:specialistCookie},403);
   const historicalSupport=(await make(studentCookie,'quotation_dispute','quote',legacyId)).data.ticket;
   assert.equal(historicalSupport.supportContext.reference,legacyId);
   await call('/support',withAuth(otherCookie,{category:'quotation_dispute',recordKind:'quote',recordReference:legacyId,subject:'Unauthorized historical enquiry',message:'An unrelated account must not link this retained reference.'}),403);
   await call('/support',withAuth(studentCookie,{category:'quotation_dispute',recordKind:'quote',recordReference:'IPS-Q-LEGACY/../'+random(),subject:'Malformed historical enquiry',message:'Unsafe path-shaped identifiers cannot be linked.'}),403);
   await db.collection('academic_support_cases').deleteOne({id:historicalSupport.id});
  }finally{await qrows.deleteMany({id:{$in:[legacyId,...newerIds]}})}
  console.log('SCENARIO WITNESS C20: retained year-old enquiry outside recent list read by exact owned reference; unrelated and malformed references denied');
 });
 await assertCheck('Routine support handoffs need no narrative and do not silently reassign the same owner',async()=>{
  const created=await call('/support',withAuth(studentCookie,{
   subject:'Academic support delegation check',
   message:'I require a written update about my submitted manuscript and the review status.'}),201);
  const id=created.data.ticket.id;
  const staff=await db.collection('academic_accounts').findOne({email:staffMail});
  const managed=await call('/support/'+id+'/assign',withAuth(managerCookie,{
   assigneeId:staff.id}));
  assert.equal(managed.data.ticket.assignedTo,staff.id);
  assert.match(managed.data.ticket.ownershipHistory.at(-1).reason,/Manager assigned/);
  const repeated=await call('/support/'+id+'/assign',withAuth(managerCookie,{
   assigneeId:staff.id}));
  assert.equal(repeated.data.alreadyAssigned,true);
  assert.equal((await db.collection('academic_support_cases').findOne({id}))
   .ownershipHistory.length,1);
  await call('/support/'+id+'/assign',withAuth(otherCookie,{
   assigneeId:staff.id}),403);
  await call('/support/'+id+'/reply',withAuth(staffCookie,{
   message:'The original review will proceed through the IPS Academic Services team.'}));
  // U15: competing authorized closure actors cannot both record a closure.
  const closes=await Promise.all([
   request('/support/'+id+'/resolve',withAuth(studentCookie,{})),
   request('/support/'+id+'/resolve',withAuth(staffCookie,{}))]);
  assert.deepEqual(closes.map(x=>x.status).sort((a,b)=>a-b),[200,409]);
  const closed=await db.collection('academic_support_cases').findOne({id});
  assert.equal(closed.status,'closed');
  const winningActor=closes[0].status===200?closed.ownerId:staff.id;
  assert.equal(closed.closedBy,winningActor);
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:id,action:'academic_support_resolved'}),1);
  console.log('SCENARIO WITNESS U15: exactly one competing support closure and one audit event');
 });
 await assertCheck('Completing a case releases the reserved slot for another real commission',async()=>{
  const specialist=await db.collection('academic_accounts').findOne({email:specialistMail});
  assert.equal(specialist.activeAssignments,0);
  const directoryToken=random(),at=new Date();
  const full=Array.from({length:105},(_,i)=>({
   id:'SPC-FULL-'+directoryToken+'-'+i,name:'000 Occupied fixture '+i,
   email:'occupied-'+directoryToken+'-'+i+'@example.org',role:'specialist',
   verified:true,approved:true,status:'active',availabilityStatus:'available',
   specialistAgreementVersion:SPECIALIST_AGREEMENT.version,expertise:['academic-editing'],
   maxConcurrentCases:1,activeAssignments:0,turnaroundDays:5
  }));
  const fullIds=full.map(x=>x.id);
  const projects=full.map((x,i)=>({id:'IPS-A-FULL-'+directoryToken+'-'+i,
   quoteId:'IPS-Q-FULL-'+directoryToken+'-'+i,studentId:'TEST-ONLY-DIRECTORY-FIXTURE',
   specialistId:x.id,status:'specialist_assigned',serviceId:'academic-editing',
   paymentStatus:'synthetic_test_only',createdAt:at,updatedAt:at,synthetic:true}));
  try{
   await db.collection('academic_accounts').insertMany(full);
   await db.collection('academic_commissions').insertMany(projects);
   const choices=await call('/operations/available-specialists?service=academic-editing',{cookie:rootCookie});
   const free=choices.data.specialists.find(x=>x.id===specialist.id);
   assert.ok(free,'105 earlier full Specialists must not starve an eligible candidate');
   assert.equal(free.availableSlots,1);
   assert.ok(!choices.data.specialists.some(x=>fullIds.includes(x.id)),
    'Actual active work must exclude all full accounts even with stale lower account counters');
   console.log('SCENARIO WITNESS A02: eligible candidate remains discoverable behind 105 occupied Specialists');
  }finally{
   await db.collection('academic_commissions').deleteMany({id:{$in:projects.map(x=>x.id)}});
   await db.collection('academic_accounts').deleteMany({id:{$in:fullIds}});
  }
  const assigned=await call('/academic/commissions/'+secondCommissionId+'/assign',
   withAuth(rootCookie,{specialistId:specialist.id}));
  assert.equal(assigned.data.commission.status,'specialist_assigned');
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,1);
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'unavailable',maxConcurrentCases:0,turnaroundDays:0}});
  const hidden=await call('/operations/available-specialists?service=academic-editing',{cookie:rootCookie});
  assert.ok(!hidden.data.specialists.some(x=>x.id===specialist.id));
 });
 await assertCheck('Authorized staff email account recovery; old student session gets revoked',async()=>{
  const user=await db.collection('academic_accounts').findOne({email:studentMail});
  await call('/administration/people/'+user.id+'/send-recovery',withAuth(staffCookie,{}),202);
  const link=token(await inbox(studentMail,'Your private IPS password recovery'),'recover');
  const r=await call('/auth/recovery/complete',{method:'POST',body:{email:studentMail,token:link,password:'RecoveredAcademic2027!',confirmPassword:'RecoveredAcademic2027!'}});
  await call('/session',{cookie:studentCookie},401);
  await call('/auth/recovery/complete',{method:'POST',body:{email:studentMail,token:link,password:'AnotherAcademic2027!',confirmPassword:'AnotherAcademic2027!'}},400);
  studentCookie=r.cookie;
 });
 await assertCheck('Root opens working Student and Specialist workspaces without swapping accounts or forging identity',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const specialist=await db.collection('academic_accounts').findOne({email:specialistMail});
  await db.collection('academic_accounts').updateMany({id:{$in:[student.id,specialist.id]}},{$set:{synthetic:true}});
  const studentLens=await call('/academic/dashboard',{cookie:rootCookie,rootTarget:student.id});
  assert.equal(studentLens.data.account.role,'student');assert.equal(studentLens.data.account.id,student.id);
  const specialistLens=await call('/academic/commissions',{cookie:rootCookie,rootTarget:specialist.id});
  assert.ok(specialistLens.data.commissions.some(p=>p.id===commissionId));
  await call('/academic/dashboard',{cookie:otherCookie,rootTarget:student.id},403);
  await call('/profile',{method:'PATCH',cookie:rootCookie,rootTarget:student.id,body:{contactPreference:'telegram',telegram:'fakehandle'}},403);
  const rootQuote=await call('/academic/quotes',{method:'POST',cookie:rootCookie,rootTarget:student.id,body:brief('research-methods')},201);
  assert.equal(rootQuote.data.quote.studentId,student.id);
  assert.equal(rootQuote.data.quote.rootAssistedBy,vars.ROOT_EMAIL);
  const assistedMessage=await call('/academic/commissions/'+commissionId+'/messages',{method:'POST',
   cookie:rootCookie,rootTarget:specialist.id,body:{body:'IPS Root is coordinating the academic revision in this workspace.',audience:'student'}},201);
  assert.equal(assistedMessage.data.message.actorRole,'root');
  assert.equal(assistedMessage.data.message.actorId,vars.ROOT_EMAIL);
  assert.equal(assistedMessage.data.message.assistedAccountId,specialist.id);
  const rootSession=await call('/session',{cookie:rootCookie});
  assert.equal(rootSession.data.account.role,'root');
  const auditEvent=await db.collection('academic_audit_events').findOne({action:'academic_quote_created',ref:rootQuote.data.quote.id});
  assert.equal(auditEvent.actorRole,'root');
  assert.equal(auditEvent.details.selectedRole,'student');
 });
 await assertCheck('Students and Root exchange real written academic enquiry messages before payment',async()=>{
  const q=await db.collection('academic_quotations').findOne({rootAssistedBy:vars.ROOT_EMAIL,studentId:{$exists:true}});
  assert.ok(q?.id);
  await call('/academic/quotes/'+q.id+'/messages',{method:'POST',cookie:studentCookie,body:{
   body:'Please explain the distinction between editing and legitimate research-methodology guidance.'}},201);
  const r=await call('/academic/quotes/'+q.id+'/messages',withAuth(rootCookie,{
   body:'IPS confirms a scope review is required before an academic quotation can be issued.',
   audience:'student'}),201);
  assert.equal(r.data.message.actorRole,'root');
  const view=await call('/academic/quotes/'+q.id+'/messages',{cookie:studentCookie});
  assert.equal(view.data.messages.length,2);
  await call('/academic/quotes/'+q.id+'/messages',{cookie:otherCookie},403);
 });
 await assertCheck('Student and Root upload and download genuine academic enquiry attachments before paid commissioning',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const q=await db.collection('academic_quotations').findOne({studentId:student.id,status:{$in:['received','scoped','offered']}});
  assert.ok(q?.id,'A pre-commission academic enquiry must exist');
  const source=Buffer.from('Student-owned nursing research guidance and approved supervisor comments for academic scope review.');
  const shared=await call('/academic/quotes/'+q.id+'/files',withAuth(studentCookie,{
   filename:'research-brief.txt',mime:'text/plain',data:source.toString('base64')}),201);
  assert.equal(shared.data.file.audience,'student');
  const quoteFiles=await call('/academic/quotes/'+q.id+'/files',{cookie:studentCookie});
  assert.ok(quoteFiles.data.files.some(f=>f.id===shared.data.file.id));
  const raw=await fetch(url+'/api/academic/quote-files/'+shared.data.file.id,{headers:{Cookie:studentCookie}});
  assert.equal(raw.status,200);
  assert.equal(Buffer.from(await raw.arrayBuffer()).toString(),source.toString());
  const internal=await call('/academic/quotes/'+q.id+'/files',withAuth(rootCookie,{
   filename:'internal-review.txt',mime:'text/plain',
   data:Buffer.from('Internal IPS pre-commission academic integrity review notes.').toString('base64'),
   audience:'internal'}),201);
  assert.equal(internal.data.file.audience,'internal');
  const studentView=await call('/academic/quotes/'+q.id+'/files',{cookie:studentCookie});
  assert.ok(!studentView.data.files.some(f=>f.id===internal.data.file.id));
  const staffView=await call('/academic/quotes/'+q.id+'/files',{cookie:rootCookie});
  assert.ok(staffView.data.files.some(f=>f.id===internal.data.file.id));
  await call('/academic/quote-files/'+internal.data.file.id,{cookie:studentCookie},403);
  await call('/academic/quotes/'+q.id+'/files',{cookie:otherCookie},403);
  assert.ok(await db.collection('academic_audit_events').findOne({action:'academic_enquiry_document_uploaded',ref:q.id}));
 });
 await assertCheck('Root sends any verified Student a direct message and a private downloadable document; Student replies',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const msg=await call('/operations/direct-message',withAuth(rootCookie,{recipientId:student.id,
   body:'IPS is coordinating your nursing academic support. Please check the approved document.'}),201);
  assert.equal(msg.data.message.fromRole,'root');
  const inbox=await call('/operations/direct-message',{cookie:studentCookie});
  assert.ok(inbox.data.messages.some(m=>m.id===msg.data.message.id));
  const r=await call('/operations/direct-message/'+msg.data.message.id+'/reply',
   withAuth(studentCookie,{body:'Thank you. I have read the IPS academic note.'}),201);
  assert.equal(r.data.message.toId,vars.ROOT_EMAIL);
  const contents=Buffer.from('Student-private nursing research reference guidance from IPS Root. The file is for this verified Student only.');
  const doc=await call('/operations/direct-message/file',withAuth(rootCookie,{
   recipientId:student.id,filename:'private-academic-note.txt',mime:'text/plain',data:contents.toString('base64')}),201);
  const raw=await fetch(url+'/api/operations/direct-file/'+doc.data.file.id,{headers:{Cookie:studentCookie}});
  assert.equal(raw.status,200);assert.equal(Buffer.from(await raw.arrayBuffer()).toString(),contents.toString());
  await call('/operations/direct-file/'+doc.data.file.id,{cookie:otherCookie},403);
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({
   accountId:student.id,kind:'direct_message'}),0,
   'Workspace-only direct messages must not queue unsolicited email; unrelated explicitly opted-in quotation notices are legitimate');
 });
 await assertCheck('Root takes over a real academic job and privately outsources without exposing provider details',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,
   {decision:'approved',note:'Student-authored nursing research editing feedback remains permitted.'}));
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:17000,deliverables:'Editorial review on existing student-authored nursing research.',
   terms:'No ghostwriting. One editorial review and one revision allowed for the fictional IPS case.'}));
  const dec=await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}));
  const job=dec.data.commission;
  await call('/operations/'+job.id+'/takeover',withAuth(rootCookie,{reason:'Unavailable Specialist; Root needs to source this approved academic review.'}),409);
  await call('/evaluation/confirm-synthetic-payment/'+job.id,withAuth(rootCookie,{}));
  // Quick ownership: no mandatory note; the server must generate an auditable
  // standard reason and must not execute the handoff twice after a repeated click.
  const assigned=await call('/operations/'+job.id+'/takeover',withAuth(rootCookie,{}));
  assert.equal(assigned.data.commission.status,'root_in_progress');
  assert.equal(assigned.data.rootInCharge,true);
  const repeat=await call('/operations/'+job.id+'/takeover',withAuth(rootCookie,{}));
  assert.equal(repeat.data.alreadyManaged,true,'Repeated takeover must be safely idempotent');
  assert.equal(await db.collection('academic_audit_events').countDocuments({
   action:'root_academic_job_takeover',ref:job.id}),1,
   'Repeated click must not create a second handoff audit event');
  const reason=(await db.collection('academic_root_operations').findOne({commissionId:job.id}))?.reason;
  assert.match(reason,/Root Admin assumed direct responsibility/);
  await call('/operations/'+job.id+'/takeover',withAuth(studentCookie,{}),403);
  assert.equal(assigned.data.commission.milestones.find(x=>x.name==='Specialist assignment')?.status,'complete',
   'Root work allocation must not remain incorrectly pending');
  await call('/operations/'+job.id+'/outsourcing',withAuth(rootCookie,{
   provider:'Private offline research editor reference, known only to Nyoro',
   instructions:'Root arranges independent academic editing assistance manually and takes responsibility for review.'}));
  const privateInfo=await call('/operations/'+job.id+'/outsourcing',{cookie:rootCookie});
  assert.ok(privateInfo.data.privateFulfilment.providerReference.includes('Private offline'));
  await call('/operations/'+job.id+'/outsourcing',{cookie:studentCookie},403);
  const ref=await call('/operations/'+job.id+'/upload',withAuth(studentCookie,{
   filename:'student-reference.txt',mime:'text/plain',purpose:'reference',
   data:Buffer.from('An independently written nursing literature-review draft reference, owned by the Student.').toString('base64')}),201);
  const before=await call('/operations/'+job.id+'/files',{cookie:studentCookie});
  assert.ok(before.data.files.some(x=>x.id===ref.data.file.id));
  const submitted=await call('/operations/'+job.id+'/upload',withAuth(rootCookie,{
   filename:'reviewed-feedback.txt',mime:'text/plain',purpose:'deliverable',
   data:Buffer.from('Academic editing feedback on independent nursing research text: correct citation structure and clarify methodology limitations.').toString('base64')}),201);
  assert.equal(submitted.data.needsQa,true);
  const preApproved=await call('/operations/'+job.id+'/files',{cookie:studentCookie});
  assert.equal(preApproved.data.files.length,1,'Student cannot see Root draft prior to independent QA');
  const rootQa=await call('/academic/commissions/'+job.id+'/quality',withAuth(rootCookie,{
   decision:'approve',fileId:submitted.data.file.id,note:'Root has reviewed the internally sourced editing feedback for academic integrity and final delivery.'}));
  assert.equal(rootQa.data.commission.qaMode,'root_supervised_exception',
   'Nyoro emergency release of its own delivery must never be falsely labeled independent QA');
  const released=await call('/operations/'+job.id+'/files',{cookie:studentCookie});
  assert.equal(released.data.files.length,2);
  assert.ok(released.data.files.some(x=>x.id===submitted.data.file.id));
  const raw=await fetch(url+'/api/academic/files/'+submitted.data.file.id,{headers:{Cookie:studentCookie}});
  assert.equal(raw.status,200);
  assert.equal(raw.headers.get('x-content-sha256'),submitted.data.file.sha256);
  await call('/academic/commissions/'+job.id,{cookie:specialistCookie},403);
  await call('/operations/'+job.id+'/files',{cookie:otherCookie},403);
  assert.ok(await db.collection('academic_audit_events').findOne({action:'root_academic_job_takeover',ref:job.id}));
  assert.ok(await db.collection('academic_audit_events').findOne({action:'root_private_external_fulfilment_recorded',ref:job.id}));
 });
 await assertCheck('Root submits a genuine 6 MB academic deliverable through the scanner and QA with no early client release',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const id='IPS-A-ROOT-BINARY-'+random(),at=new Date();
  const p={id,quoteId:'IPS-Q-ROOT-BINARY-'+random(),studentId:student.id,
   specialistId:'',serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',
   subject:'Legitimate large Root editorial feedback',academicLevel:'Undergraduate',
   status:'root_in_progress',managedBy:vars.ROOT_EMAIL,fulfilmentMode:'root',
   paymentStatus:'not_collected',revisionCount:0,revisionAllowance:1,
   milestones:[],createdAt:at,updatedAt:at};
  await db.collection('academic_commissions').insertOne(p);
  const bytes=Buffer.alloc(6*1024*1024,82),
   sha=crypto.createHash('sha256').update(bytes).digest('hex');
  const endpoint=url+'/api/operations/'+id+'/upload-deliverable-binary';
  const post=(cookie)=>fetch(endpoint,{method:'POST',headers:{Cookie:cookie,
   Origin:url,'Content-Type':'application/octet-stream',
   'X-IPS-File-Name':'large-root-academic-review.txt','X-IPS-File-Type':'text/plain'},
   body:bytes});
  const unpaid=await post(rootCookie);
  assert.equal(unpaid.status,409,'Root cannot bypass unpaid commissioning');
  await db.collection('academic_commissions').updateOne({id},
   {$set:{paymentStatus:'synthetic_test_only',evaluationPayment:true}});
  const denied=await post(studentCookie);
  assert.equal(denied.status,403);
  const saved=await post(rootCookie);
  assert.equal(saved.status,201,'Root binary upload failed: '+(await saved.clone().text()).slice(0,220));
  const json=await saved.json();
  assert.equal(json.file.sha256,sha);
  assert.equal(json.storage,'private_gridfs');
  assert.equal(json.byteLength,bytes.length);
  const file=await db.collection('academic_private_files').findOne({id:json.file.id});
  assert.ok(file?.blobId);
  assert.equal(file.fileData,undefined,'Large Root file bytes must not be embedded in the metadata document');
  const before=await fetch(url+'/api/academic/files/'+file.id,{headers:{Cookie:studentCookie}});
  assert.equal(before.status,403,'Unapproved Root authored material must not be visible to the Student');
  const current=await db.collection('academic_commissions').findOne({id});
  assert.equal(current.status,'qa_pending');
  assert.equal(current.qaMode,'root_supervised_exception');
  const tooLate=await post(rootCookie);
  assert.equal(tooLate.status,409,'Root cannot submit a second competing deliverable during QA');
  const qa=await call('/academic/commissions/'+id+'/quality',withAuth(rootCookie,{
   decision:'approve',fileId:file.id,note:'A documented supervised Root release reviewed the permitted academic editing feedback.'}));
  assert.equal(qa.data.commission.qaMode,'root_supervised_exception');
  const after=await fetch(url+'/api/academic/files/'+file.id,{headers:{Cookie:studentCookie}});
  assert.equal(after.status,200);
  assert.equal(crypto.createHash('sha256')
   .update(Buffer.from(await after.arrayBuffer())).digest('hex'),sha);
  await call('/academic/files/'+file.id,{cookie:otherCookie},403);
  const audit=await db.collection('academic_audit_events').findOne({
   action:'academic_root_gridfs_deliverable_submitted',ref:id});
  assert.equal(audit.details.sha256,sha);
 });
 await assertCheck('Nyoro authorizes private supplier safeguards and alone accesses the checksummed vault',async()=>{
  const q=(await call('/academic/quotes',withAuth(studentCookie,brief('academic-editing')),201)).data.quote;
  await call('/academic/quotes/'+q.id+'/scope',withAuth(rootCookie,{
   decision:'approved',note:'Only legitimate student-authored editorial assistance is permitted.'}));
  await call('/academic/quotes/'+q.id+'/offer',withAuth(rootCookie,{
   priceMinor:29000,deliverables:'Independent professional written commentary on author-owned academic material.',
   terms:'Academic integrity, confidential document handling and an accountable Root review are mandatory.'}));
  const accepted=await call('/academic/quotes/'+q.id+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}));
  const jobId=accepted.data.commission.id;
  await call('/evaluation/confirm-synthetic-payment/'+jobId,withAuth(rootCookie,{}));
  await call('/operations/'+jobId+'/takeover',withAuth(rootCookie,{
   reason:'Root must coordinate a permitted private academic editorial consultation.'}));
  await call('/operations/'+jobId+'/outsourcing',withAuth(rootCookie,{
   provider:'Private Research Editorial Supplier 2026 - Root eyes only',
   instructions:'Provide lawful source verification and editorial feedback; never invent research or author contributions.'}));
  const returned=Buffer.from('Independent editorial check: adjust the citation format and explain the factual limitations in student-authored nursing research.');
  const supplier={filename:'private-supplier-return.txt',mime:'text/plain',
   data:returned.toString('base64'),kind:'supplier_return'};
  await call('/operations/'+jobId+'/external-files',withAuth(rootCookie,supplier),409);
  await call('/operations/'+jobId+'/outsourcing/authorize',withAuth(rootCookie,{
   agreementReference:'Signed confidential NDA dated 2026-11-21, synthetic evaluation only',
   clientDisclosureReference:'Documented fictional student privacy and permitted subcontracting policy',
   confidentialityChecked:true,academicIntegrityChecked:true,minimumNecessaryDataOnly:true}));
  await call('/operations/'+jobId+'/outsourcing/authorize',withAuth(studentCookie,{
   agreementReference:'Not authorized',clientDisclosureReference:'Not authorized',
   confidentialityChecked:true,academicIntegrityChecked:true,minimumNecessaryDataOnly:true}),403);
  const saved=await call('/operations/'+jobId+'/external-files',withAuth(rootCookie,supplier),201);
  const file=saved.data.file;
  assert.equal(file.sha256,crypto.createHash('sha256').update(returned).digest('hex'));
  await call('/operations/'+jobId+'/external-files',{cookie:studentCookie},403);
  await call('/operations/'+jobId+'/external-files',{cookie:managerCookie},403);
  await call('/operations/external-files/'+file.id,{cookie:studentCookie},403);
  const download=await fetch(url+'/api/operations/external-files/'+file.id,{headers:{Cookie:rootCookie}});
  assert.equal(download.status,200);
  assert.equal(Buffer.from(await download.arrayBuffer()).toString(),returned.toString());
  assert.equal(download.headers.get('x-content-sha256'),file.sha256);
  const publicCase=await call('/academic/commissions/'+jobId,{cookie:studentCookie});
  assert.ok(!JSON.stringify(publicCase.data).includes('Private Research Editorial Supplier'));
  const normalFiles=await call('/operations/'+jobId+'/files',{cookie:studentCookie});
  assert.ok(!normalFiles.data.files.some(f=>f.id===file.id));
  const rootOnly=await call('/operations/'+jobId+'/external-files',{cookie:rootCookie});
  assert.equal(rootOnly.data.files.length,1);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'root_private_supplier_file_downloaded',ref:jobId}));
  const qa=await call('/operations/'+jobId+'/external-files/'+file.id+'/submit-qa',
   withAuth(rootCookie,{}));
  assert.equal(qa.data.releaseMode,'root_supervised_exception');
  assert.equal(qa.data.sha256,file.sha256);
  await call('/operations/'+jobId+'/external-files/'+file.id+'/submit-qa',
   withAuth(rootCookie,{}),409);
  const caseAfter=await db.collection('academic_commissions').findOne({id:jobId});
  assert.equal(caseAfter.status,'qa_pending');
  assert.equal(caseAfter.qaMode,'root_supervised_exception');
  const pending=await call('/operations/'+jobId+'/files',{cookie:studentCookie});
  assert.ok(!pending.data.files.some(f=>f.id===qa.data.fileId));
  const qaDone=await call('/academic/commissions/'+jobId+'/quality',withAuth(rootCookie,{
   decision:'approve',fileId:qa.data.fileId,note:'Root-supervised exceptional QA confirms the sourced editing is lawful and accurately attributed.'}));
  assert.equal(qaDone.data.commission.qaMode,'root_supervised_exception');
  const accessible=await call('/operations/'+jobId+'/files',{cookie:studentCookie});
  assert.ok(accessible.data.files.some(f=>f.id===qa.data.fileId));
  assert.ok(!JSON.stringify(accessible.data).includes('Private Research Editorial Supplier'));
  const rootProof=await db.collection('academic_root_external_files').findOne({id:file.id});
  assert.equal(rootProof.status,'sent_to_qa');
  assert.equal(rootProof.qaFileId,qa.data.fileId);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'root_supplier_return_accepted_for_qa',ref:jobId}));
 });
 await assertCheck('Verified pending Specialist recovers immediately without manager or Root action',async()=>{
  const pendingEmail=emailFor('pending-specialist');
  pendingSpecialistMail=pendingEmail;
  await call('/auth/register',{method:'POST',body:{role:'specialist',email:pendingEmail,
   fullName:'Evaluation Pending Academic Specialist',password:'PendingAcademic2026!',
   confirmPassword:'PendingAcademic2026!',qualification:'BSc Research',expertise:['academic-editing'],
   privacyConsent:true,specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   specialistAgreementAccepted:true,specialistSignature:'Evaluation Pending Academic Specialist'}},202);
  const verification=token(await inbox(pendingEmail,'Confirm your IPS Academic Services email'),'verify');
  await call('/auth/verify',{method:'POST',body:{email:pendingEmail,token:verification}});
  const request=await call('/auth/recovery/request',{method:'POST',body:{email:pendingEmail}},202);
  assert.equal(request.data.accepted,true);
  const recovery=token(await inbox(pendingEmail,'Your private IPS password recovery'),'recover');
  const completed=await call('/auth/recovery/complete',{method:'POST',body:{
   email:pendingEmail,token:recovery,password:'RecoveredPending2026!',confirmPassword:'RecoveredPending2026!'}});
  assert.equal(completed.data.reviewRequired,true);
  await call('/auth/login',{method:'POST',body:{email:pendingEmail,password:'RecoveredPending2026!'}},403);
 });
 await assertCheck('Email-preferring accounts receive fast private queued notifications with no case content or manager intervention',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  await call('/profile',{method:'PATCH',cookie:studentCookie,
   body:{contactPreference:'email',telegram:''}});
  const msg=await call('/operations/direct-message',withAuth(rootCookie,{
   recipientId:student.id,
   body:'IPS has a private nursing research support update available for your account.'}),201);
  assert.ok(msg.data.message.id);
  const queue=db.collection('academic_notification_deliveries');
  let delivered;
  for(let i=0;i<35;i++){
   delivered=await queue.findOne({accountId:student.id,kind:'direct_message',status:'synthetic_dispatched'});
   if(delivered)break;
   await sleep(300);
  }
  assert.ok(delivered,'Selected email preference must be fulfilled automatically by the worker');
  const email=await db.collection('academic_evaluation_mail').findOne({to:studentMail,
   subject:'IPS Academic Services — new private update'});
  assert.ok(email?.text,'Actual synthetic email receipt must exist');
  assert.ok(!email.text.includes('nursing research support'),'Email must not reveal case subject or private messages');
  assert.equal(await queue.countDocuments({notificationId:delivered.notificationId}),1,
   'One queued delivery per in-app notice');
  await call('/profile',{method:'PATCH',cookie:studentCookie,
   body:{contactPreference:'workspace',telegram:''}});
  const before=await queue.countDocuments({accountId:student.id});
  await call('/operations/direct-message',withAuth(rootCookie,{
   recipientId:student.id,body:'The next case update is only available in your workspace.'}),201);
  assert.equal(await queue.countDocuments({accountId:student.id}),before,
   'Workspace-only recipients must not be forced onto email');
 });
 await assertCheck('Root sees provider failures without private recipient disclosure and can retry without manual email drafting',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  await call('/profile',{method:'PATCH',cookie:studentCookie,body:{contactPreference:'email'}});
  const id='OUT-EVAL-FAILED-'+random().toUpperCase();
  await db.collection('academic_notification_deliveries').insertOne({
   id,notificationId:'NT-EVAL-RETRY-'+random(),accountId:student.id,to:studentMail,
   kind:'communications',subject:'IPS Academic Services — new private update',
   text:'A private IPS update is ready. Sign in: '+url,
   status:'failed',attempts:4,lastError:'Provider delivery failed',
   createdAt:new Date(),nextAttemptAt:new Date(Date.now()+3600000)
  });
  const view=await call('/operations/delivery-status',{cookie:rootCookie});
  assert.ok(view.data.exceptions.some(x=>x.id===id));
  assert.ok(!JSON.stringify(view.data).includes(studentMail),'Root dashboard must not expose raw recipient addresses');
  await call('/operations/delivery-status',{cookie:studentCookie},403);
  await call('/operations/delivery-status',{cookie:managerCookie},403);
  await call('/operations/delivery/'+id+'/retry',withAuth(studentCookie,{}),403);
  const commMail=emailFor('communications-manager');
  await call('/administration/invite',withAuth(rootCookie,{name:'Evaluation Communications Manager',email:commMail,department:'communications'}),201);
  const commCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:commMail,token:token(await inbox(commMail,'Your IPS Academic Services department invitation'),'invite'),password:'CommunicationsAcademic2026!',confirmPassword:'CommunicationsAcademic2026!'}})).cookie;
  const staffMail2=emailFor('communications-staff');
  await call('/administration/invite',withAuth(commCookie,{name:'Evaluation Communications Associate',email:staffMail2}),201);
  const commStaffCookie=(await call('/auth/invitation/accept',{method:'POST',body:{email:staffMail2,token:token(await inbox(staffMail2,'Your IPS Academic Services department invitation'),'invite'),password:'CommunicationsStaff2026!',confirmPassword:'CommunicationsStaff2026!'}})).cookie;
  const commView=await call('/operations/delivery-status',{cookie:commCookie});assert.ok(commView.data.exceptions.some(x=>x.id===id&&x.retryAllowed));
  assert.ok(!JSON.stringify(commView.data).includes(studentMail));
  const commStaffView=await call('/operations/delivery-status',{cookie:commStaffCookie});assert.ok(commStaffView.data.exceptions.some(x=>x.id===id&&!x.retryAllowed));
  await call('/operations/delivery/'+id+'/retry',withAuth(commStaffCookie,{}),403);
  const retried=await call('/operations/delivery/'+id+'/retry',withAuth(commCookie,{}));
  assert.equal(retried.data.status,'pending');
  let status;
  for(let i=0;i<35;i++){
   status=await db.collection('academic_notification_deliveries').findOne({id});
   if(status?.status==='synthetic_dispatched')break;
   await sleep(300);
  }
  assert.equal(status?.status,'synthetic_dispatched','Sandbox retry must record synthetic dispatch, not external delivery');
  assert.ok(status.providerMessageId&&status.provider==='sandbox');
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({idempotencyKey:id}),1);
  // A stale retry of the exact same delivery job must reuse the same provider
  // identity instead of generating a second email or overstating receipt.
  await db.collection('academic_notification_deliveries').updateOne({id},
   {$set:{status:'failed',nextAttemptAt:new Date(Date.now()+3600000)}});
  await call('/operations/delivery/'+id+'/retry',withAuth(rootCookie,{}));
  let repeated;
  for(let i=0;i<35;i++){
   repeated=await db.collection('academic_notification_deliveries').findOne({id});
   if(repeated?.status==='synthetic_dispatched')break;
   await sleep(300);
  }
  assert.equal(repeated?.status,'synthetic_dispatched');
  assert.equal(repeated.providerMessageId,status.providerMessageId);
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({idempotencyKey:id}),1,
   'Idempotent retry must not create a duplicate outbound email');
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({
   id,status:'delivered'}),0,'External delivery must not be falsely asserted in isolated testing');
  assert.ok(await db.collection('academic_audit_events').findOne({action:'academic_notification_retry_requested',ref:id}));
  const revokedId='OUT-REVOKED-'+random();
  await db.collection('academic_notification_deliveries').insertOne({id:revokedId,accountId:student.id,to:studentMail,channel:'email',kind:'communications',subject:'Private notice',text:'Generic update',status:'pending',attempts:0,createdAt:new Date(),nextAttemptAt:new Date(Date.now()+60000)});
  await call('/profile',{method:'PATCH',cookie:studentCookie,body:{contactPreference:'workspace'}});
  await db.collection('academic_notification_deliveries').updateOne({id:revokedId},{$set:{nextAttemptAt:new Date(0)}});
  for(let i=0;i<35;i++){if((await db.collection('academic_notification_deliveries').findOne({id:revokedId})).status==='cancelled')break;await sleep(300)}
  assert.equal((await db.collection('academic_notification_deliveries').findOne({id:revokedId})).status,'cancelled');
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({idempotencyKey:revokedId}),0);
 });
 await assertCheck('Student uploads and privately retrieves a 7 MB pre-commission enquiry attachment',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const quote=(await db.collection('academic_quotations').findOne({studentId:student.id}));
  assert.ok(quote?.id);
  // W08/W09: actual binary transport rejects oversized and unsupported documents without persistence.
  const beforeRejectedFiles=await db.collection('academic_quote_files').countDocuments({quoteId:quote.id});
  const beforeRejectedBlobs=await db.collection('academic_document_blobs.files').countDocuments({'metadata.quoteId':quote.id});
  const uploadRejected=async(filename,mime,body)=>fetch(url+'/api/academic/quotes/'+quote.id+'/files-binary',{
   method:'POST',headers:{Cookie:studentCookie,Origin:url,'Content-Type':'application/octet-stream',
    'X-IPS-File-Name':filename,'X-IPS-File-Type':mime},body});
  const oversize=await uploadRejected('over-limit.txt','text/plain',Buffer.alloc(20*1024*1024+1,65));
  assert.equal(oversize.status,400);assert.match((await oversize.json()).error,/20 MB/);
  const unsupported=await uploadRejected('unsupported.bin','application/octet-stream',Buffer.from('Synthetic invalid academic document format.'));
  assert.equal(unsupported.status,400);assert.match((await unsupported.json()).error,/PDF, DOCX or TXT/);
  const disguised=await uploadRejected('disguised.pdf','application/pdf',Buffer.from('Synthetic invalid PDF bytes.'));
  assert.equal(disguised.status,400);assert.match((await disguised.json()).error,/contents do not match/);
  assert.equal(await db.collection('academic_quote_files').countDocuments({quoteId:quote.id}),beforeRejectedFiles);
  assert.equal(await db.collection('academic_document_blobs.files').countDocuments({'metadata.quoteId':quote.id}),beforeRejectedBlobs);
  console.log('SCENARIO WITNESS W08 W09: invalid binary documents denied, no private metadata or GridFS blob created');
  const bytes=Buffer.alloc(7*1024*1024,65);
  const checksum=crypto.createHash('sha256').update(bytes).digest('hex');
  const saved=await fetch(url+'/api/academic/quotes/'+quote.id+'/files-binary',{
   method:'POST',headers:{Cookie:studentCookie,Origin:url,
    'Content-Type':'application/octet-stream',
    'X-IPS-File-Name':'thesis-source-reference.txt',
    'X-IPS-File-Type':'text/plain'},body:bytes});
  assert.equal(saved.status,201,'Academic Client precommission upload failed: '+(await saved.clone().text()).slice(0,220));
  const data=await saved.json();
  assert.equal(data.file.sha256,checksum);
  assert.equal(data.file.byteLength,bytes.length);
  const stored=await db.collection('academic_quote_files').findOne({id:data.file.id});
  assert.ok(stored?.blobId);
  assert.equal(stored.fileData,undefined);
  const studentDownload=await fetch(url+'/api/academic/quote-files/'+stored.id,{headers:{Cookie:studentCookie}});
  assert.equal(studentDownload.status,200);
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await studentDownload.arrayBuffer())).digest('hex'),checksum);
  const staffDownload=await fetch(url+'/api/academic/quote-files/'+stored.id,{headers:{Cookie:rootCookie}});
  assert.equal(staffDownload.status,200);
  assert.equal((await staffDownload.arrayBuffer()).byteLength,bytes.length);
  const excluded=await fetch(url+'/api/academic/quote-files/'+stored.id,{headers:{Cookie:otherCookie}});
  assert.equal(excluded.status,403);
  const internal=await fetch(url+'/api/academic/quotes/'+quote.id+'/files-binary',{
   method:'POST',headers:{Cookie:rootCookie,Origin:url,
    'Content-Type':'application/octet-stream','X-IPS-File-Name':'private-ips-note.txt',
    'X-IPS-File-Type':'text/plain','X-IPS-File-Audience':'internal'},
   body:Buffer.from('Confidential IPS internal assessment for this quotation.')});
  assert.equal(internal.status,201);
  const internalData=await internal.json();
  await call('/academic/quote-files/'+internalData.file.id,{cookie:studentCookie},403);
  const studentListing=await call('/academic/quotes/'+quote.id+'/files',{cookie:studentCookie});
  assert.ok(!studentListing.data.files.some(f=>f.id===internalData.file.id));
 });
 await assertCheck('Student uploads a 6 MB commissioned reference without bypassing privacy or QA',async()=>{
  const bytes=Buffer.alloc(6*1024*1024,66);
  const checksum=crypto.createHash('sha256').update(bytes).digest('hex');
  const saved=await fetch(url+'/api/operations/'+commissionId+'/upload-reference-binary',{
   method:'POST',headers:{Cookie:studentCookie,Origin:url,
    'Content-Type':'application/octet-stream',
    'X-IPS-File-Name':'research-dataset-guidance.txt',
    'X-IPS-File-Type':'text/plain'},body:bytes});
  assert.equal(saved.status,201,'Commission reference upload failed: '+(await saved.clone().text()).slice(0,220));
  const item=(await saved.json()).file;
  assert.equal(item.sha256,checksum);
  const stored=await db.collection('academic_private_files').findOne({id:item.id});
  assert.ok(stored?.blobId);
  assert.equal(stored.purpose,'reference');
  const retrieved=await fetch(url+'/api/academic/files/'+item.id,{headers:{Cookie:studentCookie}});
  assert.equal(retrieved.status,200);
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await retrieved.arrayBuffer())).digest('hex'),checksum);
  await call('/academic/files/'+item.id,{cookie:otherCookie},403);
  const listing=await call('/operations/'+commissionId+'/files',{cookie:studentCookie});
  assert.ok(listing.data.files.some(f=>f.id===item.id));
 });
 await assertCheck('ClamAV wire gate scans real academic routes and denies synthetic flagged documents',async()=>{
  const flagged=Buffer.from('This harmless synthetic test carries IPS_SYNTHETIC_EICAR_TEST inside.');
  const initial=await db.collection('academic_quote_files').countDocuments({quoteId});
  await call('/academic/quotes/'+quoteId+'/files',withAuth(studentCookie,{
   filename:'synthetic-flagged.txt',mime:'text/plain',data:flagged.toString('base64'),
   audience:'student'}),422);
  assert.equal(await db.collection('academic_quote_files').countDocuments({quoteId}),initial,
   'Flagged academic document must not persist');
  const safe=Buffer.from('IPS compliant student-owned reference material for legitimate editorial feedback.');
  const accepted=await call('/academic/quotes/'+quoteId+'/files',withAuth(studentCookie,{
   filename:'screened-reference.txt',mime:'text/plain',data:safe.toString('base64'),
   audience:'student'}),201);
  const file=await db.collection('academic_quote_files').findOne({id:accepted.data.file.id});
  assert.equal(file.scanStatus,'clean','Real upload path must store scanner clean result');
 });
 await assertCheck('Multi-megabyte Specialist document streams securely through GridFS, QA and client delivery',async()=>{
  const prefix=Buffer.from('IPS permitted academic editing and research-guidance notes.\\n');
  const bytes=Buffer.concat([prefix,Buffer.alloc(7*1024*1024-prefix.length,65)]);
  const checksum=crypto.createHash('sha256').update(bytes).digest('hex');
  const bad=await fetch(url+'/api/academic/commissions/'+secondCommissionId+'/submission-binary',{
   method:'POST',headers:{Cookie:specialistCookie,'Origin':url,
    'Content-Type':'application/octet-stream','X-IPS-File-Name':'wrong-extension.pdf',
    'X-IPS-File-Type':'text/plain'},body:Buffer.from('This is invalid as a PDF document.')});
  assert.equal(bad.status,400,'Mismatched binary media types must be rejected');
  const saved=await fetch(url+'/api/academic/commissions/'+secondCommissionId+'/submission-binary',{
   method:'POST',headers:{Cookie:specialistCookie,'Origin':url,
    'Content-Type':'application/octet-stream','X-IPS-File-Name':'research-editing-notes.txt',
    'X-IPS-File-Type':'text/plain'},body:bytes});
  assert.equal(saved.status,201,'Large Specialist upload failed: '+(await saved.clone().text()).slice(0,220));
  const response=await saved.json();
  assert.equal(response.checksum,checksum);
  assert.equal(response.storage,'private_gridfs');
  assert.equal(response.byteLength,bytes.length);
  const record=await db.collection('academic_private_files').findOne({id:response.submissionId});
  assert.ok(record.blobId,'GridFS document reference not persisted');
  assert.equal(record.fileData,undefined,'Large academic bytes must not be embedded in BSON');
  const downloadSupport=(await call('/support',withAuth(studentCookie,{category:'document_download',recordKind:'commission',recordReference:secondCommissionId,documentReference:record.id,subject:'Private academic document download problem',message:'Please verify whether the exact private academic document may be downloaded from this account.'}),201)).data.ticket;
  const diagnose='/support/'+downloadSupport.id+'/diagnose';
  assert.equal((await call(diagnose,withAuth(studentCookie,{}))).data.diagnosis.code,'document_access_unavailable');
  await call(diagnose,withAuth(otherCookie,{}),403);
  const denied=await fetch(url+'/api/academic/files/'+record.id,{headers:{Cookie:studentCookie}});
  assert.equal(denied.status,403,'Student cannot read a pending QA document');
  const rootDoc=await fetch(url+'/api/academic/files/'+record.id,{headers:{Cookie:rootCookie}});
  assert.equal(rootDoc.status,200);
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await rootDoc.arrayBuffer())).digest('hex'),checksum);
  // Reviewer absence is handled by the existing accountable department handoff,
  // not a new account or an automatic release of the pending document.
  const ownership='/operations/'+secondCommissionId+'/handoff',quality='/academic/commissions/'+secondCommissionId+'/quality';
  const reviewPayload={decision:'approve',fileId:record.id,note:'Verified confidential academic guidance content and reviewed the full uploaded file.'};
  await call(ownership,withAuth(rootCookie,{department:'quality_assurance',assigneeId:qaJudgmentReviewerId,reason:'Assign the original available Quality Assurance manager to this pending artifact.'}));
  await call('/academic/files/'+record.id,{cookie:qaJudgmentReviewerCookie});
  await call('/academic/files/'+record.id,{cookie:qaDisputeReviewerCookie},403);
  const beforeHandoff=await db.collection('academic_commissions').findOne({id:secondCommissionId});
  await call(ownership,withAuth(qaJudgmentReviewerCookie,{department:'quality_assurance',assigneeId:qaDisputeReviewerId,reason:'Peer manager cannot independently widen the reporting relationship.'}),409);
  await call(ownership,withAuth(rootCookie,{department:'quality_assurance',assigneeId:qaDisputeReviewerId,reason:'Original reviewer is unavailable; Root transfers this exact pending QA responsibility to the available manager.'}));
  const handed=await db.collection('academic_commissions').findOne({id:secondCommissionId});
  assert.equal(handed.qaOwnerId,qaDisputeReviewerId);assert.equal(handed.pendingFileId,record.id);assert.equal(handed.status,'qa_pending');assert.equal(handed.paymentStatus,beforeHandoff.paymentStatus);
  await call('/academic/files/'+record.id,{cookie:qaJudgmentReviewerCookie},403);
  await call(quality,withAuth(qaJudgmentReviewerCookie,reviewPayload),403);
  const replacementRead=await fetch(url+'/api/academic/files/'+record.id,{headers:{Cookie:qaDisputeReviewerCookie}});
  assert.equal(replacementRead.status,200);assert.equal(crypto.createHash('sha256').update(Buffer.from(await replacementRead.arrayBuffer())).digest('hex'),checksum);
  const qa=await call(quality,withAuth(qaDisputeReviewerCookie,reviewPayload));
  assert.equal(qa.data.commission.qaReviewer,qaDisputeReviewerId);
  assert.ok(qa.data.commission.caseOwnershipHistory.some(h=>h.department==='quality_assurance'&&h.from===qaJudgmentReviewerId&&h.to===qaDisputeReviewerId));
  console.log('SCENARIO WITNESS QA11: actual pending artifact reassigned for reviewer absence; former reviewer loses file and decision authority, replacement reads exact bytes and authorizes release');
  assert.equal(qa.data.commission.status,'client_delivery');
  const studentDoc=await fetch(url+'/api/academic/files/'+record.id,{headers:{Cookie:studentCookie}});
  assert.equal(studentDoc.status,200);
  const downloaded=Buffer.from(await studentDoc.arrayBuffer());
  assert.equal(downloaded.length,bytes.length);
  assert.equal(crypto.createHash('sha256').update(downloaded).digest('hex'),checksum);
  const outsider=await fetch(url+'/api/academic/files/'+record.id,{headers:{Cookie:otherCookie}});
  assert.equal(outsider.status,403);
  const chunks=await db.collection('academic_document_blobs.chunks').countDocuments({files_id:record.blobId});
  assert.ok(chunks>2,'Multi-megabyte academic document did not use multiple GridFS chunks');
  const ready=await call(diagnose,withAuth(studentCookie,{}));
  assert.equal(ready.data.diagnosis.code,'document_download_ready');assert.equal(ready.data.accessChanged,false);
  assert.ok(!JSON.stringify(ready.data).includes('blobId')&&!JSON.stringify(ready.data).includes('fileData'));
  const privateFiles=db.collection('academic_private_files');
  try{
   await privateFiles.updateOne({id:record.id},{$set:{sha256:'0'.repeat(64)}});
   assert.equal((await call(diagnose,withAuth(studentCookie,{}))).data.diagnosis.code,'document_integrity_mismatch');
   await privateFiles.updateOne({id:record.id},{$set:{sha256:record.sha256,blobId:new mongoose.Types.ObjectId()}});
   assert.equal((await call(diagnose,withAuth(studentCookie,{}))).data.diagnosis.code,'document_storage_unavailable');
  }finally{await privateFiles.updateOne({id:record.id},{$set:{sha256:record.sha256,blobId:record.blobId}})}
  assert.equal((await call(diagnose,withAuth(studentCookie,{}))).data.diagnosis.code,'document_download_ready');
  const restored=await fetch(url+'/api/academic/files/'+record.id,{headers:{Cookie:studentCookie}});
  assert.equal(restored.status,200);assert.equal(crypto.createHash('sha256').update(Buffer.from(await restored.arrayBuffer())).digest('hex'),checksum);
  const history=await db.collection('academic_support_cases').findOne({id:downloadSupport.id});
  assert.deepEqual(history.diagnosisHistory.map(x=>x.code),['document_access_unavailable','document_download_ready','document_integrity_mismatch','document_storage_unavailable','document_download_ready']);
  console.log('SCENARIO WITNESS U03: exact authorized GridFS download checked before and after QA, corruption and missing storage fail honestly, original bytes verified after restoration; unrelated account denied');
  const releaseBefore=await db.collection('academic_commissions').findOne({id:secondCommissionId});
  const storedChunks=db.collection('academic_document_blobs.chunks');
  const chunksByN=await storedChunks.find({files_id:record.blobId}).sort({n:1}).toArray();
  const urlExact=url+'/api/academic/files/'+record.id;
  const responseFor=(cookie)=>fetch(urlExact,{headers:{Cookie:cookie},signal:AbortSignal.timeout(20000)});
  const removeTemporarily=async(chunk,fn)=>{
   assert.equal((await storedChunks.deleteOne({_id:chunk._id,files_id:record.blobId})).deletedCount,1);
   try{return await fn();}
   finally{await storedChunks.insertOne(chunk);}
  };
  // Do not change the academic file, commission, blob pointer or digest.
  // Remove only an isolated test storage segment, then replace the exact BSON bytes.
  await removeTemporarily(chunksByN[0],async()=>{
   const down=await responseFor(studentCookie);
   assert.equal(down.status,503);
   assert.equal(down.headers.get('content-disposition'),null,'Do not present a storage error as a valid downloadable attachment');
   assert.equal((await down.json()).error,'Private academic document storage is unavailable.');
   assert.equal((await responseFor(otherCookie)).status,403);
   assert.equal((await call(diagnose,withAuth(rootCookie,{}))).data.diagnosis.code,'document_storage_unavailable');
   if(browserCase)await browserCase.privateDownloadInterrupted({origin:url,student:studentCookie,employee:staffCookie,
    commissionId:secondCommissionId,fileId:record.id,caseId:downloadSupport.id,partial:false});
   else{
    await call('/support/'+downloadSupport.id+'/claim',withAuth(staffCookie,{}));
    assert.equal((await call(diagnose,withAuth(staffCookie,{}))).data.diagnosis.code,'document_storage_unavailable');
   }
  });
  await removeTemporarily(chunksByN.at(-1),async()=>{
   const interrupted=await responseFor(studentCookie);
   if(interrupted.status===200)await assert.rejects(interrupted.arrayBuffer());
   else{assert.equal(interrupted.status,503);assert.equal(interrupted.headers.get('content-disposition'),null);await interrupted.json();}
   if(browserCase)await browserCase.privateDownloadInterrupted({origin:url,student:studentCookie,
    commissionId:secondCommissionId,fileId:record.id,partial:true});
  });
  if(browserCase)await browserCase.privateDownloadRestored({origin:url,student:studentCookie,employee:staffCookie,
   commissionId:secondCommissionId,fileId:record.id,caseId:downloadSupport.id,filename:record.filename,checksum,length:bytes.length});
  const after=await responseFor(studentCookie);
  assert.equal(after.status,200);assert.deepEqual(Buffer.from(await after.arrayBuffer()),bytes);
  assert.equal((await responseFor(otherCookie)).status,403);
  const repro=await privateFiles.findOne({id:record.id});
  for(const key of ['id','blobId','sha256','byteLength','filename'])assert.deepEqual(repro[key],record[key]);
  const releaseAfter=await db.collection('academic_commissions').findOne({id:secondCommissionId});
  for(const key of ['status','paymentStatus','releasedFileId','releasedFileHistory','studentId','specialistId','revisionCount'])assert.deepEqual(releaseBefore[key],releaseAfter[key]);
  console.log('SCENARIO WITNESS T09 D04: isolated GridFS first/last segment interruptions, no successful partial download, accountable Support diagnosis, byte-for-byte original restoration and unchanged access/commission/payment.');

 });
 await assertCheck('Nyoro Root receives one-use recovery email, revokes old sessions and remains non-deletable',async()=>{
  const rootMail=vars.ROOT_EMAIL,firstSession=rootCookie;
  const neutral=await call('/auth/recovery/request',{method:'POST',body:{
   email:'unknown-root-recovery@example.org'}},202);
  assert.equal(neutral.data.accepted,true);
  const request=await call('/auth/recovery/request',{method:'POST',body:{
   email:rootMail}},202);
  assert.equal(request.data.accepted,true);
  const first=token(await inbox(rootMail,'Nyoro IPS Root Admin password recovery'),'recover');
  await call('/auth/recovery/complete',{method:'POST',body:{
   email:rootMail,token:first,password:'RootPasswordChanged2027!',
   confirmPassword:'NoMatch2027!'}},400);
  const changed=await call('/auth/recovery/complete',{method:'POST',body:{
   email:rootMail,token:first,password:'RootPasswordChanged2027!',
   confirmPassword:'RootPasswordChanged2027!'}});
  assert.equal(changed.data.account.name,'Nyoro');
  await call('/session',{cookie:firstSession},401);
  await call('/auth/login',{method:'POST',body:{
   email:rootMail,password:vars.ROOT_PASSWORD}},401);
  const newSession=await signIn(rootMail,'RootPasswordChanged2027!');
  const record=await db.collection('academic_root_credentials').findOne({id:rootMail});
  assert.equal(record.sessionVersion,2);
  assert.ok(record.passwordHash?.startsWith('scrypt'+String.fromCharCode(36)));
  assert.equal(await db.collection('academic_accounts').countDocuments({role:'root'}),0);
  await call('/auth/recovery/complete',{method:'POST',body:{
   email:rootMail,token:first,password:'AttackerReplay2027!',
   confirmPassword:'AttackerReplay2027!'}},400);
  await call('/auth/recovery/request',{method:'POST',body:{
   email:rootMail}},202);
  const second=token(await inbox(rootMail,'Nyoro IPS Root Admin password recovery'),'recover');
  assert.notEqual(second,first);
  const restored=await call('/auth/recovery/complete',{method:'POST',body:{
   email:rootMail,token:second,password:vars.ROOT_PASSWORD,
   confirmPassword:vars.ROOT_PASSWORD}});
  assert.equal(restored.data.account.role,'root');
  await call('/session',{cookie:newSession},401);
  rootCookie=await signIn(rootMail,vars.ROOT_PASSWORD);
  const final=await db.collection('academic_root_credentials').findOne({id:rootMail});
  assert.equal(final.sessionVersion,3);
  assert.equal(await db.collection('academic_accounts').countDocuments({role:'root'}),0);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'nyoro_root_password_recovered'}));
 });
 await assertCheck('Commission permissions use current department team, never a historical cached manager',async()=>{
  for(const [department,field,legacyField] of [
   ['client_relations','coordinatorId','coordinatorManagerId'],
   ['academic_delivery','deliveryOwnerId','deliveryManagerId'],
   ['quality_assurance','qaOwnerId','qaManagerId']]){
   const record={[field]:'STAFF-TRANSFERRED',[legacyField]:'OLD-MANAGER'};
   const old={id:'OLD-MANAGER',role:'manager',department,managedStaffIds:[]};
   const current={id:'NEW-MANAGER',role:'manager',department,managedStaffIds:['STAFF-TRANSFERRED']};
   assert.equal(caseStaffScope(old,record),false);
   assert.equal(caseStaffScope(current,record),true);
   assert.equal(caseStaffScope({id:'STAFF-TRANSFERRED',role:'staff',department},record),true);
   assert.equal(caseStaffScope({...current,department:'governance'},record),false);
   assert.deepEqual(caseFilter(current),{[field]:{$in:['NEW-MANAGER','STAFF-TRANSFERRED']}});
  }
 });
 await assertCheck('Root and managers reassign, revoke sessions and offboard personnel without orphaning records',async()=>{
  const secondManagerMail=emailFor('person-governance-manager');
  await call('/administration/invite',withAuth(rootCookie,{
   name:'Additional Academic Client Relations Manager',
   email:secondManagerMail,department:'client_relations'}),201);
  const mt=token(await inbox(secondManagerMail,'Your IPS Academic Services department invitation'),'invite');
  const secondManagerCookie=(await call('/auth/invitation/accept',{method:'POST',body:{
   email:secondManagerMail,token:mt,password:'SecondManager2026!',
   confirmPassword:'SecondManager2026!'}})).cookie;
  const secondManager=await db.collection('academic_accounts').findOne({email:secondManagerMail});
  const secondStaffMail=emailFor('person-governance-staff');
  await call('/administration/invite',withAuth(secondManagerCookie,{
   name:'Additional Client Relations Associate',email:secondStaffMail}),201);
  const st=token(await inbox(secondStaffMail,'Your IPS Academic Services department invitation'),'invite');
  let secondStaffCookie=(await call('/auth/invitation/accept',{method:'POST',body:{
   email:secondStaffMail,token:st,password:'SecondStaff2026!',confirmPassword:'SecondStaff2026!'}})).cookie;
  const secondStaff=await db.collection('academic_accounts').findOne({email:secondStaffMail});
  const firstManager=await db.collection('academic_accounts').findOne({email:managerMail});
  // A synthetic historical commission fixture reproduces the stale manager
  // snapshot. Access is tested through actual authenticated HTTP endpoints.
  const scopeCase='IPS-A-SCOPE-'+random(),scopeQuote='IPS-Q-SCOPE-'+random(),at=new Date();
  const privateStudent=await db.collection('academic_accounts').findOne({email:studentMail});
  await db.collection('academic_commissions').insertOne({
   id:scopeCase,quoteId:scopeQuote,studentId:privateStudent.id,specialistId:'',
   coordinatorId:secondStaff.id,coordinatorManagerId:secondManager.id,
   serviceId:'academic-editing',serviceName:'Academic editing',subject:'Confidential transfer permission witness',
   status:'specialist_assigned',paymentStatus:'synthetic_test_only',createdAt:at,updatedAt:at,synthetic:true});
  await call('/academic/commissions/'+scopeCase,{cookie:secondManagerCookie});
  await call('/academic/commissions/'+scopeCase,{cookie:managerCookie},403);
  await call('/administration/people/'+secondStaff.id+'/reassign-manager',
   withAuth(secondManagerCookie,{managerId:firstManager.id,reason:'Managers must not reassign staff outside their delegated authority.'}),403);
  await call('/administration/people/'+secondManager.id+'/offboard',
   withAuth(rootCookie,{reason:'Cannot offboard while a reporting employee remains active.'}),409);
  await call('/administration/people/'+secondStaff.id+'/reassign-manager',withAuth(rootCookie,{
   managerId:firstManager.id,reason:'Accountable handover of additional academic intake worker to original manager.'}));
  await call('/session',{cookie:secondStaffCookie},401);
  secondStaffCookie=await signIn(secondStaffMail,'SecondStaff2026!');
  // The old manager retains a valid session but loses every case-read path.
  for(const endpoint of ['/academic/commissions/'+scopeCase,
   '/academic/commissions/'+scopeCase+'/messages','/operations/'+scopeCase+'/files']){
   await call(endpoint,{cookie:secondManagerCookie},403);
   await call(endpoint,{cookie:managerCookie});
   await call(endpoint,{cookie:secondStaffCookie});
  }
  assert.ok(!(await call('/academic/commissions',{cookie:secondManagerCookie})).data.commissions.some(x=>x.id===scopeCase));
  assert.ok((await call('/academic/commissions',{cookie:managerCookie})).data.commissions.some(x=>x.id===scopeCase));
  assert.equal((await db.collection('academic_commissions').findOne({id:scopeCase})).coordinatorManagerId,
   secondManager.id,'Historical manager snapshot is not the authorization source');
  assert.equal(Object.hasOwn((await call('/session',{cookie:managerCookie})).data.account,'managedStaffIds'),false);
  // Permanent departure must not orphan the active commission. Coverage is
  // an explicit governed transfer, with the old employee denied afterwards.
  const beforeCoverage=await call('/administration/people/'+secondStaff.id+'/workload',{cookie:managerCookie});
  assert.equal(beforeCoverage.data.counts.commissions,1);
  await call('/administration/people/'+secondStaff.id+'/offboard',
   withAuth(managerCookie,{reason:'Cannot retire this employee while private academic work remains assigned.'}),409);
  await call('/administration/people/'+secondStaff.id+'/handover',
   withAuth(secondManagerCookie,{replacementId:secondManager.id,reason:'Former manager has no continuing authority over this employee.'}),403);
  const handed=await call('/administration/people/'+secondStaff.id+'/handover',
   withAuth(managerCookie,{replacementId:firstManager.id,reason:'Transfer active academic case to the authorized current manager before departure.'}));
  assert.equal(handed.data.transferred.commissions,1);
  assert.equal(handed.data.complete,true);
  await call('/academic/commissions/'+scopeCase,{cookie:secondStaffCookie},403);
  await call('/academic/commissions/'+scopeCase,{cookie:managerCookie});
  assert.equal((await db.collection('academic_commissions').findOne({id:scopeCase})).coordinatorId,firstManager.id);
  const coverage=await call('/operations/'+scopeCase+'/coverage',{cookie:rootCookie});
  assert.ok(coverage.data.choices.some(x=>x.department==='client_relations'&&x.ownerId===firstManager.id));
  await call('/operations/'+scopeCase+'/handoff',withAuth(secondManagerCookie,{department:'client_relations',assigneeId:secondManager.id,reason:'Former manager must not recover transferred responsibility.'}),403);
  await call('/operations/'+scopeCase+'/handoff',withAuth(studentCookie,{department:'client_relations',assigneeId:secondStaff.id,reason:'Students cannot manage departmental responsibility.'}),403);
  const single=await call('/operations/'+scopeCase+'/handoff',withAuth(managerCookie,{department:'client_relations',assigneeId:secondStaff.id,reason:'Restore one specific academic case without altering its business state.'}));
  assert.equal(single.data.ownerId,secondStaff.id);
  await call('/academic/commissions/'+scopeCase,{cookie:secondStaffCookie});
  assert.equal((await db.collection('academic_commissions').findOne({id:scopeCase})).status,'specialist_assigned');
  await db.collection('academic_commissions').deleteOne({id:scopeCase});
  const history=await call('/administration/people/'+secondStaff.id+'/history',{cookie:rootCookie});
  assert.ok(history.data.history.some(x=>x.action==='academic_staff_manager_reassigned'));
  await call('/administration/people/'+secondStaff.id+'/history',{cookie:studentCookie},403);
  await call('/administration/people/'+secondStaff.id+'/revoke-sessions',
   withAuth(secondManagerCookie,{reason:'No management authority remains after transfer.'}),403);
  await call('/administration/people/'+secondStaff.id+'/revoke-sessions',
   withAuth(managerCookie,{reason:'Security review after accountable workforce transfer is complete.'}));
  await call('/session',{cookie:secondStaffCookie},401);
  secondStaffCookie=await signIn(secondStaffMail,'SecondStaff2026!');
  await call('/administration/people/'+secondManager.id+'/offboard',
   withAuth(rootCookie,{reason:'Department staffing was transferred; retire now-unused manager account.'}));
  await call('/session',{cookie:secondManagerCookie},401);
  await call('/administration/people/'+secondStaff.id+'/offboard',
   withAuth(managerCookie,{reason:'Offboard this temporary employee after an uneventful assignment handover.'}));
  await call('/session',{cookie:secondStaffCookie},401);
  await call('/administration/people/'+secondStaff.id+'/offboard',
   withAuth(rootCookie,{reason:'Attempt to repeat offboarding decision must fail.'}),409);
  const preserved=await db.collection('academic_audit_events').countDocuments({
   ref:secondStaff.id,action:{$in:['academic_staff_manager_reassigned','academic_person_sessions_revoked','academic_employee_offboarded']}});
  assert.equal(preserved,3);
  assert.equal((await db.collection('academic_accounts').findOne({id:secondStaff.id})).status,'disabled');
  await call('/administration/people/'+secondStaff.id+'/decision',withAuth(rootCookie,{decision:'reactivate'}),409);
  await call('/administration/people/'+secondManager.id+'/decision',withAuth(rootCookie,{decision:'reactivate'}),409);
  // Model an in-flight write that arrives AFTER permanent offboarding.
  // Recovery must return live work to an accountable queue without deleting history.
  const late='IPS-A-LATE-COVERAGE-'+random();
  await db.collection('academic_commissions').insertOne({
   id:late,quoteId:'IPS-Q-LATE-COVERAGE-'+random(),studentId:privateStudent.id,specialistId:'',
   coordinatorId:secondStaff.id,coordinatorManagerId:firstManager.id,
   serviceId:'academic-editing',serviceName:'Academic editing',subject:'Late coverage recovery witness',
   status:'awaiting_payment_integration',paymentStatus:'not_collected',createdAt:new Date(),updatedAt:new Date(),synthetic:true});
  let lateRow;
  for(let i=0;i<35;i++){
   lateRow=await db.collection('academic_commissions').findOne({id:late});
   if(lateRow.coordinatorId===vars.ROOT_EMAIL)break;await sleep(350);
  }
  assert.equal(lateRow.coordinatorId,vars.ROOT_EMAIL);
  assert.equal(lateRow.status,'awaiting_payment_integration');
  assert.equal(lateRow.paymentStatus,'not_collected');
  assert.equal(lateRow.caseOwnershipHistory.at(-1).from,secondStaff.id);
  await call('/academic/commissions/'+late,{cookie:rootCookie});
  await call('/academic/commissions/'+late,{cookie:secondStaffCookie},403);
  await db.collection('academic_commissions').deleteOne({id:late});
 });
 await assertCheck('Documented Specialist rejection is private, role-controlled and queued for written delivery',async()=>{
  // Reuse the fully verified, agreement-signed pending applicant from the previous
  // recovery journey. This retains the real seven-attempt-per-IP registration
  // abuse policy rather than disabling rate limits to satisfy a long CI suite.
  const emailAddr=pendingSpecialistMail;
  const applicant=await db.collection('academic_accounts').findOne({email:emailAddr});
  assert.equal(applicant.status,'pending_review');
  assert.equal(applicant.verified,true);
  assert.equal(applicant.specialistAgreementVersion,SPECIALIST_AGREEMENT.version);
  await call('/administration/people/'+applicant.id+'/decision',withAuth(managerCookie,{
   decision:'reject_specialist',reviewNote:'Client Relations cannot decide Specialist Network professional applications.'}),403);
  await call('/administration/people/'+applicant.id+'/decision',withAuth(rootCookie,{
   decision:'reject_specialist',reviewNote:'Brief.'}),400);
  const reason='IPS Specialist Network could not verify the submitted professional qualification against satisfactory independent evidence.';
  await call('/administration/people/'+applicant.id+'/decision',withAuth(rootCookie,{
   decision:'reject_specialist',applicationVersion:applicant.applicationVersion||1,reviewNote:reason}));
  const record=await db.collection('academic_accounts').findOne({id:applicant.id});
  assert.equal(record.status,'rejected');
  assert.equal(record.approved,false);
  assert.equal(record.credentialReviewDecision,'rejected');
  assert.equal(record.credentialReviewNote,reason);
  await call('/auth/login',{method:'POST',body:{
   email:emailAddr,password:'RecoveredPending2026!'}},403);
  assert.ok(await db.collection('academic_notification_deliveries').findOne({
   accountId:applicant.id,kind:'specialist_application_review',channel:'email'}));
  await call('/administration/people/'+applicant.id+'/decision',withAuth(rootCookie,{
   decision:'approve_specialist',reviewNote:'Cannot undo a rejected professional review silently.',
   credentialEvidenceReviewed:true}),409);
 });
 await assertCheck('Specialist must accept scoped assignment and fee before capacity is reserved',async()=>{
  const specialist=await db.collection('academic_accounts').findOne({email:specialistMail});
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const previous={availabilityStatus:specialist.availabilityStatus,
   maxConcurrentCases:specialist.maxConcurrentCases,turnaroundDays:specialist.turnaroundDays,
   activeAssignments:specialist.activeAssignments};
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'available',maxConcurrentCases:Math.max(2,(previous.activeAssignments||0)+1),
   turnaroundDays:7}});
  const id='IPS-A-CI-OFFER-'+random(),quoteId='IPS-Q-CI-OFFER-'+random(),at=new Date();
  const baseJob={
   id,quoteId,studentId:student.id,specialistId:'',
   serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',
   subject:'Review of student-owned research text',academicLevel:'Undergraduate',
   requirements:'Only legitimate editorial guidance on the student-owned text.',
   deliverables:'Tracked feedback on a permitted independent academic draft.',
   deadline:new Date(Date.now()+19*86400000).toISOString().slice(0,10),priceMinor:35000,currency:'PLN',
   paymentStatus:'synthetic_test_only',evaluationPayment:true,
   status:'ready_for_assignment',revisionCount:0,createdAt:at,updatedAt:at,
   milestones:[{name:'Specialist assignment',status:'pending',at:null}]
  };
  await db.collection('academic_commissions').insertOne({...baseJob});
  const offerBody={specialistId:specialist.id,feeMinor:12000,
   terms:'A voluntary editorial consultation. Seven day turnaround, one feedback revision, no ghostwriting.'};
  // Root can retract an outstanding voluntary offer in a single governed action:
  // no Specialist capacity is reserved, and late acceptance must be rejected.
  const pendingId='IPS-A-CI-PENDING-ROOT-'+random();
  await db.collection('academic_commissions').insertOne({...baseJob,
   id:pendingId,quoteId:'IPS-Q-CI-PENDING-ROOT-'+random()});
  // Combined scope needs every approved service; a partial match is not enough.
  const combinedId='IPS-A-CI-COMBINED-'+random();
  await db.collection('academic_commissions').insertOne({...baseJob,id:combinedId,
   quoteId:'IPS-Q-CI-COMBINED-'+random(),serviceIds:['academic-editing','translation']});
  await call('/academic/commissions/'+combinedId+'/assignment-offer',withAuth(rootCookie,offerBody),409);
  await call('/academic/commissions/'+combinedId+'/assign',withAuth(rootCookie,{specialistId:specialist.id}),409);
  assert.ok(!(await call('/operations/available-specialists?commissionId='+combinedId,{cookie:rootCookie}))
   .data.specialists.some(x=>x.id===specialist.id));
  await call('/operations/available-specialists?commissionId='+combinedId,{cookie:studentCookie},403);
  assert.equal((await db.collection('academic_commissions').findOne({id:combinedId})).status,'ready_for_assignment');
  const escalation='/operations/'+combinedId+'/allocation-escalate';
  const recovery={reason:'No available professional covers the complete fictional scope. Root review of alternative coverage is required.'};
  await call(escalation,withAuth(studentCookie,recovery),403);
  await call(escalation,withAuth(managerCookie,recovery),403);
  const first=(await call(escalation,withAuth(rootCookie,recovery))).data;
  assert.equal(first.alreadyEscalated,false);
  assert.equal((await call(escalation,withAuth(rootCookie,recovery))).data.alreadyEscalated,true);
  const exception=await db.collection('academic_notifications').findOne({accountId:vars.ROOT_EMAIL,kind:'allocation_unavailable',ref:combinedId});
  assert.ok(exception?.allocationReview);
  assert.equal(exception.allocationReview.feasibility.availableCount,0);
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:combinedId,action:'academic_allocation_escalated'}),1);
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({notificationId:exception.id}),1);
  assert.equal((await db.collection('academic_commissions').findOne({id:combinedId})).status,'ready_for_assignment');
  const queues=(await call('/administration/queues',{cookie:rootCookie})).data.queues;
  assert.ok(queues.some(q=>q.department==='governance'&&q.items.some(x=>x.id===exception.id)));
  console.log('SCENARIO WITNESS A03: no fully qualified capacity creates one durable Root exception and no assignment or payment');
  await db.collection('academic_notification_deliveries').deleteMany({notificationId:exception.id});
  await db.collection('academic_notifications').deleteOne({id:exception.id});
  await db.collection('academic_commissions').updateOne({id:combinedId},{$set:{serviceIds:['academic-editing','thesis-dissertation']}});
  assert.ok((await call('/operations/available-specialists?commissionId='+combinedId,{cookie:rootCookie}))
   .data.specialists.some(x=>x.id===specialist.id));
  await call('/academic/commissions/'+combinedId+'/assignment-offer',withAuth(rootCookie,offerBody),201);
  const combinedOffer=(await call('/academic/assignment-offers',{cookie:specialistCookie})).data.offers.find(x=>x.id===combinedId);
  assert.deepEqual(combinedOffer.serviceIds,['academic-editing','thesis-dissertation']);
  await call('/academic/commissions/'+combinedId+'/assignment-withdraw',withAuth(rootCookie,{
   reason:'Fictional combined-scope witness completed before any acceptance.',
   offerVersion:combinedOffer.offerVersion,offeredSpecialistId:specialist.id}));
  await db.collection('academic_commissions').deleteOne({id:combinedId});
  await call('/academic/commissions/'+pendingId+'/assignment-offer',
   withAuth(rootCookie,offerBody),201);
  // Real recovery sweep: incompatible offer is withdrawn; valid offer survives.
  const invalidId='IPS-A-CI-INELIGIBLE-'+random();
  await db.collection('academic_commissions').insertOne({...baseJob,id:invalidId,
   quoteId:'IPS-Q-CI-INELIGIBLE-'+random(),serviceIds:['academic-editing','translation'],
   status:'awaiting_specialist_acceptance',assignmentVersion:1,
   assignmentOffer:{specialistId:specialist.id,version:1,feeMinor:12000,
    terms:offerBody.terms,createdAt:at,expiresAt:new Date(Date.now()+3600000)}});
  let invalid;
  for(let i=0;i<45;i++){
   invalid=await db.collection('academic_commissions').findOne({id:invalidId});
   if(invalid?.status==='ready_for_assignment')break;
   await sleep(250);
  }
  assert.equal(invalid?.status,'ready_for_assignment','Real eligibility worker must withdraw incompatible pending offer');
  assert.equal(invalid.assignmentHistory.at(-1).decision,'withdrawn_for_coverage');
  assert.equal(invalid.assignmentOffer,undefined);
  const survived=await db.collection('academic_commissions').findOne({id:pendingId});
  assert.equal(survived.status,'awaiting_specialist_acceptance','Eligible offer must survive the actual recovery sweep');
  assert.equal(survived.assignmentOffer.specialistId,specialist.id);
  assert.equal(survived.assignmentOffer.version,1);
  assert.equal((await call('/academic/assignment-offers',{cookie:specialistCookie})).data.offers.find(x=>x.id===pendingId)?.offerVersion,1);
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,previous.activeAssignments);
  await db.collection('academic_commissions').deleteOne({id:invalidId});
  await call('/operations/'+pendingId+'/takeover',withAuth(rootCookie,{}),409);
  const takeoverSnapshot={expectedStatus:'awaiting_specialist_acceptance',expectedAssignmentVersion:1,
   expectedSpecialistId:'',expectedOfferedSpecialistId:specialist.id,confirmedAssignmentChange:true};
  await call('/operations/'+pendingId+'/takeover',withAuth(rootCookie,{...takeoverSnapshot,expectedAssignmentVersion:0}),409);
  assert.equal((await db.collection('academic_commissions').findOne({id:pendingId})).status,'awaiting_specialist_acceptance');
  const quick=await call('/operations/'+pendingId+'/takeover',withAuth(rootCookie,takeoverSnapshot));
  assert.equal(quick.data.commission.status,'root_in_progress');
  const withdrawn=await db.collection('academic_commissions').findOne({id:pendingId});
  assert.equal(withdrawn.assignmentOffer,undefined,
   'Root takeover must atomically revoke the pending assignment offer');
  assert.equal(withdrawn.assignmentHistory.at(-1).decision,'withdrawn_by_root');
  assert.equal(withdrawn.assignmentHistory.at(-1).specialistId,specialist.id);
  await call('/academic/commissions/'+pendingId+'/assignment-decision',
   withAuth(specialistCookie,{decision:'accept',offerVersion:1}),409);
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,
   previous.activeAssignments,'Revoking an unaccepted offer cannot consume Specialist capacity');
  assert.ok(!(await call('/academic/assignment-offers',{cookie:specialistCookie}))
   .data.offers.some(x=>x.id===pendingId),'Withdrawn offer must disappear from Specialist inbox');
  await db.collection('academic_commissions').deleteOne({id:pendingId});
  const coverageId='IPS-A-CI-PAUSE-'+random();
  await db.collection('academic_commissions').insertOne({...baseJob,id:coverageId,quoteId:'IPS-Q-CI-PAUSE-'+random()});
  await call('/academic/commissions/'+coverageId+'/assignment-offer',withAuth(rootCookie,offerBody),201);
  await call('/administration/people/'+specialist.id+'/pause-allocations',
   withAuth(managerCookie,{reason:'Unauthorized Client Relations allocation pause.'}),403);
  const paused=await call('/administration/people/'+specialist.id+'/pause-allocations',
   withAuth(rootCookie,{reason:'Specialist leave coverage pauses new allocations and preserves accepted obligations.'}));
  assert.equal(paused.data.withdrawn,1);
  assert.equal((await db.collection('academic_commissions').findOne({id:coverageId})).status,'ready_for_assignment');
  await call('/academic/commissions/'+coverageId+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:1}),409);
  await call('/administration/people/'+specialist.id+'/offboard',
   withAuth(rootCookie,{reason:'Offboarding must not orphan the earlier accepted academic commission.'}),409);
  const continuity=await call('/administration/people/'+specialist.id+'/specialist-continuity',{cookie:rootCookie});
  assert.ok(continuity.data.activeCount>=1);
  assert.equal(continuity.data.mayOffboard,false);
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'available',maxConcurrentCases:Math.max(2,(previous.activeAssignments||0)+1),turnaroundDays:7}});
  await call('/academic/commissions/'+coverageId+'/assignment-offer',withAuth(rootCookie,offerBody),201);
  const withdrawReason='Confirmed withdrawal of the unaccepted offer following changed coverage.';
  const withdrawalEndpoint='/academic/commissions/'+coverageId+'/assignment-withdraw';
  await call(withdrawalEndpoint,withAuth(rootCookie,{reason:withdrawReason}),400);
  await call(withdrawalEndpoint,withAuth(rootCookie,{reason:withdrawReason,offerVersion:1,offeredSpecialistId:specialist.id}),409);
  await call(withdrawalEndpoint,withAuth(rootCookie,{reason:withdrawReason,offerVersion:2,offeredSpecialistId:'SPC-UNRELATED'}),409);
  await call(withdrawalEndpoint,withAuth(managerCookie,{reason:withdrawReason,offerVersion:2,offeredSpecialistId:specialist.id}),403);
  const retained=await db.collection('academic_commissions').findOne({id:coverageId});
  assert.equal(retained.status,'awaiting_specialist_acceptance');
  assert.equal(retained.assignmentOffer.version,2);
  assert.equal(retained.assignmentOffer.specialistId,specialist.id);
  await call(withdrawalEndpoint,withAuth(rootCookie,{reason:withdrawReason,offerVersion:2,offeredSpecialistId:specialist.id}));
  assert.equal((await db.collection('academic_commissions').findOne({id:coverageId})).assignmentHistory.at(-1).version,2);
  console.log('SCENARIO WITNESS A13: stale or unauthorized withdrawal cannot cancel a replacement offer');
  await call('/academic/commissions/'+coverageId+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:2}),409);
  await db.collection('academic_commissions').deleteOne({id:coverageId});
  await call('/academic/commissions/'+id+'/assignment-offer',
   withAuth(staffCookie,offerBody),403);
  await call('/academic/commissions/'+id+'/assignment-decision',
   withAuth(studentCookie,{decision:'accept'}),403);
  const offerEndpoint='/academic/commissions/'+id+'/assignment-offer';
  await call(offerEndpoint,withAuth(rootCookie,{...offerBody,feeMinor:baseJob.priceMinor+1}),400);
  assert.equal((await db.collection('academic_commissions').findOne({id})).status,'ready_for_assignment');
  assert.equal(await db.collection('academic_specialist_compensation').countDocuments({commissionId:id}),0);
  console.log('SCENARIO WITNESS A19: over-quotation Specialist fee denied before an offer or compensation record');
  const simultaneous=await Promise.all([request(offerEndpoint,withAuth(rootCookie,offerBody)),
   request(offerEndpoint,withAuth(rootCookie,{...offerBody,terms:'Competing allocation terms must not overwrite an existing voluntary offer.'}))]);
  assert.deepEqual(simultaneous.map(x=>x.status).sort((a,b)=>a-b),[201,409]);
  const sent=simultaneous.find(x=>x.status===201);
  assert.equal(sent.data.status,'awaiting_specialist_acceptance');
  const winningTerms=simultaneous[0].status===201?offerBody.terms:'Competing allocation terms must not overwrite an existing voluntary offer.';
  const issued=await db.collection('academic_commissions').findOne({id});
  assert.equal(issued.assignmentOffer.version,1);assert.equal(issued.assignmentOffer.terms,winningTerms);
  assert.equal(await db.collection('academic_audit_events').countDocuments({ref:id,action:'academic_specialist_offer_issued'}),1);
  console.log('SCENARIO WITNESS A11: two simultaneous allocation attempts create exactly one versioned offer');
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,
   previous.activeAssignments,'Sending offer must not reserve capacity');
  const offered=await call('/academic/assignment-offers',{cookie:specialistCookie});
  assert.ok(offered.data.offers.some(x=>x.id===id&&x.feeMinor===12000&&x.offerVersion===1));
  await call('/academic/commissions/'+id+'/assignment-decision',withAuth(specialistCookie,{
   decision:'decline',offerVersion:1,reason:'I cannot meet this required time frame.'}));
  assert.equal((await db.collection('academic_commissions').findOne({id})).status,'ready_for_assignment');
  await call('/academic/commissions/'+id+'/assignment-offer',withAuth(rootCookie,offerBody),201);
  await call('/academic/commissions/'+id+'/assignment-decision',withAuth(specialistCookie,{decision:'accept'}),400);
  await call('/academic/commissions/'+id+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:1}),409);
  await call('/academic/commissions/'+id+'/assignment-decision',withAuth(specialistCookie,{decision:'decline',offerVersion:1,reason:'Stale offer must not change the new assignment.'}),409);
  const accept=await call('/academic/commissions/'+id+'/assignment-decision',
   withAuth(specialistCookie,{decision:'accept',offerVersion:2}));
  assert.equal(accept.data.accepted,true);
  const job=await db.collection('academic_commissions').findOne({id});
  assert.equal(job.specialistId,specialist.id);
  assert.equal(job.assignmentTermsAcceptedAt instanceof Date,true);
  assert.equal(job.specialistFeeMinor,12000);
  const terms=await db.collection('academic_specialist_compensation').findOne({commissionId:id});
  assert.equal(terms.status,'accepted');
  assert.equal(terms.proposedFeeMinor,12000);
  assert.equal(job.acceptedAssignment.version,2);
  assert.equal(job.acceptedAssignment.terms,offerBody.terms);
  assert.equal(job.assignmentFeeProjectionPending,false);
  // Synthetic CI only: interrupt the accepted fee projection and let the real worker recover it.
  await db.collection('academic_specialist_compensation').deleteOne({commissionId:id});
  await db.collection('academic_commissions').updateOne({id},{$set:{assignmentFeeProjectionPending:true}});
  let recoveredFee;
  for(let i=0;i<30;i++){
   recoveredFee=await db.collection('academic_specialist_compensation').findOne({commissionId:id});
   if(recoveredFee)break;await sleep(300);
  }
  assert.equal(recoveredFee?.proposedFeeMinor,12000);
  assert.equal(recoveredFee?.specialistId,specialist.id);
  assert.equal(await db.collection('academic_specialist_compensation').countDocuments({commissionId:id}),1);
  await call('/finance/compensation/'+id+'/propose',withAuth(rootCookie,{
   feeMinor:10000,reason:'Unauthorized attempt to rewrite an accepted contract.'}),409);
  const client=await call('/academic/commissions/'+id,{cookie:studentCookie});
  assert.ok(!JSON.stringify(client.data).includes('12000'),
   'Student must not see confidential Specialist fees');
  await call('/academic/commissions/'+id+'/assignment-decision',
   withAuth(specialistCookie,{decision:'accept',offerVersion:2}),409);
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,
   previous.activeAssignments+1);
  // Simulate process loss after a reserved slot but before the exact offer acceptance.
  const interruptedId='IPS-A-CI-INTERRUPTED-'+random();
  await db.collection('academic_commissions').insertOne({...baseJob,id:interruptedId,
   quoteId:'IPS-Q-CI-INTERRUPTED-'+random()});
  // Temporarily raise capacity to permit a pending test offer without touching existing jobs.
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'available',maxConcurrentCases:Math.max(3,(previous.activeAssignments||0)+2),turnaroundDays:7}});
  await call('/academic/commissions/'+interruptedId+'/assignment-offer',withAuth(rootCookie,offerBody),201);
  const oldReservation={id:'RES-TEST-'+random(),commissionId:interruptedId,
   specialistId:specialist.id,mode:'offer',version:1,createdAt:new Date(Date.now()-180000),
   expiresAt:new Date(Date.now()-60000)};
  await db.collection('academic_accounts').updateOne({id:specialist.id},{
   $inc:{activeAssignments:1,capacityRevision:1},$push:{allocationReservations:oldReservation}});
  let recovered;
  for(let i=0;i<35;i++){
   recovered=await db.collection('academic_accounts').findOne({id:specialist.id});
   if(!recovered.allocationReservations?.some(r=>r.id===oldReservation.id)&&
    recovered.activeAssignments===previous.activeAssignments+1)break;
   await sleep(350);
  }
  assert.ok(!recovered.allocationReservations?.some(r=>r.id===oldReservation.id));
  assert.equal(recovered.activeAssignments,previous.activeAssignments+1);
  assert.equal((await db.collection('academic_commissions').findOne({id:interruptedId})).status,'ready_for_assignment');
  await call('/academic/commissions/'+interruptedId+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:1}),409);
  await db.collection('academic_commissions').deleteOne({id:interruptedId});
  // Two simultaneous acceptances compete for exactly one remaining slot.
  const contenders=['IPS-A-CI-SLOT-A-'+random(),'IPS-A-CI-SLOT-B-'+random()];
  for(const cid of contenders){
   await db.collection('academic_commissions').insertOne({...baseJob,id:cid,quoteId:'IPS-Q-CI-SLOT-'+random()});
   await call('/academic/commissions/'+cid+'/assignment-offer',withAuth(rootCookie,offerBody),201);
  }
  await call('/specialist/availability',{method:'PATCH',cookie:specialistCookie,body:{
   availabilityStatus:'available',maxConcurrentCases:(previous.activeAssignments||0)+2,turnaroundDays:7}});
  const competing=await Promise.all(contenders.map(cid=>request('/academic/commissions/'+cid+'/assignment-decision',
   withAuth(specialistCookie,{decision:'accept',offerVersion:1}))));
  assert.deepEqual(competing.map(x=>x.status).sort((a,b)=>a-b),[200,409]);
  assert.equal(await db.collection('academic_commissions').countDocuments({id:{$in:contenders},status:'specialist_assigned'}),1);
  assert.equal(await db.collection('academic_specialist_compensation').countDocuments({commissionId:{$in:contenders}}),1);
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,(previous.activeAssignments||0)+2);
  await db.collection('academic_commissions').deleteMany({id:{$in:contenders}});
  await db.collection('academic_specialist_compensation').deleteMany({commissionId:{$in:contenders}});
  // S15: an accepted professional reports a deadline concern; management
  // must record the continuation plan without changing the actual terms.
  const coverageEndpoint='/academic/commissions/'+id+'/coverage-request';
  const concern={assignmentVersion:2,reason:'The accepted deadline may be at risk; I request documented coverage planning before any contractual change.'};
  await call(coverageEndpoint,withAuth(studentCookie,concern),403);
  await call(coverageEndpoint,withAuth(specialistCookie,{...concern,assignmentVersion:1}),409);
  const cov=(await call(coverageEndpoint,withAuth(specialistCookie,concern),201)).data;
  assert.equal((await call(coverageEndpoint,withAuth(specialistCookie,concern))).data.requestId,cov.requestId);
  const covNotice=await db.collection('academic_notifications').findOne({accountId:vars.ROOT_EMAIL,kind:'specialist_coverage',ref:cov.requestId});
  assert.ok(covNotice?.id);
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({notificationId:covNotice.id}),1);
  const covReview='/operations/'+id+'/coverage-review';
  const plan={requestId:cov.requestId,note:'Reviewed viable existing coverage; agreed date remains unchanged while IPS monitors progress.'};
  await call(covReview,withAuth(managerCookie,plan),403);
  await call(covReview,withAuth(rootCookie,{...plan,requestId:'STALE'}),409);
  await call(covReview,withAuth(rootCookie,plan));
  const covered=await db.collection('academic_commissions').findOne({id});
  assert.equal(covered.specialistCoverageRequest.status,'reviewed');
  assert.equal(covered.deadline,baseJob.deadline);assert.equal(covered.status,'specialist_assigned');
  assert.ok(!JSON.stringify((await call('/academic/commissions/'+id,{cookie:studentCookie})).data).includes(concern.reason));
  console.log('SCENARIO WITNESS S15: current Specialist reports deadline risk; one durable alert and explicit review preserve the accepted terms');
  {
   const progressRoute='/operations/'+id+'/coverage-escalate',progress={assignmentVersion:2,expectedSpecialistId:specialist.id,
    reason:'Fictional delivery review: written follow-up received no Specialist progress response; investigate coverage.'};
   await call(progressRoute,withAuth(studentCookie,progress),403);
   await call(progressRoute,withAuth(specialistCookie,progress),403);
   await call(progressRoute,withAuth(managerCookie,progress),403);
   await call(progressRoute,withAuth(rootCookie,{...progress,assignmentVersion:1}),409);
   const escalated=(await call(progressRoute,withAuth(rootCookie,progress),201)).data;
   assert.equal((await call(progressRoute,withAuth(rootCookie,progress))).data.requestId,escalated.requestId);
   const risk=await db.collection('academic_commissions').findOne({id});
   assert.equal(risk.specialistCoverageRequest.source,'ips_delivery');
   assert.equal(risk.specialistCoverageRequest.status,'pending');
   for(const k of ['specialistId','assignmentVersion','deadline','paymentStatus','acceptedAssignment'])assert.deepEqual(risk[k],covered[k]);
   const progressAlert=await db.collection('academic_notifications').findOne({accountId:vars.ROOT_EMAIL,kind:'specialist_coverage',ref:escalated.requestId});
   assert.match(progressAlert.message,/IPS Academic Delivery escalated/);
   assert.equal(await db.collection('academic_notification_deliveries').countDocuments({notificationId:progressAlert.id}),1);
   assert.ok(!JSON.stringify((await call('/academic/commissions/'+id,{cookie:studentCookie})).data).includes(progress.reason));
   const progressQueue=await call('/administration/queues',{cookie:rootCookie});
   assert.ok(progressQueue.data.queues.flatMap(q=>q.items).some(x=>x.id===id&&x.attention?.includes('documented progress concern')));
   await call(covReview,withAuth(rootCookie,{requestId:escalated.requestId,note:'Fictional accountable review completed; preserve accepted terms while reviewing continuity.'}));
   console.log('SCENARIO WITNESS W15: documented IPS non-response escalation creates one durable review alert; stale and unauthorized attempts denied; accepted assignment and terms preserved');
  }
  // R12/A17: transfer an already accepted voluntary assignment to Root;
  // the former Specialist must lose case access, not their earned agreement.
  const snapshot={expectedStatus:'specialist_assigned',expectedAssignmentVersion:2,
   expectedSpecialistId:specialist.id,expectedOfferedSpecialistId:'',confirmedAssignmentChange:true};
  const takeover='/operations/'+id+'/takeover';
  await call(takeover,withAuth(rootCookie,{}),409);
  await call(takeover,withAuth(rootCookie,{...snapshot,expectedAssignmentVersion:1}),409);
  await call(takeover,withAuth(managerCookie,snapshot),403);
  const assumed=await call(takeover,withAuth(rootCookie,snapshot));
  assert.equal(assumed.data.commission.status,'root_in_progress');
  assert.equal(assumed.data.commission.specialistId,'');
  const retainedAgreement=await db.collection('academic_commissions').findOne({id});
  assert.equal(retainedAgreement.acceptedAssignment.version,2);
  assert.equal(retainedAgreement.acceptedAssignment.specialistId,specialist.id);
  assert.equal(retainedAgreement.acceptedAssignment.feeMinor,12000);
  assert.equal((await db.collection('academic_specialist_compensation').findOne({commissionId:id})).id,recoveredFee.id);
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments,previous.activeAssignments);
  await call('/academic/commissions/'+id,{cookie:specialistCookie},403);
  await call('/academic/commissions/'+id,{cookie:studentCookie});
  console.log('SCENARIO WITNESS A17 R12: confirmed Root takeover of accepted assignment retains fee obligation and revokes case access');
  // An in-flight upload from a former assignment must not publish after
  // the same Specialist independently accepts a later assignment version.
  const raceId='IPS-A-CI-ASSIGNMENT-UPLOAD-'+random();
  await db.collection('academic_commissions').insertOne({...baseJob,id:raceId,quoteId:'IPS-Q-CI-ASSIGNMENT-UPLOAD-'+random()});
  try{
   const jp='/academic/commissions/'+raceId,terms={...offerBody,feeMinor:5000};
   await call(jp+'/assignment-offer',withAuth(rootCookie,terms),201);
   await call(jp+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:1}));
   for(const [index,transport] of ['json','binary','operations'].entries()){
    const version=index+1,marker='IPS_ASSIGNMENT_UPLOAD_RACE_'+random(),filename='stale-'+transport+'-assignment.txt';
    const bytes=Buffer.from('Fictional previous assignment feedback '+marker);
    const gate=mockScanner.pauseNext(marker);
    const pending=transport==='binary'?fetch(url+'/api'+jp+'/submission-binary',{method:'POST',
     headers:{Cookie:specialistCookie,Origin:url,'Content-Type':'application/octet-stream','X-IPS-File-Name':filename,'X-IPS-File-Type':'text/plain'},
     body:bytes,signal:AbortSignal.timeout(14000)}).then(async response=>({status:response.status,data:await response.json()})):
     request(transport==='operations'?'/operations/'+raceId+'/upload':jp+'/submission',withAuth(specialistCookie,{
      filename,mime:'text/plain',purpose:'deliverable',data:bytes.toString('base64')}));
    // Attach rejection handler immediately; finally always releases the scanner.
    pending.catch(()=>{});
    try{
     await Promise.race([gate.arrived,sleep(6000).then(()=>{throw Error('Timed out waiting for '+transport+' scan barrier')})]);
     await call('/operations/'+raceId+'/reallocate',withAuth(rootCookie,{expectedStatus:'specialist_assigned',
      expectedAssignmentVersion:version,expectedSpecialistId:specialist.id,confirmedAssignmentChange:true,
      reason:'Fictional controlled reassignment during the previous document security scan.'}));
     const offer=await call(jp+'/assignment-offer',withAuth(rootCookie,terms),201);
     assert.equal(offer.data.offerVersion,version+1);
     await call(jp+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:version+1}));
    }finally{gate.release()}
    const stale=await pending;
    assert.equal(stale.status,409,transport+' must not submit previous assignment bytes after same Specialist reaccepts');
    const active=await db.collection('academic_commissions').findOne({id:raceId});
    assert.equal(active.status,'specialist_assigned');assert.equal(active.assignmentVersion,version+1);
    assert.equal(active.pendingFileId,undefined);
    assert.equal(await db.collection('academic_private_files').countDocuments({commissionId:raceId,filename}),0);
    assert.equal(await db.collection('academic_document_blobs.files').countDocuments({'metadata.commissionId':raceId,filename}),0);
   }
   console.log('SCENARIO WITNESS A17 W09: all three document transports reject old assignment uploads after same Specialist voluntarily reaccepts');
  }finally{
   await db.collection('academic_private_files').deleteMany({commissionId:raceId});
   await db.collection('academic_commissions').deleteOne({id:raceId});
   await db.collection('academic_specialist_compensation').deleteOne({commissionId:raceId});
   await db.collection('academic_specialist_replacement_compensation').deleteMany({commissionId:raceId});
   await db.collection('academic_accounts').updateOne({id:specialist.id},{$set:{activeAssignments:previous.activeAssignments}});
  }
  // Distinct replacement commission: preserve the first fee and private
  // correspondence, qualify a separately accepted second professional.
  const replacementId='IPS-A-CI-REPLACE-'+random(),replacementSpecialistId='SPC-REPLACE-'+random().toUpperCase();
  const replacementMail=emailFor('replacement-specialist'),replacementAt=new Date();
  await db.collection('academic_accounts').insertOne({id:replacementSpecialistId,email:replacementMail,
   name:'Fictional replacement professional',role:'specialist',status:'active',verified:true,approved:true,
   passwordHash:hashPassword('ReplacementRestoreTest2027!'),sessionVersion:1,specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   expertise:['academic-editing'],availabilityStatus:'available',maxConcurrentCases:1,activeAssignments:0,
   turnaroundDays:5,contactPreference:'workspace',createdAt:replacementAt,updatedAt:replacementAt});
  // The actual server verifies a genuine signed evaluation session and live DB
  // role. This fixture avoids exceeding the independently tested login throttle.
  const replacementCookie='ips_academic_session='+createSecurity(vars,{sandbox:true}).issue({role:'specialist',id:replacementSpecialistId,version:1});
  await db.collection('academic_commissions').insertOne({...baseJob,id:replacementId,quoteId:'IPS-Q-CI-REPLACE-'+random(),
   subject:'Fictional replacement recovery witness'});
  let recoveryReady=false;
  try{
   const endpoint='/academic/commissions/'+replacementId;
   await call(endpoint+'/assignment-offer',withAuth(rootCookie,offerBody),201);
   await call(endpoint+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:1}));
   const oldFee=await db.collection('academic_specialist_compensation').findOne({commissionId:replacementId});
   assert.equal(oldFee.proposedFeeMinor,12000);
   const privateMessage='Fictional confidential former Specialist coordination, not intended for any replacement professional.';
   await call(endpoint+'/messages',withAuth(specialistCookie,{body:privateMessage}),201);
   const reference=(await call('/operations/'+replacementId+'/upload',withAuth(studentCookie,{
    filename:'replacement-reference.txt',mime:'text/plain',purpose:'reference',data:Buffer.from('Student-owned fictional reference material for the same academic commission.').toString('base64')}),201)).data.file;
   const research='/operations/'+replacementId+'/research-data';
   const extract=Buffer.from('Fictional aggregate only: five responses in Group A and seven responses in Group B. No identifiers or keys.');
   const postResearch=async(cookie,classification,permission)=>fetch(url+'/api'+research,{method:'POST',
    headers:{Origin:url,Cookie:cookie,'Content-Type':'application/octet-stream',
     'X-IPS-File-Name':'fictional-aggregate.txt','X-IPS-File-Type':'text/plain',
     'X-IPS-Research-Classification':classification,'X-IPS-Research-Minimized':'true','X-IPS-Research-Permission':permission},
    body:extract});
   assert.equal((await postResearch(studentCookie,'contains_identifiers','true')).status,400);
   assert.equal((await postResearch(studentCookie,'deidentified','false')).status,400);
   assert.equal((await postResearch(otherCookie,'deidentified','true')).status,403);
   assert.equal(await db.collection('academic_research_references').countDocuments({commissionId:replacementId}),0);
   const privateUpload=await postResearch(studentCookie,'deidentified','true');
   assert.equal(privateUpload.status,201);
   const savedResearch=(await privateUpload.json()).file, researchFile=research+'/'+savedResearch.id;
   const restrictedStored=await db.collection('academic_research_references').findOne({id:savedResearch.id});
   assert.deepEqual([restrictedStored.declaration.classification,restrictedStored.declaration.minimized,
    restrictedStored.declaration.permissionConfirmed,restrictedStored.grant],['deidentified',true,true,null]);
   assert.equal((await call(research,{cookie:specialistCookie})).data.files.length,0);
   await call(researchFile,{cookie:specialistCookie},403);
   await call(researchFile,{cookie:managerCookie},403);
   await call('/academic/files/'+savedResearch.id,{cookie:specialistCookie},404);
   const accessBody={decision:'share',sha256:savedResearch.sha256,grantRevision:0,authorizedSharing:true};
   await call(researchFile+'/access',withAuth(studentCookie,{...accessBody,authorizedSharing:false}),400);
   await call(researchFile+'/access',withAuth(specialistCookie,accessBody),403);
   const sharedResearch=(await call(researchFile+'/access',withAuth(studentCookie,accessBody))).data.file;
   assert.equal(sharedResearch.shared,true);assert.equal(sharedResearch.grantRevision,1);
   await call(researchFile+'/access',withAuth(studentCookie,accessBody),409);
   const initialDownload=await fetch(url+'/api'+researchFile,{headers:{Cookie:specialistCookie}});
   assert.equal(initialDownload.status,200);assert.deepEqual(Buffer.from(await initialDownload.arrayBuffer()),extract);
   assert.equal(initialDownload.headers.get('x-content-sha256'),savedResearch.sha256);
   const draft=(await call(endpoint+'/submission',withAuth(specialistCookie,{
    filename:'former-private-draft.txt',mime:'text/plain',data:Buffer.from('Unapproved fictional editorial draft from the former Specialist.').toString('base64')}),201)).data;
   await call(endpoint+'/quality',withAuth(rootCookie,{fileId:draft.submissionId,decision:'return_for_correction',note:'Fictional QA returned the draft for further author-owned editorial corrections.'}));
   const replaceEndpoint='/operations/'+replacementId+'/reallocate';
   const replaceBody={expectedStatus:'correction_requested',expectedAssignmentVersion:1,expectedSpecialistId:specialist.id,
    confirmedAssignmentChange:true,reason:'Former Specialist cannot complete the accepted correction. Return to allocation while preserving accepted fees.'};
   await call(replaceEndpoint,withAuth(managerCookie,replaceBody),403);
   await call(replaceEndpoint,withAuth(rootCookie,{...replaceBody,confirmedAssignmentChange:false}),400);
   await call(replaceEndpoint,withAuth(rootCookie,{...replaceBody,expectedAssignmentVersion:2}),409);
   const changed=(await call(replaceEndpoint,withAuth(rootCookie,replaceBody))).data.commission;
   assert.equal(changed.status,'ready_for_assignment');assert.equal(changed.specialistId,'');
   assert.equal(changed.assignmentReplacementHistory[0].compensationRecordId,oldFee.id);
   assert.equal(changed.deadline,baseJob.deadline);assert.equal(changed.priceMinor,baseJob.priceMinor);
   await call(endpoint,{cookie:specialistCookie},403);
   await call('/academic/files/'+draft.submissionId,{cookie:specialistCookie},403);
   await call(endpoint+'/assignment-offer',withAuth(rootCookie,{...offerBody,specialistId:replacementSpecialistId,feeMinor:baseJob.priceMinor}),400);
   const nextTerms={specialistId:replacementSpecialistId,feeMinor:14000,terms:'Voluntary replacement editorial corrections with preserved client scope and a separate agreed fee.'};
   await call(endpoint+'/assignment-offer',withAuth(rootCookie,nextTerms),201);
   await call(endpoint+'/assignment-decision',withAuth(specialistCookie,{decision:'accept',offerVersion:2}),409);
   await call(endpoint+'/assignment-decision',withAuth(replacementCookie,{decision:'accept',offerVersion:2}));
   const newJob=await db.collection('academic_commissions').findOne({id:replacementId});
   assert.equal(newJob.specialistId,replacementSpecialistId);assert.equal(newJob.acceptedAssignment.version,2);
   await call(researchFile,{cookie:specialistCookie},403);
   assert.equal((await call(research,{cookie:replacementCookie})).data.files.length,0);
   await call(researchFile,{cookie:replacementCookie},403);
   const revoke=(await call(researchFile+'/access',withAuth(studentCookie,{decision:'revoke',
    sha256:savedResearch.sha256,grantRevision:1}))).data.file;
   assert.equal(revoke.shared,false);
   const regrant=(await call(researchFile+'/access',withAuth(studentCookie,{...accessBody,grantRevision:2}))).data.file;
   assert.equal(regrant.shared,true);
   const finalResearch=await fetch(url+'/api'+researchFile,{headers:{Cookie:replacementCookie}});
   assert.equal(finalResearch.status,200);assert.deepEqual(Buffer.from(await finalResearch.arrayBuffer()),extract);
   await browserCase?.researchProof({origin:url,student:studentCookie,specialist:replacementCookie,commissionId:replacementId,originalId:savedResearch.id});
   await call(researchFile+'/access',withAuth(studentCookie,{decision:'revoke',
    sha256:savedResearch.sha256,grantRevision:3}));
   await call(researchFile,{cookie:replacementCookie},403);
   const privacy=await db.collection('academic_research_references').findOne({id:savedResearch.id});
   assert.deepEqual(privacy.grantHistory.map(e=>[e.decision,e.assignmentVersion??null]),
    [['share',1],['revoke',null],['share',2],['revoke',null]]);
   assert.equal(privacy.grant,null);
   console.log('SCENARIO WITNESS W19: identifiable and unpermitted declarations rejected; minimum fictional extract private by default; exact authorized assignment grant, byte verification, automatic loss at replacement, fresh consent and revocation proven.');

   const nextFee=await db.collection('academic_specialist_replacement_compensation').findOne({commissionId:replacementId,assignmentVersion:2});
   assert.equal(nextFee.proposedFeeMinor,14000);assert.equal(nextFee.specialistId,replacementSpecialistId);
   assert.equal((await db.collection('academic_specialist_compensation').findOne({commissionId:replacementId})).id,oldFee.id);
   const oldView=(await call('/finance/compensation/'+replacementId,{cookie:specialistCookie})).data;
   const newView=(await call('/finance/compensation/'+replacementId,{cookie:replacementCookie})).data;
   assert.equal(oldView.agreements.length,1);assert.equal(oldView.proposal.recordId,oldFee.id);
   assert.equal(newView.agreements.length,1);assert.equal(newView.proposal.recordId,nextFee.id);
   assert.equal((await call('/finance/compensation/'+replacementId,{cookie:rootCookie})).data.agreements.length,2);
   await call('/finance/compensation/'+replacementId,{cookie:studentCookie},403);
   assert.ok(!(await call(endpoint+'/messages',{cookie:replacementCookie})).data.messages.some(x=>x.body===privateMessage));
   await call('/academic/files/'+draft.submissionId,{cookie:replacementCookie},403);
   assert.ok(!(await call(endpoint+'/files',{cookie:replacementCookie})).data.files.some(x=>x.id===draft.submissionId));
   assert.ok(!(await call('/operations/'+replacementId+'/files',{cookie:replacementCookie})).data.files.some(x=>x.id===draft.submissionId));
   await call('/academic/files/'+reference.id,{cookie:replacementCookie});
   const studentCase=(await call(endpoint,{cookie:studentCookie})).data.commission;
   assert.ok(!('assignmentReplacementHistory' in studentCase)&&!('acceptedAssignment' in studentCase));
   assert.equal(studentCase.deadline,baseJob.deadline);assert.equal(studentCase.priceMinor,baseJob.priceMinor);
   const finalBytes=Buffer.from('Fictional replacement editorial feedback: clarify the research question and preserve independent authorship.');
   const final=(await call(endpoint+'/submission',withAuth(replacementCookie,{
    filename:'replacement-approved-feedback.txt',mime:'text/plain',data:finalBytes.toString('base64')}),201)).data;
   await call('/academic/files/'+final.submissionId,{cookie:studentCookie},403);
   await call(endpoint+'/quality',withAuth(rootCookie,{fileId:final.submissionId,decision:'approve',
    note:'Fictional replacement feedback reviewed for permitted scope and safe client release.'}));
   const released=await fetch(url+'/api/academic/files/'+final.submissionId,{headers:{Cookie:studentCookie}});
   assert.equal(released.status,200);assert.deepEqual(Buffer.from(await released.arrayBuffer()),finalBytes);
   await call(endpoint+'/student-decision',withAuth(studentCookie,{fileId:final.submissionId,decision:'accept'}));
   const completed=await db.collection('academic_commissions').findOne({id:replacementId});
   assert.equal(completed.status,'completed');assert.equal(completed.releasedFileId,final.submissionId);
   assert.equal((await db.collection('academic_accounts').findOne({id:replacementSpecialistId})).activeAssignments,0);
   // A real historical-format completed job and approved artifact are already
   // available here. Link it through actual support rather than assuming a
   // modern generated reference format.
   const retained=(await call('/support',withAuth(studentCookie,{category:'document_download',recordKind:'commission',recordReference:replacementId,documentReference:final.submissionId,subject:'Retained academic delivery assistance',message:'Please verify the exact historical-format job and approved academic document.'}),201)).data.ticket;
   assert.equal((await call('/support/'+retained.id+'/diagnose',withAuth(studentCookie,{}))).data.diagnosis.code,'document_download_ready');
   await call('/support',withAuth(otherCookie,{category:'document_download',recordKind:'commission',recordReference:replacementId,documentReference:final.submissionId,subject:'Unauthorized retained academic delivery',message:'No other account can link this completed private job.'}),403);
   assert.equal((await call(endpoint,{cookie:studentCookie})).data.commission.id,replacementId);
   await call(endpoint,{cookie:otherCookie},403);
   await call('/support/'+retained.id+'/resolve',withAuth(studentCookie,{}));
   recoveryReady=true;
   console.log('SCENARIO WITNESS C20 U03: exact persisted retained-format academic job and original delivered bytes remain accessible only to authorized account');
   console.log('SCENARIO WITNESS A14 A15 A17 R12: confirmed replacement, independent consent, separate preserved obligations, revoked previous access and accepted replacement delivery');
  }finally{
   // Keep the successful, explicitly fictional completed case for independent
   // encrypted backup and recovery. Remove only a failed test fixture.
   if(!recoveryReady){
   await db.collection('academic_private_files').deleteMany({commissionId:replacementId});
   await db.collection('academic_case_messages').deleteMany({commissionId:replacementId});
   await db.collection('academic_commissions').deleteOne({id:replacementId});
   await db.collection('academic_specialist_compensation').deleteOne({commissionId:replacementId});
   await db.collection('academic_specialist_replacement_compensation').deleteMany({commissionId:replacementId});
   await db.collection('academic_accounts').deleteOne({id:replacementSpecialistId});
   }
  }
  // Remove synthetic fixture only. Preserve all company tests and their owned records.
  await db.collection('academic_commissions').deleteOne({id});
  await db.collection('academic_specialist_compensation').deleteOne({commissionId:id});
  await db.collection('academic_accounts').updateOne({id:specialist.id},{
   $set:{availabilityStatus:previous.availabilityStatus,
    maxConcurrentCases:previous.maxConcurrentCases,turnaroundDays:previous.turnaroundDays,
    activeAssignments:previous.activeAssignments}});
 });
 await assertCheck('Verified Students and Specialists can request privacy rights without redundant email checks or automatic deletion',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const id='PRIV-IPS-ACCESS-'+random();
  await call('/profile/privacy-requests',withAuth(rootCookie,{
   type:'access',requestId:'PRIV-ROOT-MUST-NOT-PASS'}),403);
  await call('/profile/privacy-requests',withAuth(studentCookie,{
   type:'erasure',requestId:'PRIV-TOO-SHORT',details:'Brief'}),400);
  const opened=await call('/profile/privacy-requests',withAuth(studentCookie,{
   type:'access',requestId:id,details:''}),201);
  assert.match(opened.data.reference,/^IPS-CONT-/);
  assert.equal(opened.data.reviewRequired,true);
  const duplicate=await call('/profile/privacy-requests',withAuth(studentCookie,{
   type:'access',requestId:id,details:''}));
  assert.equal(duplicate.data.duplicate,true);
  assert.equal(duplicate.data.reference,opened.data.reference);
  await call('/profile/privacy-requests',withAuth(studentCookie,{type:'portability',requestId:id}),409);
  const auditRecord=await db.collection('academic_public_contacts').findOne({id:opened.data.reference});
  assert.equal(auditRecord.sourceAccountId,student.id);
  assert.equal(auditRecord.contactVerified,true);
  assert.equal(auditRecord.reviewRequired,true);
  assert.equal(auditRecord.automaticErasure,false);
  assert.equal(auditRecord.verificationMethod,'authenticated_account_session');
  assert.equal(await db.collection('academic_public_contacts').countDocuments({
   sourceAccountId:student.id,requestId:id}),1);
  const own=await call('/profile/privacy-requests',{cookie:studentCookie});
  assert.ok(own.data.requests.some(x=>x.reference===opened.data.reference));
  const foreign=await call('/profile/privacy-requests',{cookie:otherCookie});
  assert.ok(!foreign.data.requests.some(x=>x.reference===opened.data.reference));
  const specialist=await call('/profile/privacy-requests',{cookie:specialistCookie});
  assert.ok(!specialist.data.requests.some(x=>x.reference===opened.data.reference));
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'academic_verified_account_privacy_requested',ref:opened.data.reference}));
  const queues=await call('/administration/queues',{cookie:rootCookie});
  assert.ok(queues.data.queues.some(q=>q.department==='governance'&&
   q.items?.some(item=>item.id===opened.data.reference)));
  const route='/administration/public-contacts/'+opened.data.reference+'/privacy-review';
  const copyRoute='/profile/privacy-requests/'+opened.data.reference+'/copy';
  const decision={reviewVersion:0,decision:'copy_ready',summary:'Reviewed limited account profile and submitted academic briefs copy. Other records require a separate disclosure review.'};
  await call(copyRoute,withAuth(studentCookie,{password:'RecoveredAcademic2027!'}),403);
  await call(route,withAuth(managerCookie,decision),403);
  await call(route,withAuth(rootCookie,decision));
  await call(route,withAuth(rootCookie,decision),409);
  await call(copyRoute,withAuth(otherCookie,{password:'not-the-owner'}),403);
  await call(copyRoute,withAuth(studentCookie,{password:'incorrect-password'}),403);
  const copy=await call(copyRoute,withAuth(studentCookie,{password:'RecoveredAcademic2027!'}));
  assert.equal(copy.data.profile.accountId,student.id);
  assert.equal(copy.data.profile.email,studentMail);
  assert.ok(!JSON.stringify(copy.data).includes('passwordHash'));
  assert.ok(!JSON.stringify(copy.data).includes('challengeHash'));
  assert.ok(copy.data.submittedBriefs.every(x=>!Object.hasOwn(x,'privateNotes')&&!Object.hasOwn(x,'assignedTo')));
  assert.equal((await db.collection('academic_accounts').findOne({id:student.id})).status,'active');
 });
 await assertCheck('Unregistered people can verify written appeals and privacy requests without phone or login',async()=>{
  const mail=emailFor('public-appeal');
  const submitted=await call('/public/contact',{method:'POST',body:{
   category:'specialist_appeal',email:mail,
   subject:'Request review of my professional Specialist application',
   message:'I would like IPS to review my academic credentials and explain how to supply additional evidence.',
   privacyConsent:true}},202);
  const reference=submitted.data.reference;
  const before=await call('/administration/public-contacts',{cookie:rootCookie});
  assert.ok(!before.data.cases.some(c=>c.id===reference),
   'Unverified email senders must not appear in real management queues');
  const originalLetter=await inbox(mail,'Confirm your written IPS Academic Services request');
  const originalCode=token(originalLetter,'contactverify');
  await call('/public/contact/resend-verification',{method:'POST',body:{email:mail,reference}},202);
  const letter=await inbox(mail,'Confirm your written IPS Academic Services request');
  const code=token(letter,'contactverify');
  assert.notEqual(code,originalCode);
  await call('/public/contact/verify',{method:'POST',body:{email:mail,reference,token:originalCode}},400);
  assert.equal(await db.collection('academic_public_contacts').countDocuments({id:reference}),1);
  await call('/public/contact/verify',{method:'POST',body:{
   email:mail,token:code,reference}});
  await call('/public/contact/verify',{method:'POST',body:{
   email:mail,token:code,reference}},400);
  const verified=await call('/administration/public-contacts?category=specialist_appeal',
   {cookie:rootCookie});
  assert.ok(verified.data.cases.some(c=>c.id===reference));
  await call('/administration/public-contacts/'+reference,{cookie:staffCookie},403);
  await call('/administration/public-contacts/'+reference+'/claim',
   withAuth(staffCookie,{}),403);
  await call('/administration/public-contacts/'+reference+'/handoff',withAuth(managerCookie,{assigneeId:'EMP-UNRELATED',reason:'Unrelated department must not transfer a Specialist appeal.'}),403);
  await call('/administration/public-contacts/'+reference+'/coverage',{cookie:studentCookie},403);
  const own=await call('/administration/public-contacts/'+reference+'/claim',
   withAuth(rootCookie,{}));
  assert.equal(own.data.case.assignedTo,vars.ROOT_EMAIL);
  const replyPayload={requestId:'IPS-REPLY-'+random(),message:'IPS received your request for a documented Specialist application review. Please provide any additional qualifications through our verified written process.'};
  const queued=await call('/administration/public-contacts/'+reference+'/reply',withAuth(rootCookie,replyPayload),202);
  const replay=await call('/administration/public-contacts/'+reference+'/reply',withAuth(rootCookie,replyPayload),202);
  assert.equal(replay.data.replyId,queued.data.replyId);assert.equal(replay.data.duplicate,true);
  await call('/administration/public-contacts/'+reference+'/reply',withAuth(rootCookie,{...replyPayload,message:'Different written response must not reuse the identity.'}),409);
  let responseRecord;
  for(let i=0;i<35;i++){
   responseRecord=await db.collection('academic_public_contacts').findOne({id:reference});
   if(responseRecord.status==='replied')break;await sleep(300);
  }
  assert.equal(responseRecord.status,'replied');
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({publicReplyId:queued.data.replyId}),1);
  assert.equal(await db.collection('academic_evaluation_mail').countDocuments({idempotencyKey:'OUT-'+queued.data.replyId}),1);
  const reply=await inbox(mail,'IPS Academic Services — written response '+reference);
  assert.ok(reply.text.includes('additional qualifications'));
  const record=await db.collection('academic_public_contacts').findOne({id:reference});
  assert.equal(record.status,'replied');
  assert.equal(record.replies.length,1);
  // Synthetic failure witness: Root reviews a terminal outcome, never auto-resends.
  const contactQueue=db.collection('academic_notification_deliveries');
  await contactQueue.updateOne({publicReplyId:queued.data.replyId},{$set:{status:'delivery_uncertain',outcomeProjectionPending:true}});
  await call('/administration/public-contacts/'+reference+'/resolve-delivery',withAuth(managerCookie,{reason:'Unrelated management must not resolve the delivery exception.'}),403);
  const resolution=await call('/administration/public-contacts/'+reference+'/resolve-delivery',withAuth(rootCookie,{reason:'Synthetic provider outcome reviewed; retain correspondence and require an independently considered written follow-up.'}));
  assert.equal(resolution.data.case.status,'open');assert.equal(resolution.data.noAutomaticResend,true);
  const fencedJob=await contactQueue.findOne({publicReplyId:queued.data.replyId});
  assert.equal(fencedJob.retryProhibited,true);
  await contactQueue.updateOne({id:fencedJob.id},{$set:{status:'failed'}});
  await call('/operations/delivery/'+fencedJob.id+'/retry',withAuth(rootCookie,{}),409);
  assert.ok(!JSON.stringify(verified.data).includes('verificationHash'));
  await call('/administration/public-contacts?category=privacy_request',{cookie:managerCookie},403);
  const privacyMail=emailFor('public-privacy');
  const rights=await call('/public/contact',{method:'POST',body:{
   category:'privacy_request',email:privacyMail,subject:'Request a copy of my account information',
   message:'Please explain what information IPS retains under my verified email and how I may seek a correction.',
   privacyConsent:true}},202);
  const validation=token(await inbox(privacyMail,'Confirm your written IPS Academic Services request'),
   'contactverify');
  await call('/public/contact/verify',{method:'POST',body:{
   email:privacyMail,reference:rights.data.reference,token:validation}});
  const privateQueue=await call('/administration/queues',{cookie:rootCookie});
  assert.ok(privateQueue.data.queues.some(q=>q.department==='governance'&&
   q.items.some(x=>x.id===rights.data.reference&&x.type==='contact')));
  await call('/administration/public-contacts/'+rights.data.reference,{cookie:managerCookie},403);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'academic_public_contact_verified',ref:rights.data.reference}));
  const generalPayload={category:'general',subject:'Question about written academic guidance',
   message:'Could IPS phone me about editorial guidance and the confidential quotation procedure?',privacyConsent:true};
  const initialContacts=await db.collection('academic_public_contacts').countDocuments();
  await call('/public/contact',{method:'POST',body:{...generalPayload,email:'not-an-email'}},400);
  assert.equal(await db.collection('academic_public_contacts').countDocuments(),initialContacts);
  console.log('SCENARIO WITNESS V06: malformed public reply email rejected without creating a case');
  const generalMail=emailFor('public-general');
  const general=await call('/public/contact',{method:'POST',body:{...generalPayload,email:generalMail}},202);
  const generalId=general.data.reference;
  await call('/administration/public-contacts/'+generalId,{cookie:staffCookie},404);
  const generalCode=token(await inbox(generalMail,'Confirm your written IPS Academic Services request'),'contactverify');
  await call('/public/contact/verify',{method:'POST',body:{email:generalMail,reference:generalId,token:generalCode}});
  const classificationRoute='/administration/public-contacts/'+generalId+'/classify';
  const classification={classificationVersion:0,decision:'recommend_service',serviceId:'academic-editing',reason:'The visitor describes editorial guidance on their independently authored academic work.'};
  await call(classificationRoute,withAuth(staffCookie,classification),403);
  const generalClaim=await call('/administration/public-contacts/'+generalId+'/claim',withAuth(staffCookie,{}));
  assert.equal(generalClaim.data.case.category,'general');
  const quoteCount=await db.collection('academic_quotations').countDocuments({contactEmail:generalMail});
  await call(classificationRoute,withAuth(studentCookie,classification),403);
  await call(classificationRoute,withAuth(staffCookie,{...classification,serviceId:'invalid-service'}),400);
  const classified=await call(classificationRoute,withAuth(staffCookie,classification));
  assert.equal(classified.data.case.classification.serviceId,'academic-editing');
  assert.equal(classified.data.case.classification.version,1);
  assert.ok(classified.data.case.classification.serviceName.length>0);
  assert.equal(classified.data.quotationCreated,false);
  await call(classificationRoute,withAuth(rootCookie,classification),409);
  const persisted=await db.collection('academic_public_contacts').findOne({id:generalId});
  assert.equal(persisted.classificationHistory.length,1);
  assert.equal(persisted.message,generalPayload.message);
  assert.equal(await db.collection('academic_quotations').countDocuments({contactEmail:generalMail}),quoteCount);
  console.log('SCENARIO WITNESS V03: verified general enquiry classified by assigned Client Relations with stale, invalid and unrelated actor rejection, no quote created');
  const generalReply=await call('/administration/public-contacts/'+generalId+'/reply',withAuth(staffCookie,{
   requestId:'IPS-REPLY-'+random(),message:'IPS responds in writing rather than by telephone. We can explain confidential quotations and legitimate editorial guidance by email.'}),202);
  const generalLetter=await inbox(generalMail,'IPS Academic Services — written response '+generalId);
  assert.match(generalLetter.text,/responds in writing rather than by telephone/);
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({publicReplyId:generalReply.data.replyId}),1);
  console.log('SCENARIO WITNESS V14 V12: verified general written enquiry claimed and answered without a call');
 });
 await assertCheck('Expired Specialist offer automatically returns to allocation without capacity loss',async()=>{
  const specialist=await db.collection('academic_accounts').findOne({email:specialistMail});
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const id='IPS-A-EXPIRED-'+random(),at=new Date(Date.now()-4*86400000);
  const offer={specialistId:specialist.id,feeMinor:12500,version:1,
   terms:'Synthetic one-off fee consent test; no actual academic assignment accepted.',
   createdBy:vars.ROOT_EMAIL,createdAt:at,
   expiresAt:new Date(Date.now()-35000)};
  const before=specialist.activeAssignments||0;
  await db.collection('academic_commissions').insertOne({id,
   quoteId:'IPS-Q-EXPIRED-'+random(),studentId:student.id,specialistId:'',
   serviceId:'academic-editing',serviceName:'Academic Editing & Proofreading',
   subject:'Expiration and capacity acceptance test',
   priceMinor:35000,currency:'PLN',paymentStatus:'synthetic_test_only',
   status:'awaiting_specialist_acceptance',assignmentVersion:1,
   assignmentOffer:offer,updatedAt:at,createdAt:at,synthetic:true});
  let row;
  for(let i=0;i<35;i++){
   row=await db.collection('academic_commissions').findOne({id});
   if(row?.status==='ready_for_assignment')break;
   await sleep(200);
  }
  assert.equal(row.status,'ready_for_assignment');
  assert.equal(row.assignmentOffer,undefined);
  assert.equal(row.assignmentHistory?.[0]?.decision,'expired');
  assert.equal((await db.collection('academic_accounts').findOne({id:specialist.id})).activeAssignments||0,before);
  assert.ok(await db.collection('academic_audit_events').findOne({
   action:'academic_specialist_offer_expired',ref:id}));
  await db.collection('academic_commissions').deleteOne({id});
 });
 await assertCheck('Urgent unanswered client support escalates once to protected Root written notices',async()=>{
  const student=await db.collection('academic_accounts').findOne({email:studentMail});
  const id='IPS-S-ESC-'+random(),at=new Date(Date.now()-5*3600000);
  // 105 old already-notified cases occupied the old bounded worker scan.
  const salt=random(),oldIds=Array.from({length:105},(_,i)=>'IPS-S-BACKLOG-'+salt+'-'+i);
  const older=new Date(Date.now()-6*3600000);
  await db.collection('academic_notifications').insertMany(oldIds.map((ref,i)=>({
   id:'NT-BACKLOG-'+salt+'-'+i,accountId:vars.ROOT_EMAIL,kind:'support_escalation',
   ref,message:'Fictional prior escalation',read:true,createdAt:older,deliveryProjectionPending:false})));
  await db.collection('academic_support_cases').insertMany(oldIds.map(ref=>({
   id:ref,ownerId:student.id,ownerRole:'student',subject:'Fictional already-notified support case',
   category:'academic_service',status:'open',assignedTo:'',updatedAt:older,createdAt:older,replies:[]})));
  await db.collection('academic_support_cases').insertOne({id,ownerId:student.id,
   ownerRole:'student',subject:'Synthetic overdue coordination response',
   category:'academic_service',status:'open',assignedTo:'',
   updatedAt:at,createdAt:at,replies:[]});
  let item;
  for(let i=0;i<35;i++){
   item=await db.collection('academic_notifications').findOne({
    accountId:vars.ROOT_EMAIL,kind:'support_escalation',ref:id});
   if(item)break;
   await sleep(200);
  }
  assert.ok(item,'Root must see a new overdue support case despite 105 previously alerted rows');
  let delivery;
  for(let i=0;i<35;i++){
   delivery=await db.collection('academic_notification_deliveries').findOne({notificationId:item.id});
   if(delivery)break;await sleep(200);
  }
  assert.ok(delivery?.text.includes('Root Administration'));
  await sleep(1300);
  assert.equal(await db.collection('academic_notifications').countDocuments({
   accountId:vars.ROOT_EMAIL,kind:'support_escalation',ref:id}),1,
   'Escalation must be idempotent, even across repeated automation ticks');
  const rootQueues=(await call('/administration/queues',{cookie:rootCookie})).data.queues;
  assert.ok(rootQueues.some(q=>q.department==='governance'&&q.items.some(x=>x.id===item.id)),
   'Root Governance queue must contain the overdue support escalation');
  assert.equal(await db.collection('academic_notification_deliveries').countDocuments({notificationId:{$in:oldIds.map((_,i)=>'NT-BACKLOG-'+salt+'-'+i)}}),0);
  console.log('SCENARIO WITNESS L08: a new overdue ticket is escalated despite 105 older previously alerted cases');
  await db.collection('academic_support_cases').deleteMany({id:{$in:[id,...oldIds]}});
  await db.collection('academic_notifications').deleteMany({accountId:vars.ROOT_EMAIL,kind:'support_escalation',ref:{$in:[id,...oldIds]}});
  await db.collection('academic_notification_deliveries').deleteMany({notificationId:item.id});
  // The actual support submission is aged only inside this test DB. The
  // production worker, notifications, queue mapping and role authority are real.
  const opened=(await call('/support',withAuth(studentCookie,{
   subject:'Fictional overdue private assistance '+random(),
   message:'Please explain the remaining academic citations through this original private conversation.'}),201)).data.ticket;
  const ticketPath='/support/'+opened.id;
  const assignee=(await call('/session',{cookie:staffCookie})).data.account.id;
  await call(ticketPath+'/assign',withAuth(rootCookie,{assigneeId:assignee,reason:'Assign the fictional written follow-up to the accountable Client Relations employee.'}));
  const waitedAt=new Date(Date.now()-14*86400000);
  await db.collection('academic_support_cases').updateOne({id:opened.id},{$set:{updatedAt:waitedAt,createdAt:waitedAt}});
  const alerts=db.collection('academic_notifications'), selector={accountId:vars.ROOT_EMAIL,kind:'support_escalation',ref:opened.id};
  let actionable;
  for(let i=0;i<60;i++){
   actionable=await alerts.findOne(selector);if(actionable)break;await sleep(200);
  }
  assert.ok(actionable&&!actionable.read);
  const governance=await testEmployee('governance');
  const queueOf=async cookie=>(await call('/administration/queues',{cookie})).data.queues.flatMap(x=>x.items);
  const rootItem=(await queueOf(rootCookie)).find(x=>x.id===actionable.id);
  assert.equal(rootItem.type,'support_alert');assert.equal(rootItem.supportCaseId,opened.id);
  assert.ok((await queueOf(staffCookie)).some(x=>x.id===opened.id&&x.type==='support'&&x.ownerId===assignee&&x.attention));
  assert.ok(!(await queueOf(governance.cookie)).some(x=>x.id===actionable.id||x.id===opened.id));
  await call(ticketPath,{cookie:governance.cookie},404);
  assert.ok(!(await call('/administration/audit',{cookie:governance.cookie})).data.events.some(e=>e.ref===opened.id));
  await call('/notifications/'+actionable.id+'/read',withAuth(governance.cookie,{}),404);
  const reply='Accountable Client Relations reviewed the overdue quotation guidance and replied in the same private conversation.';
  if(browserCase)await browserCase.overdueSupportProof({origin:url,employee:staffCookie,root:rootCookie,
   unrelated:governance.cookie,caseId:opened.id,alertId:actionable.id,reply});
  else{
   await call('/notifications/'+actionable.id+'/read',withAuth(rootCookie,{}));
   await call(ticketPath+'/reply',withAuth(staffCookie,{message:reply}));
  }
  const viewed=(await call(ticketPath,{cookie:studentCookie})).data.ticket;
  assert.equal(viewed.replies.at(-1).message,reply);assert.equal(viewed.assignedTo,assignee);
  assert.equal(await alerts.countDocuments(selector),1);assert.equal((await alerts.findOne(selector)).read,true);
  assert.ok(!(await queueOf(rootCookie)).some(x=>x.id===actionable.id));
  console.log('SCENARIO WITNESS U14: real worker alert on aged isolated support, Root opens and acknowledges it, accountable Client Relations follows up on the same thread, unrelated Governance denied.');
  // Fault-inject the age of fictional stages rather than waiting one day.
  const old=new Date(Date.now()-25*3600000),recent=new Date(),
   past=new Date(Date.now()-2*86400000).toISOString().slice(0,10),
   future=new Date(Date.now()+14*86400000).toISOString().slice(0,10);
  const manager=await db.collection('academic_accounts').findOne({email:managerMail});
  const clarification='IPS-Q-AGING-'+salt,qa='IPS-A-QA-AGING-'+salt,
   delivered='IPS-A-DELIVERY-AGING-'+salt,missed='IPS-A-DEADLINE-'+salt,
   fresh='IPS-A-QA-FRESH-'+salt,unpaid='IPS-A-UNPAID-AGING-'+salt;
  const projectIds=[qa,delivered,missed,fresh,unpaid];
  const base={studentId:student.id,specialistId:'',coordinatorId:manager.id,
   serviceId:'academic-editing',serviceName:'Academic Editing',subject:'Fictional operational aging witness',
   status:'qa_pending',paymentStatus:'synthetic_test_only',createdAt:old,updatedAt:recent,
   deadline:future,priceMinor:10000,currency:'PLN',synthetic:true};
  await db.collection('academic_quotations').insertOne({
   id:clarification,studentId:student.id,assignedTo:manager.id,serviceName:'Academic Editing',
   subject:'Fictional outstanding clarification',status:'clarify',scopeDecision:'clarify',
   scopeReviewedAt:old,createdAt:old,updatedAt:recent,scopeRevision:0});
  await db.collection('academic_commissions').insertMany([
   {...base,id:qa,quoteId:'IPS-Q-'+qa,qaSubmittedAt:old},
   {...base,id:delivered,quoteId:'IPS-Q-'+delivered,status:'client_delivery',deliveryReleasedAt:old},
   {...base,id:missed,quoteId:'IPS-Q-'+missed,status:'ready_for_assignment',deadline:past},
   {...base,id:fresh,quoteId:'IPS-Q-'+fresh,qaSubmittedAt:recent,updatedAt:old},
   {...base,id:unpaid,quoteId:'IPS-Q-'+unpaid,status:'awaiting_payment_integration',paymentStatus:'not_collected',deadline:past}
  ]);
  const expected=[[clarification,'academic_clarification_aging'],[qa,'qa_escalation'],
   [delivered,'academic_delivery_aging'],[missed,'academic_deadline_missed']];
  const query={accountId:vars.ROOT_EMAIL,$or:expected.map(([ref,kind])=>({ref,kind}))};
  let notices=[];
  for(let i=0;i<50;i++){
   notices=await db.collection('academic_notifications').find(query).toArray();
   if(notices.length===4)break;await sleep(200);
  }
  assert.equal(notices.length,4,'Four overdue operational stages must generate real durable notices');
  const allQueues=(await call('/administration/queues',{cookie:rootCookie})).data.queues;
  const managerQueues=(await call('/administration/queues',{cookie:managerCookie})).data.queues;
  // Governance has separate confidential-complaint and operating-exception
  // queues. Assert the original deadline alert in its own exact queue, rather
  // than assuming the first department queue is always operating exceptions.
  const operatingQueue=allQueues.find(q=>q.department==='governance'&&q.name==='Security, recovery and operating exceptions');
  const complaintQueue=allQueues.find(q=>q.department==='governance'&&q.name==='Confidential independent support reviews');
  assert.ok(operatingQueue&&complaintQueue,'Both independent complaints and operating exceptions must remain visible as separate Governance queues');
  const deadlineAlert=notices.find(n=>n.ref===missed);
  assert.ok(deadlineAlert&&operatingQueue.items.some(x=>x.id===deadlineAlert.id&&x.type==='alert'),'Actual deadline alert must remain in the operating-exceptions queue');
  assert.ok(!complaintQueue.items.some(x=>x.id===deadlineAlert.id),'A generic deadline alert must not be presented as a confidential complaint');
  assert.ok(allQueues.some(q=>q.department==='quality_assurance'&&q.items.some(x=>x.id===qa&&x.attention?.includes('overdue'))));
  assert.ok(allQueues.some(q=>q.department==='academic_delivery'&&q.items.some(x=>x.id===missed&&x.attention?.includes('passed'))));
  assert.ok(managerQueues.some(q=>q.department==='client_relations'&&q.items.some(x=>x.id===delivered&&x.attention?.includes('do not presume'))));
  assert.ok(managerQueues.some(q=>q.department==='client_relations'&&q.items.some(x=>x.id===clarification&&x.attention?.includes('clarification'))));
  assert.ok(!managerQueues.some(q=>q.items.some(x=>[qa,missed].includes(x.id))), 'Client Relations must not gain QA or delivery authority');
  await call('/administration/queues',{cookie:studentCookie},403);
  const saved=await db.collection('academic_commissions').find({id:{$in:projectIds}}).toArray();
  assert.deepEqual(Object.fromEntries(saved.map(x=>[x.id,x.status])),
   {[qa]:'qa_pending',[delivered]:'client_delivery',[missed]:'ready_for_assignment',[fresh]:'qa_pending',[unpaid]:'awaiting_payment_integration'});
  assert.equal(await db.collection('academic_notifications').countDocuments({accountId:vars.ROOT_EMAIL,
   ref:{$in:[fresh,unpaid]},kind:{$in:['qa_escalation','academic_deadline_missed']}}),0);
  await sleep(1300);
  assert.equal(await db.collection('academic_notifications').countDocuments(query),4);
  console.log('SCENARIO WITNESS Q15 W16 QA12 D12 W14: overdue clarification, QA, client decision and missed agreed date escalate without automatic business transitions');
  await db.collection('academic_quotations').deleteOne({id:clarification});
  await db.collection('academic_commissions').deleteMany({id:{$in:projectIds}});
  const fixtureRefs=[clarification,...projectIds];
  const fixtureNotices=await db.collection('academic_notifications').find({accountId:vars.ROOT_EMAIL,ref:{$in:fixtureRefs}}).toArray();
  await db.collection('academic_notifications').deleteMany({accountId:vars.ROOT_EMAIL,ref:{$in:fixtureRefs}});
  await db.collection('academic_notification_deliveries').deleteMany({notificationId:{$in:fixtureNotices.map(n=>n.id)}});
 });
 await assertCheck('Entire confidential inbox supports server-side search beyond initial 60 and 80 row caps',async()=>{
  const student=(await db.collection('academic_accounts').findOne({email:studentMail}));
  const salt=random(),base='NT-CI-SEARCH-'+salt+'-';
  const rows=Array.from({length:180},(_,i)=>({
   id:base+i,accountId:student.id,kind:'academic_work',
   message:'Indexed academic inbox expansion '+salt+' archive item '+i,
   read:false,createdAt:new Date(Date.now()-i*1000)
  }));
  await db.collection('academic_notifications').insertMany(rows);
  const p1=await call('/operations/inbox?page=1&pageSize=25&search='+salt,
   {cookie:studentCookie});
  assert.equal(p1.data.inbox.length,25);
  assert.equal(p1.data.total,180);
  assert.equal(p1.data.page,1);
  assert.equal(p1.data.hasNext,true);
  const p7=await call('/operations/inbox?page=7&pageSize=25&search='+salt,
   {cookie:studentCookie});
  assert.equal(p7.data.inbox.length,25);
  assert.equal(p7.data.total,180);
  const exact=await call('/operations/inbox?search='+salt+'%20archive%20item%20164',
   {cookie:studentCookie});
  assert.equal(exact.data.total,1);
  assert.equal(exact.data.inbox[0].id,base+'164');
  const literal=await call('/operations/inbox?search='+encodeURIComponent('.*'),
   {cookie:studentCookie});
  assert.ok(!literal.data.inbox.some(x=>x.id.startsWith(base)),
   'Regex metacharacters cannot turn a private inbox search into an unrestricted query');
  const other=await call('/operations/inbox?search='+salt,{cookie:otherCookie});
  assert.equal(other.data.total,0,'A second Student may not discover private inbox content');
  await call('/operations/inbox?page=0',{cookie:studentCookie},400);
  await call('/operations/inbox?pageSize=500',{cookie:studentCookie},400);
  await db.collection('academic_notifications').deleteMany({id:{$regex:'^'+base}});
 });
 await assertCheck('Server-side people search pages beyond 300 accounts without leaking scoped identities',async()=>{
  // Direct test inserts model genuine directory scale; sandbox only, no invitation
  // or password bypass in the real registration endpoints.
  const salt=random(),createdAt=new Date();
  const entries=Array.from({length:330},(_,i)=>({
   id:'CI-DIR-'+salt+'-'+String(i).padStart(4,'0'),
   role:'student',email:'ci-directory-'+salt+'-'+i+'@example.org',
   username:'CiDirectory'+salt+i,usernameKey:'cidirectory'+salt+i,
   name:'',verified:true,approved:true,status:'active',sessionVersion:1,
   createdAt,updatedAt:createdAt
  }));
  await db.collection('academic_accounts').insertMany(entries,{ordered:true});
  const p1=await call('/administration/people?page=1&pageSize=100&role=student',
   {cookie:rootCookie});
  assert.equal(p1.data.page,1);
  assert.equal(p1.data.pageSize,100);
  assert.equal(p1.data.people.length,100);
  assert.equal(p1.data.hasNext,true);
  assert.ok(p1.data.total>=330);
  const last=await call('/administration/people?page=4&pageSize=100&role=student',
   {cookie:rootCookie});
  assert.ok(last.data.people.length>=30);
  assert.equal(last.data.hasNext,false);
  assert.equal(last.data.hasPrevious,true);
  const exact=await call('/administration/people?role=student&search='+encodeURIComponent(entries[248].email),
   {cookie:rootCookie});
  assert.equal(exact.data.people.length,1);
  assert.equal(exact.data.people[0].id,entries[248].id);
  assert.ok(!JSON.stringify(exact.data.people[0]).includes('passwordHash'));
  const regexLiteral=await call('/administration/people?role=student&search='+encodeURIComponent('.*'),
   {cookie:rootCookie});
  assert.equal(regexLiteral.data.people.length,0,'Search input must never become an unrestricted MongoDB regular expression');
  const scoped=await call('/administration/people?role=student&search=ci-directory-',
   {cookie:managerCookie});
  assert.equal(scoped.data.people.length,100);
  await call('/administration/people?role=student&search=ci-directory-',
   {cookie:studentCookie},403);
  await call('/administration/people?role=student&status=secret',{cookie:rootCookie},400);
  await call('/administration/people?pageSize=301',{cookie:rootCookie},400);
  await call('/administration/people?page=-1',{cookie:rootCookie},400);
  // This suite shares its disposable database with the later Chrome run.
  // Remove ONLY the synthetic stress fixture so browser accounts remain visible.
  const cleanup=await db.collection('academic_accounts').deleteMany({
   id:{$regex:'^CI-DIR-'+salt+'-'}});
  assert.equal(cleanup.deletedCount,330);
 });
 await assertCheck('Real database audit, scoped queues, role safety and dedicated academic collections',async()=>{
  const people=await call('/administration/people',{cookie:rootCookie});
  assert.ok(!people.data.people.some(x=>x.role==='root'));
  await call('/administration/people',{cookie:studentCookie},403);
  const queue=await call('/administration/queues',{cookie:rootCookie});
  assert.ok(queue.data.queues.some(x=>x.department==='quality_assurance'));
  const saved=await db.collection('academic_audit_events').countDocuments({});
  assert.ok(saved>14,'Academic business audit events missing');
  const coll=(await db.listCollections().toArray()).map(x=>x.name);
  assert.ok(coll.includes('academic_commissions'));
  assert.ok(!coll.includes('orders')&&!coll.includes('writers')&&!coll.includes('clients'));
 });

 // These are fictional intake and accountable scope-review witnesses, not
 // automated professional accreditation or proof of service-specific delivery.
 const serviceWitnesses=[
  ['SV01','coursework-guidance','Coursework rubric tutorial','Explain the rubric and tutor the student on an independently written practice answer.','Tutorial notes and feedback on the student-owned practice answer.'],
  ['SV02','thesis-dissertation','Dissertation research planning','Review the research question and supervisor feedback for the student-authored dissertation proposal.','Research question review and supervisor-comment action plan.'],
  ['SV03','research-capstone','Capstone feasibility consultation','Review milestones and constraints for an independently authored engineering capstone.','Milestone feasibility notes and technical feedback.'],
  ['SV04','research-proposals','Research proposal methodology','Coach the researcher on the feasibility of an interview study and proposed sampling framework.','Research question, sampling and feasibility consultation notes.'],
  ['SV05','literature-reviews','Critical literature search strategy','Explain database search methods and inclusion criteria for the researcher’s own literature review.','Search strategy and critical appraisal framework.'],
  ['SV06','research-methods','Consented interview study design','Review interview sampling and informed-consent considerations without collecting identifiable participant data.','Ethics-aware sampling and instrument review notes.'],
  ['SV07','statistics','Statistics interpretation tutoring','Explain regression diagnostics in R using fictional practice data and document the interpretation.','Reproducible diagnostic walkthrough and interpretation notes.'],
  ['SV08','data-cleaning','Authorized synthetic data cleaning','Review a fictional dataset and document missing-value handling and transparent visual summaries.','Documented cleaning plan and clearly labeled visualization guidance.'],
  ['SV09','qualitative','Qualitative coding coaching','Explain a coding framework for fictional interview excerpts and transparent theme interpretation.','Coding framework and theme development feedback.'],
  ['SV10','academic-editing','Tracked editorial feedback','Review the student-owned academic draft for clarity using tracked comments without taking over authorship.','Tracked clarity feedback and revision notes.'],
  ['SV11','references-formatting','Reference verification and formatting','Review existing traceable sources and explain university citation-format requirements without inventing references.','Citation consistency audit and unverifiable-source report.'],
  ['SV12','presentations','Research poster coaching','Coach the researcher on accessible poster layout using an authorized fictional research summary.','Poster hierarchy and visual communication feedback.'],
  ['SV13','defence','Dissertation defense rehearsal','Prepare mock questions and coach the student to explain their own independently conducted research.','Mock questions and constructive rehearsal feedback.'],
  ['SV14','study-mentoring','Academic study planning','Review study time and upcoming academic milestones for a realistic independent revision plan.','Study schedule and milestone accountability notes.'],
  ['SV15','technical-academic','Computing debugging mentoring','Explain debugging methods and test design using student-owned practice code without completing assessed work.','Debugging walkthrough and code-review feedback.'],
  ['SV16','translation','Academic terminology consultation','Review permitted terminology translation of a researcher-owned practice passage while preserving meaning.','Terminology consistency and permitted language feedback.']
 ];
 const serviceIds=(await call('/catalogue')).data.services.map(x=>x.id).sort();
 assert.deepEqual(serviceWitnesses.map(x=>x[1]).sort(),serviceIds);
 const isolatedIntakeIds=[];
 try{
  for(const [scenario,serviceId,subject,requirements,deliverables] of serviceWitnesses){
   await assertCheck(scenario+' genuine service intake, accountable scope and negative authority witness',async()=>{
    const input={...brief(serviceId),subject:'Fictional qualification '+subject,requirements,
     institutionGuidance:'Permitted support only; independent authorship and applicable academic rules remain binding.',
     requestId:crypto.randomUUID()};
    const q=(await call('/academic/quotes',withAuth(studentCookie,input),201)).data.quote;
    isolatedIntakeIds.push(q.id);
    assert.equal(q.serviceId,serviceId);assert.equal(q.status,'received');
    assert.equal(q.requirements,requirements);
    const endpoint='/academic/quotes/'+q.id;
    const offerBody={priceMinor:12000,deliverables,
     terms:'Fictional evaluation of permitted support only, no grade guarantee or undisclosed authorship.'};
    await call(endpoint+'/offer',withAuth(rootCookie,offerBody),409);
    await call(endpoint+'/scope',withAuth(otherCookie,{decision:'approved',note:'An unrelated student cannot approve another private enquiry.'}),403);
    const scoped=(await call(endpoint+'/scope',withAuth(rootCookie,{
     decision:'approved',note:'Fictional reviewed scope: '+deliverables+' Independent academic authorship remains with the student.'}))).data.quote;
    assert.equal(scoped.status,'scoped');assert.equal(scoped.scopeDecision,'approved');
    const offer=(await call(endpoint+'/offer',withAuth(rootCookie,offerBody))).data.quote;
    assert.equal(offer.serviceId,serviceId);assert.equal(offer.deliverables,deliverables);
    assert.equal(offer.status,'offered');assert.equal(offer.offerVersion,1);
    assert.ok(offer.assignedTo);assert.equal(offer.priceMinor,12000);
    const stored=await db.collection('academic_quotations').findOne({id:q.id});
    assert.equal(stored.requirements,requirements);assert.equal(stored.scopeDecision,'approved');
    assert.equal(stored.integrityAcknowledged,true);
    assert.ok(!(await call('/academic/quotes',{cookie:otherCookie})).data.quotes.some(x=>x.id===q.id));
    const declined=(await call(endpoint+'/decision',withAuth(studentCookie,{decision:'decline',offerVersion:1}))).data.quote;
    assert.equal(declined.status,'declined');
    await call(endpoint+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}),409);
    assert.equal(await db.collection('academic_commissions').countDocuments({quoteId:q.id}),0);
    assert.ok(await db.collection('academic_audit_events').findOne({ref:q.id,action:'academic_scope_approved'}));
   });
  }
  await assertCheck('Q09 unsupported catalogue ID and missing integrity acknowledgement never create enquiries',async()=>{
   const before=await db.collection('academic_quotations').countDocuments({});
   await call('/academic/quotes',withAuth(studentCookie,{...brief('unsupported-professional-service'),requestId:crypto.randomUUID()}),400);
   await call('/academic/quotes',withAuth(studentCookie,{...brief(),integrityAcknowledged:false,requestId:crypto.randomUUID()}),400);
   assert.equal(await db.collection('academic_quotations').countDocuments({}),before);
  });
  const prohibitions=[
   ['Q11','research-methods','Fictional prohibited fabrication request','Please invent participant responses and report fabricated research findings as authentic.','Declined: fabricating participant responses and presenting invented findings as genuine violates academic integrity.'],
   ['Q11','references-formatting','Fictional prohibited reference request','Please invent academic references and attribute them to sources that do not exist.','Declined: invented references and unverifiable false source attribution are prohibited.'],
   ['Q12 Q20','coursework-guidance','Fictional prohibited authorship request','Please write the entire assessed submission in my name and conceal the true authorship.','Declined: deceptive ghostwriting and undisclosed authorship are prohibited; tutoring and feedback on your own work remain available.']
  ];
  for(const [scenario,serviceId,subject,requirements,note] of prohibitions){
   await assertCheck(scenario+' accountable prohibited-scope rejection: '+subject,async()=>{
    const q=(await call('/academic/quotes',withAuth(studentCookie,{...brief(serviceId),subject,requirements,requestId:crypto.randomUUID()}),201)).data.quote;
    isolatedIntakeIds.push(q.id);
    const endpoint='/academic/quotes/'+q.id;
    const reviewed=(await call(endpoint+'/scope',withAuth(rootCookie,{decision:'declined',note}))).data.quote;
    assert.equal(reviewed.status,'declined');assert.equal(reviewed.scopeDecision,'declined');assert.equal(reviewed.scopeNote,note);
    const blockedOffer={priceMinor:10000,deliverables:'This fictional request must never be commercially offered.',terms:'Fictional negative test; no transaction or academic service.'};
    await call(endpoint+'/offer',withAuth(rootCookie,blockedOffer),409);
    await call(endpoint+'/revise-offer',withAuth(rootCookie,{...blockedOffer,offerVersion:1,reason:'Attempt to reopen prohibited scope without a fresh review.'}),409);
    assert.equal(await db.collection('academic_commissions').countDocuments({quoteId:q.id}),0);
    assert.ok(await db.collection('academic_audit_events').findOne({ref:q.id,action:'academic_scope_declined'}));
    assert.equal((await call('/academic/quotes',{cookie:studentCookie})).data.quotes.find(x=>x.id===q.id)?.scopeNote,note);
   });
  }
  await assertCheck('Q06 combined academic service scope, consent and commission projection',async()=>{
   const requestId=crypto.randomUUID(),payload={...brief('academic-editing'),
    subject:'Fictional combined editorial and thesis guidance',
    requirements:'Review the student-owned thesis structure and editorial clarity with documented feedback only.',
    additionalServiceIds:['thesis-dissertation'],requestId};
   const q=(await call('/academic/quotes',withAuth(studentCookie,payload),201)).data.quote;
   isolatedIntakeIds.push(q.id);
   assert.deepEqual(q.serviceIds,['academic-editing','thesis-dissertation']);
   assert.match(q.serviceName,/Academic Editing.*Thesis/);
   assert.equal((await call('/academic/quotes',withAuth(studentCookie,{...payload,additionalServiceIds:['thesis-dissertation','academic-editing']}),201)).data.quote.id,q.id);
   await call('/academic/quotes',withAuth(studentCookie,{...payload,additionalServiceIds:['translation']}),409);
   await call('/academic/quotes',withAuth(studentCookie,{...payload,additionalServiceIds:['unsupported-service']}),400);
   const endpoint='/academic/quotes/'+q.id;
   const today=new Date().toISOString().slice(0,10);
   const capacityId='SPC-FEASIBILITY-'+random();
   await db.collection('academic_accounts').insertOne({id:capacityId,email:emailFor('capacity-review'),name:'Fictional combined capacity witness',
    role:'specialist',status:'active',verified:true,approved:true,
    specialistAgreementVersion:SPECIALIST_AGREEMENT.version,expertise:q.serviceIds,
    availabilityStatus:'available',maxConcurrentCases:1,activeAssignments:0,turnaroundDays:7});
   try{
    // Fault-inject urgent deadline only, keeping the real authenticated review and directory.
    await db.collection('academic_quotations').updateOne({id:q.id},{$set:{deadline:today}});
    await call(endpoint+'/feasibility',{cookie:studentCookie},403);
    const urgent=(await call(endpoint+'/feasibility',{cookie:managerCookie})).data.feasibility;
    assert.ok(urgent.availableCount>=1);
    assert.equal(urgent.normalTurnaroundFits,0);
    assert.equal(urgent.calendarDaysRemaining,0);
    assert.equal(urgent.deadline,today);
    assert.ok(!JSON.stringify(urgent).includes(capacityId),'Client Relations capacity summary must not disclose Specialist identities');
    await call(endpoint+'/scope',withAuth(rootCookie,{decision:'approved',note:'Reviewed both permitted services. Today is outside normal turnaround; negotiate the new written date before client consent.'}));
    const checked=await db.collection('academic_quotations').findOne({id:q.id});
    assert.equal(checked.scopeFeasibility.normalTurnaroundFits,0);
    assert.ok(!('scopeFeasibility' in (await call('/academic/quotes',{cookie:studentCookie})).data.quotes.find(x=>x.id===q.id)));
    console.log('SCENARIO WITNESS Q07: urgent same-day request checked against actual declared capacity; no automatic deadline promise');
   }finally{await db.collection('academic_accounts').deleteOne({id:capacityId})}
   const offer=(await call(endpoint+'/offer',withAuth(rootCookie,{priceMinor:25000,
    deliverables:'Editorial annotations plus independent thesis-structure coaching notes.',
    deliveryDeadline:payload.deadline,
    terms:'Both selected services are permitted, with one review round and original student authorship. The written delivery date replaces the requested same-day date.'}))).data.quote;
   assert.deepEqual(offer.serviceIds,q.serviceIds);
   assert.equal((await db.collection('academic_quotations').findOne({id:q.id})).offerFeasibility.deadline,payload.deadline);
   const accepted=(await call(endpoint+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}))).data.commission;
   assert.deepEqual(accepted.serviceIds,q.serviceIds);assert.equal(accepted.status,'awaiting_payment_integration');
   assert.equal(accepted.paymentStatus,'not_collected');
   assert.ok(!(await call('/academic/commissions',{cookie:otherCookie})).data.commissions.some(x=>x.id===accepted.id));
   await call('/academic/commissions/'+accepted.id+'/assignment-offer',withAuth(rootCookie,{specialistId:'SPC-UNRELATED',feeMinor:10000,terms:'No allocation before the real commissioning boundary.'}),409);
   await db.collection('academic_billing_records').deleteMany({commissionId:accepted.id});
   await db.collection('academic_commissions').deleteOne({id:accepted.id});
   console.log('SCENARIO WITNESS Q06: combined catalogue scope is durable, retry-bound, accepted explicitly, and carried into the unpaid commission');
  });
  await assertCheck('Q10 W18 named software qualification and accepted obligation',async()=>{
   const capacityId='SPC-TOOLS-'+random().toUpperCase(),toolCookie='ips_academic_session='+createSecurity(vars,{sandbox:true}).issue({role:'specialist',id:capacityId,version:1});
   const requestId=crypto.randomUUID(),payload={...brief('statistics'),subject:'Fictional statistical coaching with exact software',requirements:'Coach the student in lawful statistical interpretation using the named software on their own fictional dataset.',requiredTools:['SPSS','R'],requestId};
   const q=(await call('/academic/quotes',withAuth(studentCookie,payload),201)).data.quote;isolatedIntakeIds.push(q.id);
   assert.deepEqual(q.requiredTools,['r','spss']);
   assert.equal((await call('/academic/quotes',withAuth(studentCookie,{...payload,requiredTools:'r, spss'}),201)).data.quote.id,q.id);
   await call('/academic/quotes',withAuth(studentCookie,{...payload,requiredTools:['python']}),409);
   const endpoint='/academic/quotes/'+q.id;
   await db.collection('academic_accounts').insertOne({id:capacityId,email:emailFor('tools-review'),name:'Fictional software review witness',role:'specialist',status:'active',verified:true,approved:true,sessionVersion:1,specialistAgreementVersion:SPECIALIST_AGREEMENT.version,expertise:['statistics'],declaredTools:['r','spss'],availabilityStatus:'available',maxConcurrentCases:1,activeAssignments:0,turnaroundDays:2});
   let jobId;
   const propose=async tools=>(await call('/specialist/expertise-change',withAuth(toolCookie,{expertise:['statistics'],tools,reason:'Fictional independently reviewed software competency evidence for the selected named tools.'}),202)).data.proposal;
   const approve=async proposal=>call('/administration/people/'+capacityId+'/expertise-review',withAuth(rootCookie,{decision:'approve',proposalId:proposal.id,credentialEvidenceReviewed:true,reviewNote:'Fictional review: checked the named software competency evidence for this isolated qualification.'}));
   try{
    const before=(await call(endpoint+'/feasibility',{cookie:managerCookie})).data.feasibility;assert.equal(before.availableCount,0);
    assert.deepEqual(before.requiredTools,['r','spss']);assert.ok(!JSON.stringify(before).includes(capacityId));
    await call(endpoint+'/scope',withAuth(rootCookie,{decision:'approved',note:'Fictional scoped coaching, conditional capacity confirmed before allocation.'}));
    await call(endpoint+'/offer',withAuth(rootCookie,{priceMinor:25000,deliverables:'Documented coaching in the named statistical software.',terms:'Student retains authorship. Fictional evaluation only; allocation requires independently reviewed software capability.'}));
    const job=(await call(endpoint+'/decision',withAuth(studentCookie,{decision:'accept',offerVersion:1}))).data.commission;jobId=job.id;assert.deepEqual(job.requiredTools,['r','spss']);
    await call('/evaluation/confirm-synthetic-payment/'+jobId,withAuth(rootCookie,{}));
    const offerPath='/academic/commissions/'+jobId+'/assignment-offer',offer={specialistId:capacityId,feeMinor:7000,terms:'Fictional scoped coaching in both required statistical software tools.'};
    await call(offerPath,withAuth(rootCookie,offer),409);
    const proposed=await propose(['R','SPSS']);
    await call(offerPath,withAuth(rootCookie,offer),409);
    await call('/administration/people/'+capacityId+'/expertise-review',withAuth(managerCookie,{decision:'approve',proposalId:proposed.id,credentialEvidenceReviewed:true,reviewNote:'This role is not permitted to approve professional eligibility.'}),403);
    await approve(proposed);
    assert.deepEqual((await db.collection('academic_accounts').findOne({id:capacityId})).approvedTools,['r','spss']);
    const directory=(await call('/operations/available-specialists?commissionId='+jobId,{cookie:rootCookie})).data;assert.ok(directory.specialists.some(a=>a.id===capacityId));
    assert.equal(directory.feasibility.availableCount,1);assert.ok(!JSON.stringify(directory.feasibility).includes(capacityId));
    await call(endpoint+'/feasibility',{cookie:managerCookie},404);
    const first=(await call(offerPath,withAuth(rootCookie,offer),201)).data;
    await approve(await propose(['R']));
    assert.equal((await db.collection('academic_commissions').findOne({id:jobId})).status,'ready_for_assignment');
    await call('/academic/commissions/'+jobId+'/assignment-decision',withAuth(toolCookie,{decision:'accept',offerVersion:first.offerVersion}),409);
    await call(offerPath,withAuth(rootCookie,offer),409);
    await approve(await propose(['R','SPSS']));
    const second=(await call(offerPath,withAuth(rootCookie,offer),201)).data;assert.ok(second.offerVersion>first.offerVersion);
    await call('/academic/commissions/'+jobId+'/assignment-decision',withAuth(toolCookie,{decision:'accept',offerVersion:second.offerVersion}));
    const accepted=await db.collection('academic_commissions').findOne({id:jobId});assert.equal(accepted.specialistId,capacityId);
    await approve(await propose(['R']));
    const preserved=await db.collection('academic_commissions').findOne({id:jobId});assert.deepEqual(preserved.acceptedAssignment,accepted.acceptedAssignment);assert.equal(preserved.status,accepted.status);
    console.log('SCENARIO WITNESS Q10 W18 O04: exact approved software capacity, no identities in feasibility, pending offer withdrawal and preserved accepted obligation');
   }finally{
    if(jobId){await db.collection('academic_billing_records').deleteMany({commissionId:jobId});await db.collection('academic_specialist_compensation').deleteMany({commissionId:jobId});await db.collection('academic_commissions').deleteOne({id:jobId});}
    await db.collection('academic_accounts').deleteOne({id:capacityId});
   }
  });
  console.log('IPS_ACADEMIC_SERVICE_INTAKE_SCOPE_GREEN 16 catalogue-specific fictional cases; 4 negative intake and prohibited-scope checks; combined-scope witness; no professional-delivery or owner-acceptance claim');
 }finally{
  // Preserve the actual audit events and console evidence, but remove only
  // these disposable quote fixtures so the original browser dataset is intact.
  if(isolatedIntakeIds.length)await db.collection('academic_quotations').deleteMany({id:{$in:isolatedIntakeIds}});
 }
 console.log('IPS_ACADEMIC_REAL_MONGODB_LIFECYCLE_GREEN '+checks+' verified business and security checks, full edited academic file, QA/revision loop');
}catch(err){console.error('IPS_ACADEMIC_LIFECYCLE_FAIL',String(err),stderr);process.exitCode=1}
finally{try{await browserCase?.closeCaseBrowser()}catch{}try{await client?.close()}catch{}server.kill('SIGTERM');await sleep(250);await mockScanner.close()}

// Independently scoped evaluation process, fresh per-process sandbox rate window.
// Do not reset any production rate limiter or remove the first suite's evidence.
if(!process.exitCode){
 const catalogue=spawn(process.execPath,['scripts/verify-catalogue-delivery.mjs'],{env:vars,stdio:'inherit'});
 const result=await new Promise((resolve,reject)=>{catalogue.once('error',reject);catalogue.once('exit',(code,signal)=>resolve({code,signal}));});
 if(result.code!==0||result.signal){console.error('IPS_CATALOGUE_DELIVERY_SUBPROCESS_FAIL',result);process.exitCode=1;}
}
