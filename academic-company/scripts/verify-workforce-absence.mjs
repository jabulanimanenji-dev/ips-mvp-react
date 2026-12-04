/* Browser proof for two concurrent cases during staff absence, with disposable MongoDB. */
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
const pass=[];
function verified(title){pass.push(title);console.log('PASS WORKFORCE '+title)}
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

 const manager=fixture('EMP-ABSENCE-MANAGER','Fictional Client Relations Manager','manager','client_relations');
 const absent=fixture('EMP-ABSENCE-FORMER','Fictional Absent Coordinator','staff','client_relations',manager.id);
 const cover=fixture('EMP-ABSENCE-COVER','Fictional Cover Coordinator','staff','client_relations',manager.id);
 const outOfScope=fixture('EMP-ABSENCE-QA','Fictional Quality Manager','manager','quality_assurance');
 const student=fixture('STU-ABSENCE-CHECK','Fictional Student','student','');
 await accounts.insertMany([manager,absent,cover,outOfScope,student]);
 const originalHistory={action:'initial_claim',department:'client_relations',from:'',to:absent.id,by:manager.id,reason:'Original fictional intake',at:stamp};
 const make=(key,subject,status)=>({id:'IPS-A-ABSENCE-'+key,quoteId:'IPS-Q-ABSENCE-'+key,subject,serviceId:'academic-editing',serviceName:'Academic editing',
  studentId:student.id,coordinatorId:absent.id,coordinatorManagerId:manager.id,caseOwnershipHistory:[originalHistory],
  status,paymentStatus:'synthetic_test_only',createdAt:stamp,updatedAt:stamp,synthetic:true});
 const cases=[make('THESIS','Fictional thesis editing at school holiday','specialist_assigned'),make('ARTICLE','Fictional journal article during coordinator absence','specialist_assigned')];
 const closed=make('CLOSED','Fictional previously closed editing case','completed');
 await jobs.insertMany([...cases,closed]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [mc,ac,cc,sc]=await Promise.all(Array.from({length:4},()=>browser.newContext()));
 const mp=await signIn(mc,manager.email,pw);
 await signIn(ac,absent.email,pw);const cp=await signIn(cc,cover.email,pw);const sp=await signIn(sc,student.email,pw);
 const end='/administration/people/'+absent.id;
 const route=c=>'/academic/commissions/'+c.id;
 for(const c of cases){await call(ac,route(c),200);await call(cc,route(c),403);}
 const reason='Approved fictional absence coverage: both editing cases must continue during coordinator leave.';
 await call(mc,end+'/handover',409,{replacementId:outOfScope.id,reason});
 await call(ac,end+'/handover',403,{replacementId:cover.id,reason});
 const menu=mp.locator('.sidebar [data-tab=workforce]');
 await menu.click();await mp.locator('[data-action=person-manage][data-id="'+absent.id+'"]').click();
 const form=mp.locator('form[data-form=people-handover]');
 await form.locator('select').selectOption(cover.id);
 await form.locator('textarea').fill(reason);
 await mp.screenshot({path:join(out,'01-absence-coverage-confirmation.png')});
 const moved=await postWithUI(mp,end+'/handover',()=>form.getByRole('button',{name:'Transfer active responsibilities'}).click());
 assert.equal(moved.transferred.commissions,2);
 assert.equal(moved.complete,true);
 await form.waitFor({state:'hidden'});
 await mp.getByText('Active responsibilities were transferred',{exact:false}).first().waitFor({timeout:5000});
 await mp.screenshot({path:join(out,'02-transfer-result.png')});
 const message='I am covering this academic editing case while your coordinator is on leave.';
 for(const [index,c] of cases.entries()){
  const saved=await jobs.findOne({id:c.id});
  assert.equal(saved.coordinatorId,cover.id);assert.equal(saved.coordinatorManagerId,manager.id);
  for(const field of ['subject','studentId','quoteId','status','paymentStatus'])assert.equal(saved[field],c[field]);
  assert.deepEqual(saved.caseOwnershipHistory[0],originalHistory);
  assert.deepEqual(Object.fromEntries(['action','from','to','by','reason'].map(k=>[k,saved.caseOwnershipHistory[1][k]])),
   {action:'workforce_handover',from:absent.id,to:cover.id,by:manager.id,reason});
  await call(ac,'/session',200);
  await call(ac,route(c),403);
  await call(ac,route(c)+'/messages',403,{body:message,audience:'student'});
  await call(ac,'/operations/'+c.id+'/files',403);
  const staleQueue=await call(ac,'/administration/queues',200);
  assert.ok(!staleQueue.queues.flatMap(q=>q.items).some(item=>item.id===c.id));
  await cp.locator('.sidebar [data-tab=queues]').click();
  const open=cp.locator('[data-action=queue-open][data-id="'+c.id+'"]');
  await open.waitFor({timeout:8000});await open.click();
  const reply=cp.locator('form[data-form=commission-message]');
  await reply.locator('[name=audience]').selectOption('student');
  await reply.locator('[name=body]').fill(message);
  const sent=await postWithUI(cp,route(c)+'/messages',()=>reply.getByRole('button',{name:'Send message'}).click(),201);
  assert.equal(sent.message.actorId,cover.id);
  const seen=await call(sc,route(c)+'/messages',200);
  assert.ok(seen.messages.some(m=>m.id===sent.message.id&&m.body===message));
  await cp.getByText(message,{exact:true}).waitFor();
  await cp.screenshot({path:join(out,'03-receiving-case-'+(index+1)+'.png')});
 }
 const before=await jobs.findOne({id:closed.id});
 assert.equal(before.coordinatorId,absent.id);assert.equal(before.caseOwnershipHistory.length,1);
 const repeated=await call(mc,end+'/handover',200,{replacementId:cover.id,reason});
 assert.equal(repeated.transferred.commissions,0);
 assert.equal(await audit.countDocuments({ref:{$in:cases.map(c=>c.id)},actorId:manager.id,action:'academic_workforce_case_handed_over'}),2);
 await sp.locator('.sidebar [data-tab=commissions]').click();
 await sp.locator('[data-action=commission-open][data-id="'+cases[0].id+'"]').click();
 await sp.getByText(message,{exact:true}).waitFor();
 await sp.screenshot({path:join(out,'04-student-received-the-coverage-message.png')});
 await writeFile(join(out,'absence-result.json'),JSON.stringify({
  source:env.RENDER_GIT_COMMIT,records:cases.map(c=>c.id),closedUnchanged:closed.id,
  operator:manager.name,oldOwner:absent.name,newOwner:cover.name,coverageReason:reason,
  oldSessionAuthenticatedButDenied:true,historyPreserved:true,studentReceivedTwoPrivateReplies:true,
  duplicateTransferChangedNothing:true,paymentsChanged:false,ownerAcceptance:false,hosted:false
 },null,2)+String.fromCharCode(10));
 verified('Two live editing cases moved to a same-team colleague. Former coordinator denied while signed in; both original case histories and the closed job preserved; new coordinator sends a private reply on both existing records.');
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
