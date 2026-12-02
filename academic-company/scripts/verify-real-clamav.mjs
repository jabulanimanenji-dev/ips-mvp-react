// Genuine ClamAV qualification using only disposable localhost MongoDB/ClamAV.
// EICAR is the standard harmless antivirus test signature, not actual malware.
// No real users, messages, credentials, production data or paid service.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import {spawn,spawnSync} from 'node:child_process';
import mongoose from 'mongoose';
import {setTimeout as sleep} from 'node:timers/promises';
const origin='http://127.0.0.1:18124',uri='mongodb://127.0.0.1:27019/ips_academic_sandbox';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.IPS_REAL_CLAMAV_CI!=='true')
 throw Error('This proof requires the isolated GitHub scanner workflow.');
const env={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 MONGODB_URI:uri,PORT:'18124',PUBLIC_APP_URL:origin,
 ROOT_EMAIL:'nyoro.scanner-ci@example.org',ROOT_PASSWORD:'ScannerRootOnly2026!',
 SESSION_SECRET:crypto.randomBytes(48).toString('hex'),
 RESEND_API_KEY:'',FROM_EMAIL:'',RESEND_WEBHOOK_SECRET:'',
 TELEGRAM_BOT_TOKEN:'',IPS_TELEGRAM_BOT_USERNAME:'',IPS_TELEGRAM_WEBHOOK_SECRET:'',
 STRIPE_SECRET_KEY:'',IPS_ACADEMIC_TEST_SETTLEMENT:'false',
 IPS_REVIEW_PUBLIC_ENTRY:'false',IPS_REVIEW_PERSISTENT_ATLAS:'false',
 IPS_CLAMAV_HOST:'127.0.0.1',IPS_CLAMAV_PORT:'13310'};
