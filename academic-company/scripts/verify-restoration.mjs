// Independent disaster recovery proof: restored academic MongoDB on port 27018,
// signed-in academic roles and exact private academic file checksum.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import mongoose from 'mongoose';
import {setTimeout as sleep} from 'node:timers/promises';
const base='http://127.0.0.1:18124';
const uri='mongodb://127.0.0.1:27018/ips_academic_sandbox';
const env={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 MONGODB_URI:uri,PORT:'18124',PUBLIC_APP_URL:base,
 ROOT_EMAIL:'nyoro.ips-academic-test@example.org',ROOT_PASSWORD:'AcademicRootTest2026!',
 SESSION_SECRET:'isolated-academic-independent-restore-2026-strong-signature-secret-abcdef',
 RESEND_API_KEY:'',FROM_EMAIL:'',IPS_ACADEMIC_TEST_SETTLEMENT:'false'};
const api=spawn(process.execPath,['src/app.mjs'],{env,stdio:['ignore','pipe','pipe']});let logs='',conn;
for(const stream of [api.stdout,api.stderr])stream.on('data',d=>logs=(logs+String(d)).slice(-1600));
async function request(path,{method='GET',body,cookie}={}){
 const r=await fetch(base+'/api'+path,{method,headers:{...(body?{'Origin':base,'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(13000)});
 const text=await r.text();let json;try{json=JSON.parse(text)}catch{json={raw:text}};
 return {status:r.status,json,cookie:(r.headers.get('set-cookie')||'').split(';')[0]};
}
try{
 for(let i=0;i<70;i++){try{const r=await request('/health');if(r.status===200&&r.json.ready)break}catch{}if(i===69)throw Error('Restored academic app cannot boot: '+logs);await sleep(250)}
 conn=await mongoose.createConnection(uri).asPromise();const db=conn.db;
 const [student,specialist]=await Promise.all([
  db.collection('academic_accounts').findOne({role:'student',username:{$regex:'^PrivateScholar'}}),
  db.collection('academic_accounts').findOne({role:'specialist',name:'Evaluation Academic Nursing Editor'})
 ]);
 assert.ok(student&&specialist,'Restored lifecycle identities missing');
 // A restored collection can choose a different natural/index order. Bind to
 // the lifecycle commission whose actual final nursing feedback was submitted
 // by these exact actors, never an arbitrary completed commission.
 const finalFiles=await db.collection('academic_private_files').find({
  specialistId:specialist.id,filename:'nursing-editing-feedback.txt'
 },{projection:{id:1}}).toArray();
 const matching=await db.collection('academic_commissions').find({
  status:'completed',studentId:student.id,specialistId:specialist.id,
  serviceId:'academic-editing',subject:'Pediatric Nursing Research',
  releasedFileId:{$in:finalFiles.map(f=>f.id)}
 }).toArray();
 assert.equal(matching.length,1,'Exactly one restored completed nursing lifecycle commission with its actual specialist release is required');
 const project=matching[0];
 const login=async(mail,pwd)=>{
  const r=await request('/auth/login',{method:'POST',body:{email:mail,password:pwd}});
  assert.equal(r.status,200,'Restored account cannot sign in: '+JSON.stringify(r.json));return r.cookie;
 };
 const studentCookie=await login(student.email,'RecoveredAcademic2027!');
 const specialistCookie=await login(specialist.email,'SpecialistAcademic2026!');
 const rootCookie=await login(env.ROOT_EMAIL,env.ROOT_PASSWORD);
 const p=await request('/academic/commissions/'+project.id,{cookie:studentCookie});
 assert.equal(p.status,200,'Restored owner cannot open the exact lifecycle commission');assert.equal(p.json.commission.serviceId,'academic-editing');
 const list=await request('/academic/commissions/'+project.id+'/files',{cookie:studentCookie});
 assert.equal(list.status,200,'Restored owner cannot list the exact lifecycle commission files');
 assert.ok(list.json.files.length>=1,'Student needs at least one QA-approved release after restoration');
 assert.ok(list.json.files.some(f=>f.id===project.releasedFileId),'Final QA-approved file is unavailable after restore');
 const referenceIds=(await db.collection('academic_private_files').find({commissionId:project.id,$or:[{purpose:'reference'},{kind:'client_reference'}]},{projection:{id:1}}).toArray()).map(f=>f.id);
 const authorizedIds=new Set([project.releasedFileId,...(project.releasedFileHistory||[]),...referenceIds]);
 assert.ok(list.json.files.every(f=>authorizedIds.has(f.id)),
  'QA-rejected drafts must not be readable after independent restoration');
 assert.ok(await db.collection('academic_private_files').countDocuments({commissionId:project.id})>=2,
  'Restored history of earlier academic draft versions is missing');
 const chosen=list.json.files.find(f=>f.id===project.releasedFileId);
 const downloaded=await fetch(base+'/api/academic/files/'+chosen.id,{headers:{Cookie:studentCookie}});
 assert.equal(downloaded.status,200);const bytes=Buffer.from(await downloaded.arrayBuffer());
 const digest=crypto.createHash('sha256').update(bytes).digest('hex');
 assert.equal(digest,chosen.sha256);
 assert.equal(downloaded.headers.get('x-content-sha256'),digest);
 const specialistView=await request('/academic/commissions',{cookie:specialistCookie});
 assert.ok(specialistView.json.commissions.some(x=>x.id===project.id));
 const privateVendor=await db.collection('academic_root_operations').findOne({mode:'private_external'});
 assert.ok(privateVendor?.providerReference,'Root-only sourcing record absent from independent restore');
 const rootVendor=await request('/operations/'+privateVendor.commissionId+'/outsourcing',{cookie:rootCookie});
 assert.equal(rootVendor.status,200);assert.equal(rootVendor.json.privateFulfilment.providerReference,privateVendor.providerReference);
 const unauthorized=await request('/operations/'+privateVendor.commissionId+'/outsourcing',{cookie:studentCookie});
 assert.equal(unauthorized.status,403,'Private external provider must not be exposed after restoration');
 const vendorReturn=await db.collection('academic_root_external_files').findOne({kind:'supplier_return'});
 assert.ok(vendorReturn?.sha256,'Root-only supplier returns absent from independent database restore');
 const vault=await request('/operations/'+vendorReturn.commissionId+'/external-files',{cookie:rootCookie});
 assert.equal(vault.status,200);
 assert.ok(vault.json.files.some(x=>x.id===vendorReturn.id));
 const vaultDenied=await request('/operations/'+vendorReturn.commissionId+'/external-files',{cookie:studentCookie});
 assert.equal(vaultDenied.status,403,'No Student may list supplier file metadata after restore');
 const rawSupplier=await fetch(base+'/api/operations/external-files/'+vendorReturn.id,
  {headers:{Cookie:rootCookie}});
 assert.equal(rawSupplier.status,200);
 const restoredSupplierDigest=crypto.createHash('sha256')
  .update(Buffer.from(await rawSupplier.arrayBuffer())).digest('hex');
 assert.equal(restoredSupplierDigest,vendorReturn.sha256);
 const supplierDenied=await request('/operations/external-files/'+vendorReturn.id,{cookie:studentCookie});
 assert.equal(supplierDenied.status,403,'Private supplier document bytes must remain inaccessible');
 const qaCopy=await db.collection('academic_private_files').findOne({
  privateExternalSourceId:vendorReturn.id});
 assert.ok(qaCopy?.sha256);
 assert.equal(qaCopy.sha256,vendorReturn.sha256,
  'Approved academic delivery must preserve original Root supplier file checksum');
 const directRecord=await db.collection('academic_direct_files').findOne({toId:student.id});
 assert.ok(directRecord?.sha256,'Root-shared private academic file missing after restoration');
 const directRes=await fetch(base+'/api/operations/direct-file/'+directRecord.id,{headers:{Cookie:studentCookie}});
 assert.equal(directRes.status,200);
 assert.equal(crypto.createHash('sha256').update(Buffer.from(await directRes.arrayBuffer())).digest('hex'),directRecord.sha256);
 const largeFile=await db.collection('academic_private_files').findOne({
  blobId:{$exists:true},specialistId:specialist.id,
  byteLength:{$gt:5*1024*1024}});
 assert.ok(largeFile?.blobId,
  'Specialist-owned large private GridFS document was not included in independent MongoDB archive');
 assert.ok(await db.collection('academic_document_blobs.files').findOne({_id:largeFile.blobId}),
  'Restored GridFS manifest missing');
 assert.ok((await db.collection('academic_document_blobs.chunks').countDocuments({
  files_id:largeFile.blobId}))>2,'Restored private document chunks missing');
 const largeAuthorized=await fetch(base+'/api/academic/files/'+largeFile.id,{headers:{Cookie:rootCookie}});
 assert.equal(largeAuthorized.status,200);
 const restoredBytes=Buffer.from(await largeAuthorized.arrayBuffer());
 assert.equal(restoredBytes.length,largeFile.byteLength);
 assert.equal(crypto.createHash('sha256').update(restoredBytes).digest('hex'),largeFile.sha256,
  'Restored 7 MB academic document checksum mismatch');
 const largeDenied=await request('/academic/files/'+largeFile.id,{cookie:specialistCookie});
 assert.equal(largeDenied.status,200,'Assigned Specialist must retain access to their own stored document');
 const rootLarge=await db.collection('academic_private_files').findOne({
  blobId:{$exists:true},rootSubmission:true,byteLength:{$gt:5*1024*1024}});
 assert.ok(rootLarge?.blobId,
  'Root-controlled large deliverable is missing from the independently restored archive');
 const rootCopy=await fetch(base+'/api/academic/files/'+rootLarge.id,
  {headers:{Cookie:rootCookie}});
 assert.equal(rootCopy.status,200);
 assert.equal(crypto.createHash('sha256')
  .update(Buffer.from(await rootCopy.arrayBuffer())).digest('hex'),rootLarge.sha256);
 const rootPrivateDenied=await request('/academic/files/'+rootLarge.id,
  {cookie:specialistCookie});
 assert.equal(rootPrivateDenied.status,403,
  'Specialist must not read Root-controlled deliverables for unrelated commissions');
 const rootProject=await db.collection('academic_commissions')
  .findOne({id:rootLarge.commissionId});
 assert.equal(rootProject.qaMode,'root_supervised_exception');
 assert.ok([rootProject.releasedFileId,...(rootProject.releasedFileHistory||[])]
  .includes(rootLarge.id),'Restored Root file must have a verified release history');
 const studentRootCopy=await fetch(base+'/api/academic/files/'+rootLarge.id,
  {headers:{Cookie:studentCookie}});
 assert.equal(studentRootCopy.status,200);
 assert.equal(crypto.createHash('sha256')
  .update(Buffer.from(await studentRootCopy.arrayBuffer())).digest('hex'),rootLarge.sha256);
 const outsiderLarge=await request('/academic/files/'+largeFile.id);
 assert.equal(outsiderLarge.status,403,'An anonymous user must never download a restored academic file');
 const clientEnquiryBlob=await db.collection('academic_quote_files').findOne({
  blobId:{$exists:true},byteLength:{$gt:5*1024*1024}});
 assert.ok(clientEnquiryBlob?.blobId);
 const enquiryCopy=await fetch(base+'/api/academic/quote-files/'+clientEnquiryBlob.id,{
  headers:{Cookie:studentCookie}});
 assert.equal(enquiryCopy.status,200);
 assert.equal(crypto.createHash('sha256')
  .update(Buffer.from(await enquiryCopy.arrayBuffer())).digest('hex'),clientEnquiryBlob.sha256);
 const caseReference=await db.collection('academic_private_files').findOne({
  blobId:{$exists:true},purpose:'reference',byteLength:{$gt:5*1024*1024}});
 assert.ok(caseReference?.blobId);
 const caseCopy=await fetch(base+'/api/academic/files/'+caseReference.id,{
  headers:{Cookie:studentCookie}});
 assert.equal(caseCopy.status,200);
 assert.equal(crypto.createHash('sha256')
  .update(Buffer.from(await caseCopy.arrayBuffer())).digest('hex'),caseReference.sha256);
 const credential=specialist.credentialFiles?.[0];
 assert.ok(credential?.blobId&&credential.sha256,'Restored credential evidence missing');
 const credentialRoute='/api/administration/people/'+specialist.id+'/application/credentials/'+credential.id;
 const restoredCredential=await fetch(base+credentialRoute,{headers:{Cookie:rootCookie}});
 assert.equal(restoredCredential.status,200);
 const credentialBytes=Buffer.from(await restoredCredential.arrayBuffer());
 assert.equal(credentialBytes.length,credential.byteLength);
 assert.equal(crypto.createHash('sha256').update(credentialBytes).digest('hex'),credential.sha256);
 assert.equal((await fetch(base+credentialRoute,{headers:{Cookie:studentCookie}})).status,403);
 assert.ok(await db.collection('academic_audit_events').findOne({action:'academic_private_document_download_authorized',ref:project.id}),'Authorized document access was not audited');
 const rootAudit=await request('/administration/audit',{cookie:rootCookie});
 assert.equal(rootAudit.status,200);assert.ok(rootAudit.json.events.length>10);
 // Verify the exact successful voluntary replacement journey, not a copied
 // compensation summary or a fixture invented after the restore.
 const replacementCases=await db.collection('academic_commissions').find({
  subject:'Fictional replacement recovery witness',status:'completed',studentId:student.id,
  'assignmentReplacementHistory.0.fromSpecialistId':specialist.id
 }).toArray();
 assert.equal(replacementCases.length,1,'Exact completed replacement recovery witness is required');
 const replacement=replacementCases[0],history=replacement.assignmentReplacementHistory;
 assert.equal(history.length,1);assert.equal(history[0].feeAgreement.specialistId,specialist.id);
 assert.equal(history[0].feeAgreement.version,1);assert.equal(history[0].feeAgreement.feeMinor,12000);
 assert.equal(replacement.acceptedAssignment.version,2);assert.equal(replacement.acceptedAssignment.feeMinor,14000);
 assert.equal(replacement.acceptedAssignment.specialistId,replacement.specialistId);
 assert.equal(replacement.paymentStatus,'synthetic_test_only');
 const successor=await db.collection('academic_accounts').findOne({id:replacement.specialistId});
 assert.ok(successor&&successor.id!==specialist.id&&successor.role==='specialist');
 const successorCookie=await login(successor.email,'ReplacementRestoreTest2027!');
 const originalFee=await db.collection('academic_specialist_compensation').findOne({commissionId:replacement.id});
 const newFee=await db.collection('academic_specialist_replacement_compensation').findOne({commissionId:replacement.id,assignmentVersion:2});
 assert.equal(originalFee.id,history[0].compensationRecordId);
 assert.equal(originalFee.specialistId,specialist.id);assert.equal(originalFee.proposedFeeMinor,12000);
 assert.equal(newFee.specialistId,successor.id);assert.equal(newFee.proposedFeeMinor,14000);
 assert.equal(originalFee.status,'accepted');assert.equal(newFee.status,'accepted');
 const feePath='/finance/compensation/'+replacement.id;
 const first=(await request(feePath,{cookie:specialistCookie}));
 const second=(await request(feePath,{cookie:successorCookie}));
 const both=(await request(feePath,{cookie:rootCookie}));
 assert.equal(first.status,200);assert.equal(second.status,200);assert.equal(both.status,200);
 assert.deepEqual(first.json.agreements.map(a=>a.recordId),[originalFee.id]);
 assert.deepEqual(second.json.agreements.map(a=>a.recordId),[newFee.id]);
 assert.deepEqual(both.json.agreements.map(a=>a.recordId).sort(),[originalFee.id,newFee.id].sort());
 assert.equal((await request(feePath,{cookie:studentCookie})).status,403);
 assert.ok((await db.collection('academic_specialist_replacement_compensation').indexes()).some(i=>
  i.unique&&i.key.commissionId===1&&i.key.assignmentVersion===1));
 const rp='/academic/commissions/'+replacement.id;
 assert.equal((await request(rp,{cookie:specialistCookie})).status,403);
 assert.equal((await request(rp,{cookie:successorCookie})).status,200);
 const clientReplacement=await request(rp,{cookie:studentCookie});
 assert.equal(clientReplacement.status,200);
 assert.ok(!('assignmentReplacementHistory' in clientReplacement.json.commission));
 assert.ok(!('acceptedAssignment' in clientReplacement.json.commission));
 const oldDraft=await db.collection('academic_private_files').findOne({commissionId:replacement.id,filename:'former-private-draft.txt'});
 const reference=await db.collection('academic_private_files').findOne({commissionId:replacement.id,filename:'replacement-reference.txt'});
 const final=await db.collection('academic_private_files').findOne({commissionId:replacement.id,id:replacement.releasedFileId});
 assert.ok(oldDraft&&reference&&final);
 assert.equal(final.filename,'replacement-approved-feedback.txt');
 assert.equal(final.assignmentVersion,2);
 for(const actorCookie of [specialistCookie,successorCookie,studentCookie])
  assert.equal((await request('/academic/files/'+oldDraft.id,{cookie:actorCookie})).status,403);
 for(const [file,actorCookie] of [[oldDraft,rootCookie],[reference,successorCookie],[final,studentCookie]]){
  const res=await fetch(base+'/api/academic/files/'+file.id,{headers:{Cookie:actorCookie}});
  assert.equal(res.status,200);
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex'),file.sha256);
 }
 const privateMessages=await db.collection('academic_case_messages').find({commissionId:replacement.id,
  specialistRecipientId:specialist.id,audience:'specialist'}).toArray();
 assert.ok(privateMessages.length>0);
 const successorMessages=await request(rp+'/messages',{cookie:successorCookie});
 assert.equal(successorMessages.status,200);
 assert.ok(!successorMessages.json.messages.some(m=>privateMessages.some(old=>old.id===m.id)));
 console.log('IPS_REPLACEMENT_RECOVERY_GREEN two independent signed-in Specialists, original and replacement fee records, exact approved delivery and private draft/reference SHA256, preserved confidentiality and payment boundary');
 const index=await db.collection('academic_accounts').indexes();assert.ok(index.some(i=>i.name==='email_1'));
 const outsider=await request('/academic/commissions/'+project.id);
 assert.equal(outsider.status,403);
 console.log('IPS_ACADEMIC_INDEPENDENT_RESTORE_GREEN restored roles, academic deliverable and Root-only supplier file SHA-256, indices, audit and privacy boundaries');
}catch(err){console.error('IPS_ACADEMIC_RESTORE_FAIL',err?.stack||String(err),logs);process.exitCode=1}
finally{try{await conn?.close()}catch{}api.kill('SIGTERM')}
