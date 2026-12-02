// Separate disposable evaluation runtime: preserve the first suite's abuse-limit
// evidence and original browser/restore fixtures. No production network, accounts,
// credential authority, provider payment or professional accreditation is claimed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import mongoose from 'mongoose';
import {setTimeout as sleep} from 'node:timers/promises';
import {createSecurity} from '../src/security.mjs';
import {SPECIALIST_AGREEMENT} from '../src/specialist-agreement.mjs';
import {startFakeClamd} from './scan-test-server.mjs';

const env=process.env;
assert.equal(env.IPS_ACADEMIC_MODE,'evaluation');
assert.equal(env.NODE_ENV,'test');
assert.equal(env.MONGODB_URI,'mongodb://127.0.0.1:27017/ips_academic_sandbox');
assert.equal(env.ROOT_EMAIL,'nyoro.ips-academic-test@example.org');
assert.equal(env.IPS_ACADEMIC_TEST_SETTLEMENT,'true');
const scanner=await startFakeClamd();
const url='http://127.0.0.1:18124';
const vars={...env,PORT:'18124',PUBLIC_APP_URL:url,IPS_CLAMAV_PORT:String(scanner.port)};
const app=spawn(process.execPath,['src/app.mjs'],{env:vars,stdio:['ignore','pipe','pipe']});
let diagnostics='',connection,studentId,wrongId,db;
for(const stream of [app.stdout,app.stderr])stream.on('data',d=>diagnostics=(diagnostics+String(d)).slice(-3000));
const code=()=>crypto.randomBytes(7).toString('hex').toUpperCase();
const cookies=createSecurity(vars,{sandbox:true});
const session=(id,role,version=1)=>'ips_academic_session='+cookies.issue({id,role,version});
const request=async(endpoint,{cookie,body}={},status=200)=>{
 const r=await fetch(url+'/api'+endpoint,{method:body===undefined?'GET':'POST',
  headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{Origin:url,'Content-Type':'application/json'})},
  body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(14000)});
 const raw=await r.text();let data;try{data=JSON.parse(raw)}catch{data={raw}}
 assert.equal(r.status,status,endpoint+': '+JSON.stringify(data).slice(0,350));return data;
};
const samples=[
 ['SV01','coursework-guidance','Rubric and independent practice tutorial','Compare the practice answer with the stated rubric.','Practice only: the rubric asks for an explanation and supporting evidence. Identify your own claim, then check whether each supporting sentence explains its relevance. Try explaining the concept aloud before revising.'],
 ['SV02','thesis-dissertation','Independent dissertation plan','Review an author-owned research question and milestone plan.','Practice only: narrow the broad question to one population, context and outcome. Discuss feasibility with the supervisor. Set separate milestones for searching, protocol review, analysis and author-written reporting.'],
 ['SV03','research-capstone','Capstone feasibility consultation','Review milestones and constraints for student-owned design.','Practice only: make a requirements matrix with constraint, planned check and evidence. Test the smallest prototype first. Distinguish the student-designed solution from advisory feedback in the report.'],
 ['SV04','research-proposals','Proposal sampling coaching','Explain a feasible research question and sampling approach.','Practice only: state inclusion and exclusion criteria before recruitment. Explain whether purposive or random sampling fits the research question. Obtain ethics approval before recruiting participants.'],
 ['SV05','literature-reviews','Search strategy consultation','Teach database search and transparent source screening.','Practice only: combine concept synonyms using OR and separate concepts using AND. Record database, search date and exact query. Screen abstracts using predetermined criteria; never invent citations.'],
 ['SV06','research-methods','Interview instrument feedback','Review a fictional interview study design without real participant data.','Practice only: use open-ended questions, avoid leading wording and pilot the instrument. Plan voluntary consent, withdrawal and secure de-identification before data collection.'],
 ['SV07','statistics','Regression diagnostics tutoring','Explain residual interpretation with fictional practice values.','Synthetic practice values only: x=1,2,3 and y=2,4,5. Plot residuals against fitted values; a pattern may indicate model misspecification. Interpret the slope with units, and do not infer causal effect from association.'],
 ['SV08','data-cleaning','Synthetic cleaning and visualization','Document missing values and transparent chart choices.','Fictional practice table: A=4, B=missing, C=6. Preserve the raw column, mark missing values explicitly, document any imputation rule, and show sample size with each chart. Never replace missing values silently.'],
 ['SV09','qualitative','Fictional interview coding coaching','Explain a transparent coding framework for consented material.','Fictional excerpt: I need more time to review. Initial code: time constraint. Compare the code across excerpts and keep an audit memo. Distinguish a tentative theme from a finding supported by actual data.'],
 ['SV10','academic-editing','Author-owned draft feedback','Review clarity and explain the proposed changes.','Practice comment: the phrase very important is vague. Ask the author to specify the actual reason and cite supporting evidence. Preserve meaning, attribution and the author’s own intellectual contribution.'],
 ['SV11','references-formatting','Reference consistency audit','Teach accurate citation-format review without making up sources.','Practice only: match every in-text citation to an existing bibliography entry. Flag any missing author, date, title or identifier for verification. Check formatting against the institution’s selected style.'],
 ['SV12','presentations','Accessible research poster coaching','Review the hierarchy and readability of an authorized practice poster.','Practice only: reserve the top area for question and purpose, use a consistent reading order, explain axes and units, add text labels and adequate contrast. Keep supporting text concise.'],
 ['SV13','defence','Mock defense rehearsal','Prepare independent explanation and constructive mock questions.','Practice questions: Why did you choose this design? Which limitations matter most? What evidence supports your interpretation? Rehearse a concise response in your own words and identify unresolved issues.'],
 ['SV14','study-mentoring','Independent study schedule','Plan realistic independent revision milestones.','Practice schedule: choose one learning objective for each session, work on retrieval practice for 25 minutes, then review errors and take a break. At the end of the week, adjust milestones using your actual progress.'],
 ['SV15','technical-academic','Debugging walkthrough','Teach debugging on fictional student-owned practice code.','Practice only: for input [2,3], define expected sum 5 before running the code. Inspect loop bounds and add an empty-list test. Record expected versus observed output and explain the fix yourself.'],
 ['SV16','translation','Terminology coaching','Review a short fictional author-owned translation example.','Practice terminology: English informed consent may be Polish świadoma zgoda in an appropriate research context. Verify the discipline’s preferred wording and preserve original meaning; ask the author to review ambiguity.']
];
const quotes=[],jobs=[],accounts=[];
try{
 for(let i=0;i<100;i++){try{const h=await request('/health');if(h.ready)break}catch{}if(i===99)throw Error('Catalogue delivery server did not boot: '+diagnostics);await sleep(220)}
 connection=await mongoose.createConnection(vars.MONGODB_URI).asPromise();db=connection.db;
 const catalogue=await request('/catalogue');
 assert.deepEqual(samples.map(s=>s[1]).sort(),catalogue.services.map(s=>s.id).sort());
 const root=await db.collection('academic_root_credentials').findOne({id:vars.ROOT_EMAIL});
 assert.ok(root&&Number.isSafeInteger(root.sessionVersion));
 const rootCookie=session(root.id,'root',root.sessionVersion);
 const makeAccount=async(role,expertise=[])=>{
  const id=(role==='student'?'STU-':'SPC-')+'DELIVERY-'+code(),at=new Date();
  const data={id,email:id.toLowerCase()+'@example.org',username:id.toLowerCase(),name:'Fictional delivery qualification '+role,
   role,status:'active',verified:true,approved:true,sessionVersion:1,contactPreference:'workspace',
   createdAt:at,updatedAt:at,...(role==='specialist'?{specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   expertise,availabilityStatus:'available',maxConcurrentCases:1,activeAssignments:0,turnaroundDays:5}:{})};
  await db.collection('academic_accounts').insertOne(data);accounts.push(id);return {id,cookie:session(id,role)};
 };
 const student=await makeAccount('student'),unrelated=await makeAccount('student');
 // Every commissioned sample has a different test-only, specifically scoped
 // account. This verifies actual authorization, not professional credentials.
 for(const [scenario,serviceId,subject,requirements,artifact] of samples){
  const specialist=await makeAccount('specialist',[serviceId]);
  const wrong=await makeAccount('specialist',[samples.find(s=>s[1]!==serviceId)[1]]);
  const deadline=new Date(Date.now()+20*86400000).toISOString().slice(0,10);
  const q=(await request('/academic/quotes',{cookie:student.cookie,body:{serviceId,academicLevel:'Undergraduate',
   subject:'Fictional delivery '+subject,requirements,institutionGuidance:'Fictional authorized practice only; retain independent authorship.',
   deadline,integrityAcknowledged:true,contactChannel:'workspace',requestId:crypto.randomUUID()}},201)).quote;
  quotes.push(q.id);const qp='/academic/quotes/'+q.id;
  await request(qp+'/scope',{cookie:rootCookie,body:{decision:'approved',note:'Reviewed permitted scope for the fictional training artifact only. No assessed work or grade assurance.'}});
  const written=(await request(qp+'/offer',{cookie:rootCookie,body:{priceMinor:18000,deliverables:requirements,
   terms:'Fictional practice consultation, one feedback revision, no misrepresentation or collected payment.'}})).quote;
  const job=(await request(qp+'/decision',{cookie:student.cookie,body:{decision:'accept',offerVersion:written.offerVersion}})).commission;
  jobs.push(job.id);assert.equal(job.serviceId,serviceId);assert.equal(job.paymentStatus,'not_collected');
  const jp='/academic/commissions/'+job.id;
  const terms={specialistId:specialist.id,feeMinor:7000,terms:'Voluntary fictional feedback for the agreed single service and independent authorship.'};
  await request(jp+'/assignment-offer',{cookie:rootCookie,body:terms},409);
  await request('/evaluation/confirm-synthetic-payment/'+job.id,{cookie:rootCookie,body:{}});
  await request(jp+'/assignment-offer',{cookie:rootCookie,body:{...terms,specialistId:wrong.id}},409);
  const offer=await request(jp+'/assignment-offer',{cookie:rootCookie,body:terms},201);
  await request(jp+'/assignment-decision',{cookie:wrong.cookie,body:{decision:'accept',offerVersion:offer.offerVersion}},409);
  await request(jp+'/assignment-decision',{cookie:specialist.cookie,body:{decision:'accept',offerVersion:offer.offerVersion}});
  const bytes=Buffer.from(artifact+'\n');
  const uploaded=await request(jp+'/submission',{cookie:specialist.cookie,body:{filename:scenario.toLowerCase()+'-practice-feedback.txt',
   mime:'text/plain',data:bytes.toString('base64')}},201);
  await request('/academic/files/'+uploaded.submissionId,{cookie:student.cookie},403);
  await request(jp+'/quality',{cookie:wrong.cookie,body:{fileId:uploaded.submissionId,decision:'approve',note:'Unqualified party must not perform QA.'}},403);
  const reviewed=await request(jp+'/quality',{cookie:rootCookie,body:{fileId:uploaded.submissionId,decision:'approve',
   note:'Reviewed the fictional practice artifact for the accepted service, permitted scope and authorized client release.'}});
  assert.equal(reviewed.commission.status,'client_delivery');
  await request('/academic/files/'+uploaded.submissionId,{cookie:unrelated.cookie},403);
  const download=await fetch(url+'/api/academic/files/'+uploaded.submissionId,{headers:{Cookie:student.cookie}});
  assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
  const completed=(await request(jp+'/student-decision',{cookie:student.cookie,body:{decision:'accept',fileId:uploaded.submissionId}})).commission;
  assert.equal(completed.status,'completed');assert.equal(completed.serviceId,serviceId);
  const stored=await db.collection('academic_commissions').findOne({id:job.id});
  assert.equal(stored.paymentStatus,'synthetic_test_only');
  assert.equal(stored.releasedFileId,uploaded.submissionId);
  const digest=crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(uploaded.checksum,digest);
  const fee=await db.collection('academic_specialist_compensation').findOne({commissionId:job.id});
  assert.equal(fee.proposedFeeMinor,7000);assert.equal(fee.status,'accepted');
  console.log('SCENARIO WITNESS '+scenario+' full fictional service journey: '+serviceId+', scoped Specialist consent, QA release, exact client bytes SHA256 '+digest+', client acceptance; synthetic payment only');
 }
 console.log('IPS_CATALOGUE_DELIVERY_GREEN 16/16 distinct fictional service workflows; no actual professional work, payment or owner acceptance claimed');
}catch(error){console.error('IPS_CATALOGUE_DELIVERY_FAIL',String(error),diagnostics);process.exitCode=1}
finally{
 try{if(db){
  if(jobs.length){
   await db.collection('academic_private_files').deleteMany({commissionId:{$in:jobs}});
   await db.collection('academic_case_messages').deleteMany({commissionId:{$in:jobs}});
   await db.collection('academic_specialist_compensation').deleteMany({commissionId:{$in:jobs}});
   await db.collection('academic_billing_records').deleteMany({commissionId:{$in:jobs}});
   await db.collection('academic_commissions').deleteMany({id:{$in:jobs}});
  }
  if(quotes.length)await db.collection('academic_quotations').deleteMany({id:{$in:quotes}});
  if(accounts.length)await db.collection('academic_accounts').deleteMany({id:{$in:accounts}});
 }}finally{await connection?.close();app.kill('SIGTERM');await sleep(250);await scanner.close()}
}