function clamdCommand(command){
 return new Promise((resolve,reject)=>{
  const s=net.createConnection({host:'127.0.0.1',port:13310});let reply='';
  s.setTimeout(1800,()=>s.destroy(Error('ClamAV command timeout')));
  s.once('error',reject);s.once('connect',()=>s.write('z'+command+'\0'));
  s.on('data',b=>{reply+=b.toString();if(reply.includes('\0')){s.destroy();resolve(reply.split('\0')[0])}});
  s.once('close',()=>reject(Error('ClamAV command disconnected')));
 });
}
let server,conn;
async function api(path,{method='GET',body,cookie,headers={}}={},expected=200){
 const r=await fetch(origin+'/api'+path,{method,headers:{
  Origin:origin,...(cookie?{Cookie:cookie}:{}),
  ...(body&&!Buffer.isBuffer(body)?{'Content-Type':'application/json'}:{}),...headers},
  body:Buffer.isBuffer(body)?body:body?JSON.stringify(body):undefined,
  signal:AbortSignal.timeout(25000)});
 assert.equal(r.status,expected,path+' expected '+expected+' got '+r.status);
 return r;
}
try{
 let engine='';
 for(let i=0;i<100;i++){
  try{if(await clamdCommand('PING')==='PONG'){engine=await clamdCommand('VERSION');break}}catch{}
  await sleep(1200);
 }
 assert.match(engine,/^ClamAV /,'Real official ClamAV daemon not ready');
 console.log('IPS_GENUINE_CLAMAV_VERSION '+engine);
 server=spawn(process.execPath,['src/app.mjs'],{env,stdio:['ignore','pipe','pipe']});
 let output='';
 for(const stream of [server.stdout,server.stderr])stream.on('data',x=>{output=(output+String(x)).slice(-1600)});
 let ready=false;
 for(let i=0;i<100;i++){
  try{const r=await fetch(origin+'/api/health');if(r.ok&&(await r.json()).ready){ready=true;break}}catch{}
  if(server.exitCode!==null)break;
  await sleep(220);
 }
 assert.ok(ready,'Disposable academic scanner application did not start: '+output);
 conn=await mongoose.createConnection(uri).asPromise();const db=conn.db;
 const email='scanner-student@example.org',password='ScannerStudent2026!';
 await api('/auth/register',{method:'POST',body:{role:'student',username:'ScannerStudent',
  email,password,confirmPassword:password,privacyConsent:true}},202);
 const mail=await db.collection('academic_evaluation_mail').findOne({to:email});
 const token=mail?.text.match(/#verify=([A-Za-z0-9_-]{43})/)?.[1];
 assert.ok(token,'Isolated ownership verification must exist');
 const verified=await api('/auth/verify',{method:'POST',body:{email,token}});
 const cookie=verified.headers.get('set-cookie').split(';')[0];
 const q=(await (await api('/academic/quotes',{method:'POST',cookie,body:{
  serviceId:'academic-editing',academicLevel:'Undergraduate',subject:'Genuine scanner academic file test',
  requirements:'Please review the clarity of this independently authored fictional academic draft.',
  institutionGuidance:'Fictional CI document only',deadline:'',contactChannel:'workspace',
  integrityAcknowledged:true,requestId:crypto.randomUUID()}},201)).json()).quote;
 const upload=(name,body,expected)=>api('/academic/quotes/'+q.id+'/files-binary',{
  method:'POST',cookie,body,headers:{'Content-Type':'application/octet-stream',
   'X-IPS-File-Name':name,'X-IPS-File-Type':'text/plain'}},expected);
 const clean=Buffer.from('IPS fictional independently authored academic note for genuine antivirus screening.');
 const eicar=Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');
 const stored=(await (await upload('clean-reference.txt',clean,201)).json()).file;
 assert.equal(stored.sha256,crypto.createHash('sha256').update(clean).digest('hex'));
 const saved=await db.collection('academic_quote_files').findOne({id:stored.id});
 assert.equal(saved.scanStatus,'clean','Genuine ClamAV clean scan must be recorded before storage');
 const retrieved=await api('/academic/quote-files/'+stored.id,{cookie});
 assert.deepEqual(Buffer.from(await retrieved.arrayBuffer()),clean);
 const counts=async()=>[
  await db.collection('academic_quote_files').countDocuments({quoteId:q.id}),
  await db.collection('academic_document_blobs.files').countDocuments(),
  await db.collection('academic_document_blobs.chunks').countDocuments()];
 const before=await counts();
 assert.equal(before[0],1);assert.ok(before[1]>0&&before[2]>0);
 await upload('eicar-test.txt',eicar,422);
 assert.deepEqual(await counts(),before,'Rejected EICAR must persist neither metadata nor bytes');
 console.log('PASS IPS_GENUINE_AV_CLEAN_AND_EICAR: actual authenticated academic upload, private GridFS readback and blocked signature');
 const guestEmail='scanner-guest@example.org';
 const guest=(await (await api('/academic/guest-quote',{method:'POST',body:{serviceId:'academic-editing',academicLevel:'Undergraduate',subject:'Genuine guest scanner academic reference',requirements:'Please review the clarity of this independently authored fictional academic draft.',institutionGuidance:'Fictional CI document only',deadline:'',contactChannel:'email',username:'ScannerGuest',email:guestEmail,privacyConsent:true,integrityAcknowledged:true,requestId:crypto.randomUUID()}},202)).json()).reference;
 const guestMail=await db.collection('academic_evaluation_mail').findOne({to:guestEmail});
 const guestCode=guestMail?.text.match(/#guestconfirm=([A-Za-z0-9_-]{43})/)?.[1];assert.ok(guestCode);
 const guestVerified=await (await api('/academic/guest-confirm',{method:'POST',body:{email:guestEmail,reference:guest,token:guestCode}})).json();
 const guestUpload=(name,body,expected)=>api('/academic/guest-reference/'+guest+'/file',{method:'POST',body,headers:{'Content-Type':'application/octet-stream','X-IPS-File-Name':name,'X-IPS-File-Type':'text/plain','X-IPS-Guest-Reference-Token':guestVerified.guestReference.token,'X-IPS-Guest-Reference-Request':crypto.randomUUID()}},expected);
 const guestStored=(await (await guestUpload('guest-clean-reference.txt',clean,201)).json()).file;
 assert.equal((await db.collection('academic_quote_files').findOne({id:guestStored.id})).scanStatus,'clean');
 const root=await api('/auth/login',{method:'POST',body:{email:env.ROOT_EMAIL,password:env.ROOT_PASSWORD}});
 const rootCookie=root.headers.get('set-cookie').split(';')[0];
 assert.deepEqual(Buffer.from(await (await api('/academic/quote-files/'+guestStored.id,{cookie:rootCookie})).arrayBuffer()),clean);
 await api('/academic/quote-files/'+guestStored.id,{cookie},403);
 const guestCounts=async()=>[await db.collection('academic_quote_files').countDocuments({quoteId:guest}),...await counts()];
 const afterGuest=await guestCounts();assert.equal(afterGuest[0],1);
 await guestUpload('guest-eicar-test.txt',eicar,422);assert.deepEqual(await guestCounts(),afterGuest);
 console.log('PASS IPS_GENUINE_AV_GUEST_REFERENCE: verified private guest upload, exact authorized readback, unrelated account denied and EICAR blocked');
 const stopped=spawnSync('docker',['stop','--time','2','ips-academic-clamav-ci'],{encoding:'utf8'});
 assert.equal(stopped.status,0,'Failed to stop disposable scanner');
 await upload('outage-reference.txt',clean,503);
 await guestUpload('guest-outage-reference.txt',clean,503);
 assert.deepEqual(await guestCounts(),afterGuest,'Scanner outage must fail closed for Student and guest without persisting any bytes');
 console.log('IPS_GENUINE_CLAMAV_CI_GREEN: real engine, clean readback, EICAR rejection, scanner outage; fictional database only, not production scanner admission');
}finally{
 try{await conn?.close()}catch{}
 if(server){server.kill('SIGTERM');await sleep(200)}
}
