/* Root Reports browser and aggregate proof. Uses disposable MongoDB and no live integrations. */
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
 const accounts=con.db.collection('academic_accounts'), jobs=con.db.collection('academic_commissions');
 const pw='OnlyFictionalStaff2026!', stamp=new Date();
 const fixture=(id,name,role,department,managerId='')=>({id,name,role,department,managerId,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',approved:false,synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace'});


 const student=fixture('STU-REPORTS','Fictional Reports Student','student','');
 const manager=fixture('EMP-REPORTS-MANAGER','Fictional Reports Manager','manager','client_relations');
 const staff=fixture('EMP-REPORTS-STAFF','Fictional Reports Staff','staff','client_relations',manager.id);
 const specialist={...fixture('SPC-REPORTS','Fictional Reports Specialist','specialist',''),approved:true};
 await accounts.insertMany([student,manager,staff,{...specialist,
  specialistAgreementVersion:SPECIALIST_AGREEMENT_VERSION,availabilityStatus:'available',
  expertise:['academic-editing','thesis-dissertation'],maxConcurrentCases:5,activeAssignments:3}]);
 const ago=days=>new Date(stamp.getTime()-days*86400000);
 const marker='PRIVATE REPORTING SUBJECT SHOULD NEVER APPEAR';
 const job=(key,status,extra={})=>({id:'IPS-A-REPORT-'+key,quoteId:'IPS-Q-REPORT-'+key,
  subject:marker,serviceId:'academic-editing',serviceName:'Academic editing',studentId:student.id,
  coordinatorId:manager.id,specialistId:specialist.id,status,paymentStatus:'synthetic_test_only',
  createdAt:ago(40),updatedAt:stamp,synthetic:true,...extra});
 const completed=(key,day)=>job(key,'completed',{milestones:[{name:'Secure final delivery',status:'complete',at:ago(day)}]});
 const waiting=job('ACCEPT','client_delivery',{releasedFileId:'FILE-ROOT-REPORT-ACCEPT',deliveryReleasedAt:stamp,
  milestones:[{name:'Secure final delivery',status:'pending',at:stamp}]});
 await jobs.insertMany([completed('TWO-DAYS',2),completed('THIRTY-DAYS',20),completed('SIXTY-DAYS',60),
  completed('OLD',100),job('UNDATED','completed'),{...completed('ASSISTED',1),rootEvaluationDecision:true},job('QA','qa_pending',{qaSubmittedAt:ago(2)}),
  job('OVERDUE','specialist_assigned',{deadline:ago(2).toISOString().slice(0,10)}),
  job('UNPAID','awaiting_payment_integration',{paymentStatus:'not_collected',deadline:ago(2).toISOString().slice(0,10)}),waiting]);
 const bucket=new mongoose.mongo.GridFSBucket(con.db,{bucketName:'academic_document_blobs'});
 const bytes=Buffer.from('Fictional approved academic editorial feedback for the reporting qualification.');
 const upload=bucket.openUploadStream('reporting-demo.txt');
 await new Promise((ok,fail)=>{upload.once('error',fail);upload.once('finish',ok);upload.end(bytes)});
 await con.db.collection('academic_private_files').insertOne({id:waiting.releasedFileId,commissionId:waiting.id,filename:'reporting-demo.txt',
  mime:'text/plain',kind:'academic_submission',purpose:'deliverable',scanStatus:'synthetic_not_scanned',createdAt:stamp,
  byteLength:bytes.length,blobId:upload.id});
 await con.db.collection('academic_quotations').insertMany(Array.from({length:53},(_,i)=>({
  id:'IPS-Q-REPORTS-'+i,status:'received',subject:marker,studentId:student.id,
  createdAt:i<52?ago(1):stamp,updatedAt:stamp,synthetic:true,
  serviceId:'academic-editing',...(i===0?{serviceIds:['academic-editing','thesis-dissertation']}: {})})));
 await con.db.collection('academic_quotations').insertOne({id:'IPS-Q-REPORT-PRIOR',status:'clarify',
  studentId:student.id,subject:marker,serviceId:'thesis-dissertation',createdAt:ago(10),updatedAt:stamp,synthetic:true});
 await con.db.collection('academic_support_cases').insertOne({id:'IPS-S-REPORT-FIXTURE',ownerId:student.id,
  subject:marker,status:'open',updatedAt:ago(1),createdAt:ago(1),synthetic:true});
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,sc,mc,ac,xc,gc]=await Promise.all(Array.from({length:6},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD),sp=await signIn(sc,student.email,pw);
 const m=await signIn(mc,manager.email,pw),a=await signIn(ac,staff.email,pw),x=await signIn(xc,specialist.email,pw);
 const path='/administration/reports',capacityPath='/administration/report-capacity';
 await call(gc,path,401);
 await call(gc,capacityPath,401);
 for(const [ctx,page] of [[sc,sp],[mc,m],[ac,a],[xc,x]]){
  await call(ctx,path+'?days=90',403);
  await call(ctx,capacityPath+'?days=90',403);
  assert.equal(await page.locator('[data-tab=reports]').count(),0);
 }
 await call(rc,path+'?days=1',400);
 await call(rc,path+'?days=7&days=30',400);
 await call(rc,capacityPath+'?days=0',400);
 await call(rc,capacityPath+'?days=7&days=30',400);
 const recent=await call(rc,capacityPath+'?days=7',200);
 const service=id=>recent.byService.find(x=>x.id===id);
 assert.deepEqual(recent.demand,{current:53,prior:1,unclassifiedCurrent:0,unclassifiedPrior:0});
 assert.deepEqual(recent.specialistPool,{withOpenSlots:1,openSlots:1});
 assert.deepEqual([service('academic-editing').requests,service('thesis-dissertation').requests,
  service('thesis-dissertation').previousRequests,service('thesis-dissertation').openSlots],[53,1,1,1]);
 assert.equal(recent.storage.logicalBytes,bytes.length);
 assert.equal(recent.storage.retainedUploads.current.bytes,bytes.length);
 const capacityText=JSON.stringify(recent);
 for(const privateValue of [marker,specialist.name,student.id,student.email,'reporting-demo.txt'])
  assert.ok(!capacityText.includes(privateValue));
 const capacityHeaders=(await rc.request.get(origin+'/api'+capacityPath)).headers();
 assert.match(capacityHeaders['cache-control'],/private/);assert.match(capacityHeaders['cache-control'],/no-store/);
 const by=(days)=>call(rc,path+'?days='+days,200);
 for(const [day,count] of [[7,1],[30,2],[90,3]]){
  const report=await by(day);
  assert.equal(report.days,day);assert.equal(report.completedInPeriod,count);assert.equal(report.completedWithoutDate,1);
  assert.deepEqual(report.intake,{total:53,overdue:52});assert.deepEqual(report.quality,{total:1,overdue:1});
  assert.deepEqual(report.delivery,{total:1,waitingAssignment:0,overdue:1});
  assert.deepEqual(report.studentDecision,{total:1,overdue:0});assert.deepEqual(report.support,{total:1,overdue:1});
  assert.ok(!JSON.stringify(report).includes(marker)&&!JSON.stringify(report).includes(student.id));
 }
 const rootReport=await rc.request.get(origin+'/api'+path);
 assert.match(rootReport.headers()['cache-control'],/private/);assert.match(rootReport.headers()['cache-control'],/no-store/);
 await rp.getByRole('button',{name:'Open Reports',exact:true}).click();
 await rp.getByRole('heading',{name:'Reports',exact:true}).waitFor();
 const count=rp.locator('.report-total strong');
 await count.getByText('2',{exact:true}).waitFor();
 const seven=rp.getByRole('button',{name:'Last 7 days',exact:true});
 await seven.focus();await rp.keyboard.press('Enter');
 await count.getByText('1',{exact:true}).waitFor();
 assert.equal(await seven.getAttribute('aria-pressed'),'true');
 assert.equal(await seven.evaluate(el=>document.activeElement===el),true);
 await rp.getByRole('heading',{name:'Demand, staffing and storage planning'}).waitFor();
 await rp.getByText('Compare demand and declared availability by service',{exact:true}).click();
 await rp.getByText('Thesis & Dissertation Guidance',{exact:true}).last().waitFor();
 await rp.getByText('Logical file bytes exclude deleted files',{exact:false}).waitFor();
 await rp.getByText('Planning example:',{exact:true}).waitFor();
 await rp.screenshot({path:join(out,'01-nyoro-report-before-student-acceptance.png')});
 await sp.locator('.sidebar [data-tab=commissions]').click();
 await sp.locator('[data-action=commission-open][data-id="'+waiting.id+'"]').click();
 const form=sp.locator('form[data-form=student-decision]');
 const recorded=await postWithUI(sp,'/academic/commissions/'+waiting.id+'/student-decision',
  ()=>form.getByRole('button',{name:'Send my decision',exact:true}).click());
 assert.equal(recorded.commission.status,'completed');
 await sp.getByText('Your academic delivery decision is saved.',{exact:true}).waitFor();
 await sp.screenshot({path:join(out,'02-student-accepts-the-written-delivery.png')});
 await rp.getByRole('button',{name:'Refresh report',exact:true}).click();
 await count.getByText('2',{exact:true}).waitFor();
 assert.deepEqual((await by(7)).studentDecision,{total:0,overdue:0});
 assert.deepEqual(await Promise.all([7,30,90].map(async day=>(await by(day)).completedInPeriod)),[2,3,4]);
 assert.equal((await jobs.findOne({id:waiting.id})).paymentStatus,'synthetic_test_only');
 await rp.screenshot({path:join(out,'03-nyoro-report-updates-from-real-student-action.png')});
 await rp.getByRole('button',{name:'Open actionable queues',exact:true}).click();
 await rp.getByRole('heading',{name:'Department queues',exact:true}).first().waitFor();
 await rp.getByRole('button',{name:'← Back',exact:true}).click();
 await count.getByText('2',{exact:true}).waitFor();
 await rp.setViewportSize({width:390,height:844});
 const wide=await rp.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
 assert.equal(wide,false);
 await rp.screenshot({path:join(out,'04-reports-mobile.png')});
 await writeFile(join(out,'reports-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,windowsDays:[7,30,90],initialCounts:[1,2,3],afterActualFictionalStudentAcceptance:[2,3,4],
  wholeQueue:53,overdueIntake:52,authorized:'Nyoro Root only', nonRootDenied:['Guest','Student','Specialist','Manager','Staff'],
  currentCase:waiting.id,historicalUndatedExcluded:1,keptPrivate:true,mobileWidth:390,paymentChanged:false,operatingCapacity:recent
 },null,2)+String.fromCharCode(10));
 console.log('IPS_ROOT_REPORTS_GREEN: real MongoDB counts, three periods, 53-record queue, fresh authenticated Student acceptance, Root-only scope, keyboard and mobile.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
