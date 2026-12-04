// Independent exact-source recovery drill for retained closure and reviewed
// disclosures. Consumes only proof produced by the isolated fixture scripts.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import mongoose from 'mongoose';

const expected=process.env.GITHUB_SHA;
const close=JSON.parse(await readFile(process.argv[2],'utf8'));
const records=JSON.parse(await readFile(process.argv[3],'utf8'));
assert.match(expected||'',/^[0-9a-f]{40}$/);
assert.equal(close.source,expected);assert.equal(records.source,expected);
assert.ok(close.localOnly&&close.gateOffDeniedRoot&&!close.sharedReviewMutation&&!close.productionMutation);
assert.ok(records.otherRecipientDenied&&!records.sharedRecordsChanged&&!records.rawFileExported);
const origin='http://127.0.0.1:18124', uri='mongodb://127.0.0.1:27018/ips_academic_sandbox';
const root='nyoro.workforce-check@example.org',rootPassword='OnlyFictionalRoot2026!';
const fixtures='OnlyFictionalStaff2026!';
const env={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',MONGODB_URI:uri,
 PORT:'18124',PUBLIC_APP_URL:origin,ROOT_EMAIL:root,ROOT_PASSWORD:rootPassword,
 SESSION_SECRET:'test-only-ips-restored-privacy-session-secret-minimum-length',
 IPS_ACADEMIC_LOCAL_TOUR_TEST:'false',IPS_ACADEMIC_TEST_SETTLEMENT:'false',
 IPS_REVIEW_PERSISTENT_ATLAS:'false',RESEND_API_KEY:'',TELEGRAM_BOT_TOKEN:'',STRIPE_SECRET_KEY:'',
 IPS_CLAMAV_HOST:'',R2_ENDPOINT:'',RENDER_GIT_COMMIT:expected};
const app=spawn(process.execPath,['src/app.mjs'],{env,stdio:['ignore','pipe','pipe']});
let con,logs='';
for(const stream of [app.stdout,app.stderr])stream.on('data',d=>logs=(logs+String(d)).slice(-1600));
async function call(path,status,{body,cookie}={}){
 const r=await fetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',
  headers:{...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},
  body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(14000)});
 assert.equal(r.status,status,path+' returned '+r.status);
 return r;
}
async function login(email,password,status=200){
 const r=await call('/auth/login',status,{body:{email,password}});
 return (r.headers.get('set-cookie')||'').split(';')[0];
}
function digest(x){return createHash('sha256').update(x).digest('hex')}
try{
 let health;
 for(let i=0;i<80;i++){
  try{const r=await call('/health',200);health=await r.json();if(health.ready)break;}catch{}
  await delay(200);
 }
 assert.equal(health?.sourceCommit,expected,'Restored service did not boot on the exact source: '+logs);
 con=await mongoose.createConnection(uri,{serverSelectionTimeoutMS:5000}).asPromise();const db=con.db;
 const closureCase=await db.collection('academic_public_contacts').findOne({id:close.request,rightType:'closure',status:'closed'});
 const a=await db.collection('academic_accounts').findOne({id:closureCase?.sourceAccountId});
 assert.equal(a?.status,'closed_retained');assert.equal(a.sessionVersion,2);
 assert.equal(closureCase.closureOutcome.recordsRetained,true);
 assert.equal(closureCase.closureOutcome.automaticErasure,false);
 assert.equal(await db.collection('academic_audit_events').countDocuments({ref:close.request,action:'academic_account_closed_retaining_records'}),1);
 await login(a.email,fixtures,403);
 const rootCookie=await login(root,rootPassword);
 const studentCookie=await login('stu-received-owner@example.org',fixtures);
 const outsiderCookie=await login('stu-received-other@example.org',fixtures);
 const retained=await call('/academic/files/AF-CLOSE-RETAINED',200,{cookie:rootCookie});
 assert.equal(digest(Buffer.from(await retained.arrayBuffer())),close.retainedFileSha256);
 await call('/academic/files/AF-CLOSE-RETAINED',403,{cookie:outsiderCookie});
 const remaining=await (await call('/administration/public-contacts/'+close.signedOutRightsReference,200,{cookie:rootCookie})).json();
 assert.equal(remaining.case.status,'open');assert.equal(remaining.case.category,'privacy_request');
 for(const item of records.exercised){
  const route='/profile/privacy-requests/'+item.caseId+'/copy';
  await call(route,403,{cookie:outsiderCookie,body:{password:fixtures}});
  const r=await (await call(route,200,{cookie:studentCookie,body:{password:fixtures}})).json();
  assert.equal(r.scope,'one_reviewed_ips_record_addressed_to_account_v1');
  assert.equal(r.approvedRecord.reference,item.reference);
  assert.equal(r.approvedRecord.kind,item.kind);
  assert.equal(r.approvedRecord.excerpt,item.kind==='received_text_document'?
   'Your approved fictional academic document contains feedback.':'Your fictional academic enquiry has been reviewed.');
  assert.ok(!JSON.stringify(r).includes('third-party content'));
 }
 console.log('IPS_PRIVACY_RESTORE_GREEN retained closure, withdrawn access, original GridFS checksum, verified signed-out request and two scoped excerpts after independent restore');
}catch(e){console.error('IPS_PRIVACY_RESTORE_FAIL',e.message,logs);process.exitCode=1;}
finally{try{await con?.close()}finally{app.kill('SIGTERM');}}
