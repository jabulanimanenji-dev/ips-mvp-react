// Restricted Specialist application access is not a Specialist work session.
import crypto from 'node:crypto';
import {email,validEmail,checkPassword,normalizeFilename} from './security.mjs';
import {exactField} from './case-lifecycle.mjs';
import {SERVICE_MAP,normalizeTools} from './catalogue.mjs';
import {expertiseProposalView} from './routes-expertise-review.mjs';
export const applicationVersion=a=>Number.isSafeInteger(a?.applicationVersion)&&a.applicationVersion>0?a.applicationVersion:1;
export const applicationReviewer=a=>a?.role==='root'||a?.role==='manager'&&a.department==='specialist_network';
export function pendingApplicationFilter(id,version){
 return {id,role:'specialist',status:'pending_review',verified:true,approved:false,applicationVersion:version};
}
export function applicationView(a){
 return {id:a.id,name:a.name,qualification:a.qualification||'',experience:a.experience||'',
  disciplines:a.disciplines||'',languages:a.languages||'',expertise:a.expertise||[],
  declaredTools:a.declaredTools||[],approvedTools:a.approvedTools||[],
  status:a.status,version:applicationVersion(a),agreementVersion:a.specialistAgreementVersion||'',
  expertiseProposal:expertiseProposalView(a.expertiseProposal),
  requests:(a.credentialRequests||[]).map(r=>({message:r.message,at:r.at,version:r.version})),
  files:(a.credentialFiles||[]).map(f=>({id:f.id,filename:f.filename,mime:f.mime,
   byteLength:f.byteLength,sha256:f.sha256,scanStatus:f.scanStatus,createdAt:f.createdAt}))};
}
export function registerSpecialistApplicationRoutes(ctx){
 const {app,db,security,throttle,authorize,wrap,now,uid,documentBucket,inspectAcademicUpload,audit,notify,rootEmail,config}=ctx;
 const deny=res=>res.status(403).json({error:'This confidential Specialist application is outside your authority.'});
 const own=async req=>{
  const token=security.read(req);
  if(token?.role!=='specialist_application')return null;
  return db.accounts.findOne({id:token.id,role:'specialist',verified:true,
   status:'pending_review',approved:false,sessionVersion:token.version});
 };
 const reviewer=(req,res)=>{
  if(!authorize(req,res,['root','manager']))return false;
  if(!applicationReviewer(req.actor)){deny(res);return false}
  return true;
 };
 app.post('/api/specialist/application/access',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-applicant-access',8))return res.status(429).json({error:'Please retry application access later.'});
  const mail=email(req.body?.email),password=String(req.body?.password||'');
  if(!validEmail(mail)||password.length>128)return res.status(400).json({error:'Enter your registered email and password.'});
  const a=await db.accounts.findOne({email:mail,role:'specialist',verified:true,status:'pending_review',approved:false});
  if(!a||!checkPassword(password,a.passwordHash))return res.status(403).json({error:'Verified pending Specialist application access is unavailable.'});
  security.set(res,{id:a.id,role:'specialist_application',version:a.sessionVersion});
  await audit({id:a.id,role:'specialist'},'academic_specialist_application_accessed',a.id);
  res.json({application:applicationView(a),workAccess:false});
 }));
 app.get('/api/specialist/application',wrap(async(req,res)=>{
  const a=await own(req);if(!a)return deny(res);
  res.json({application:applicationView(a),workAccess:false});
 }));
 app.patch('/api/specialist/application',wrap(async(req,res)=>{
  const a=await own(req);if(!a)return deny(res);
  const qualification=String(req.body?.qualification||'').trim(),experience=String(req.body?.experience||'').trim(),
   disciplines=String(req.body?.disciplines||'').trim(),languages=String(req.body?.languages||'').trim();
  const version=req.body?.version,expertise=Array.isArray(req.body?.expertise)?[...new Set(req.body.expertise)]:[];
  if(!Number.isSafeInteger(version)||version!==applicationVersion(a))return res.status(409).json({error:'Reload the current application before updating it.'});
  const declaredTools=normalizeTools(req.body?.declaredTools===undefined?a.declaredTools:req.body.declaredTools);
  if(!declaredTools)return res.status(400).json({error:'Enter up to 16 named professional tools, separated by commas.'});
  if(qualification.length<3||qualification.length>300||experience.length>1200||disciplines.length>300||
   languages.length>200||!expertise.length||expertise.length>12||expertise.some(x=>!SERVICE_MAP.has(x)))
   return res.status(400).json({error:'Provide relevant professional qualifications and at least one valid area of expertise.'});
  const at=now(),u=await db.accounts.findOneAndUpdate({...pendingApplicationFilter(a.id,exactField(a,'applicationVersion')),
   sessionVersion:a.sessionVersion},{$set:{qualification,experience,disciplines,languages,expertise,declaredTools,
    applicationVersion:version+1,updatedAt:at},$push:{applicationHistory:{action:'applicant_update',version,at}}},
   {returnDocument:'after'});
  if(!u)return res.status(409).json({error:'Application state changed. Reload before continuing.'});
  await audit({id:a.id,role:'specialist'},'academic_specialist_application_updated',a.id,{version:version+1});
  await notify(rootEmail,'Verified Specialist application '+a.id+' has new credential information.','recruitment');
  res.json({application:applicationView(u),workAccess:false});
 }));
 app.post('/api/specialist/application/evidence',wrap(async(req,res)=>{
  const a=await own(req);if(!a)return deny(res);
  if(await throttle.limited(req,'academic-applicant-evidence',12))return res.status(429).json({error:'Please retry document submission later.'});
  const version=req.body?.version,filename=normalizeFilename(req.body?.filename),mime=String(req.body?.mime||''),data=String(req.body?.data||'');
  const formats={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain'};
  if(version!==applicationVersion(a))return res.status(409).json({error:'Reload the current application before attaching evidence.'});
  if((a.credentialFiles||[]).length>=12)return res.status(409).json({error:'The application already has twelve documents. Ask IPS to review the existing evidence.'});
  if(!/^[A-Za-z0-9_.-]{1,100}$/.test(filename)||formats[filename.toLowerCase().split('.').pop()]!==mime||
   data.length>7100000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))
   return res.status(400).json({error:'Choose a PDF, DOCX or TXT credential document under 5 MB.'});
  const buffer=Buffer.from(data,'base64');
  if(buffer.length<12||buffer.length>5*1024*1024||
   mime==='application/pdf'&&buffer.subarray(0,5).toString()!=='%PDF-'||
   mime.includes('wordprocessingml')&&buffer.subarray(0,2).toString()!=='PK')
   return res.status(400).json({error:'Credential document does not match the permitted format and size.'});
  const scanned=await inspectAcademicUpload(buffer);
  if(!scanned.allowed)return res.status(scanned.http).json({error:scanned.error});
  const id=uid('CRED'),sha256=crypto.createHash('sha256').update(buffer).digest('hex'),at=now();
  const blobId=await new Promise((resolve,reject)=>{
   const w=documentBucket.openUploadStream(filename,{metadata:{credentialFileId:id,applicantId:a.id,kind:'specialist_credential',sha256,mime}});
   w.once('error',reject);w.once('finish',()=>resolve(w.id));w.end(buffer);
  });
  const file={id,blobId,filename,mime,sha256,byteLength:buffer.length,scanStatus:scanned.status,createdAt:at};
  // On an ambiguous storage error preserve the blob; never delete an attachment
  // whose account reference might already have been committed.
  const changed=await db.accounts.findOneAndUpdate({...pendingApplicationFilter(a.id,exactField(a,'applicationVersion')),
   sessionVersion:a.sessionVersion},{$set:{applicationVersion:version+1,updatedAt:at},
   $push:{credentialFiles:file,applicationHistory:{action:'credential_uploaded',fileId:id,version,at}}},
   {returnDocument:'after'});
  if(!changed){
   await documentBucket.delete(blobId).catch(()=>{});
   return res.status(409).json({error:'Application changed while uploading. Reload before retrying.'});
  }
  await audit({id:a.id,role:'specialist'},'academic_specialist_credential_uploaded',a.id,{fileId:id,sha256,byteLength:buffer.length});
  await notify(rootEmail,'Verified Specialist application '+a.id+' has a new screened credential document.','recruitment');
  res.status(201).json({application:applicationView(changed),workAccess:false});
 }));
 app.get('/api/administration/people/:id/application',wrap(async(req,res)=>{
  if(!reviewer(req,res))return;
  const a=await db.accounts.findOne({id:req.params.id,role:'specialist',verified:true});
  if(!a)return res.status(404).json({error:'Verified Specialist application not found.'});
  res.json({application:{...applicationView(a),credentialConcern:a.credentialConcern||null}});
 }));
 // A named private document remains attached to the existing applicant. A
 // concern is not a finding, and an applicant can still supply clarification.
 app.post('/api/administration/people/:id/credential-concern',wrap(async(req,res)=>{
  if(!reviewer(req,res))return;
  if(req.actor.role!=='manager')return res.status(403).json({error:'Specialist Network must independently raise this concern for Root review.'});
  const a=await db.accounts.findOne({id:req.params.id,role:'specialist',status:'pending_review',verified:true,approved:false});
  const b=req.body||{},reason=typeof b.reason==='string'?b.reason.trim():'';
  const file=a?.credentialFiles?.find(f=>f.id===b.fileId);
  if(!a||b.applicationVersion!==applicationVersion(a)||a.credentialConcern?.status==='pending')
   return res.status(409).json({error:'Review the current application and any open credential concern.'});
  if(!file||reason.length<25||reason.length>1200)
   return res.status(400).json({error:'Select an exact credential document and explain what could not be independently verified.'});
  const at=now(),entry={id:uid('CVERIFY'),status:'pending',fileId:file.id,sha256:file.sha256,
   raisedBy:req.actor.id,raisedAt:at,raisedApplicationVersion:applicationVersion(a),reason};
  const u=await db.accounts.findOneAndUpdate({...pendingApplicationFilter(a.id,exactField(a,'applicationVersion')),
   credentialConcern:exactField(a,'credentialConcern')},{$set:{credentialConcern:entry,updatedAt:at},
    $push:{credentialConcernHistory:entry}},{returnDocument:'after'});
  if(!u)return res.status(409).json({error:'Application or credential concern changed while recording the hold.'});
  await audit(req.actor,'academic_specialist_credential_concern_raised',a.id,{id:entry.id,fileId:file.id,sha256:file.sha256});
  await notify(rootEmail,'A Specialist credential concern awaits independent Root review: '+a.id,'recruitment',{workspaceOnly:true});
  res.json({credentialConcern:entry});
 }));
 app.post('/api/administration/people/:id/credential-concern-review',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const a=await db.accounts.findOne({id:req.params.id,role:'specialist',status:'pending_review',verified:true,approved:false});
  const b=req.body||{},c=a?.credentialConcern,note=typeof b.note==='string'?b.note.trim():'';
  if(!c||c.status!=='pending'||c.id!==b.concernId||b.applicationVersion!==applicationVersion(a))
   return res.status(409).json({error:'Review the current application and exact open concern.'});
  if(c.raisedBy===req.actor.id)return res.status(403).json({error:'The original reporter may not decide the review.'});
  if(!['not_substantiated','unable_to_verify'].includes(b.finding)||b.checked!==true||note.length<25||note.length>1200)
   return res.status(400).json({error:'Record an evidence-based finding and confirm your inspection of the original document.'});
  const f=a.credentialFiles?.find(x=>x.id===c.fileId&&x.sha256===c.sha256);
  if(!f||!await db.audit.findOne({actorId:req.actor.id,action:'academic_specialist_credential_download_requested',
   ref:a.id,'details.fileId':c.fileId,'details.sha256':c.sha256,at:{$gte:c.raisedAt}}))
   return res.status(409).json({error:'Retrieve the exact credential again from this application before deciding.'});
  try{
   const h=crypto.createHash('sha256');let n=0;
   for await(const chunk of documentBucket.openDownloadStream(f.blobId)){
    n+=chunk.length;if(n>f.byteLength||n>5*1024*1024)throw Error('Document size changed');
    h.update(chunk);
   }
   if(n!==f.byteLength||h.digest('hex')!==c.sha256)throw Error('Digest changed');
  }catch{return res.status(409).json({error:'Could not verify the exact preserved credential bytes. Keep the concern open for recovery.'})}
  const at=now(),entry={...c,status:'reviewed',finding:b.finding,note,reviewedBy:req.actor.id,reviewedAt:at,reviewedApplicationVersion:applicationVersion(a)};
  const u=await db.accounts.findOneAndUpdate({...pendingApplicationFilter(a.id,exactField(a,'applicationVersion')),
   credentialConcern:exactField(a,'credentialConcern')},{$set:{credentialConcern:entry,updatedAt:at},
    $push:{credentialConcernHistory:entry}},{returnDocument:'after'});
  if(!u)return res.status(409).json({error:'Application or credential concern changed while deciding the review.'});
  await audit(req.actor,'academic_specialist_credential_concern_reviewed',a.id,{id:c.id,fileId:c.fileId,sha256:c.sha256,finding:b.finding});
  res.json({credentialConcern:entry,approved:false});
 }));
 app.post('/api/administration/people/:id/request-credentials',wrap(async(req,res)=>{
  if(!reviewer(req,res))return;
  const a=await db.accounts.findOne({id:req.params.id,role:'specialist',status:'pending_review',verified:true,approved:false});
  const message=String(req.body?.message||'').trim(),version=req.body?.version;
  if(!a||version!==applicationVersion(a))return res.status(409).json({error:'The current application version is no longer available for review.'});
  if(message.length<15||message.length>1500)return res.status(400).json({error:'Explain which professional evidence or clarification is needed.'});
  const at=now(),u=await db.accounts.findOneAndUpdate(pendingApplicationFilter(a.id,exactField(a,'applicationVersion')),
   {$set:{applicationVersion:version+1,updatedAt:at},$push:{credentialRequests:{message,at,version:version+1,by:req.actor.id}}},
   {returnDocument:'after'});
  if(!u)return res.status(409).json({error:'Another reviewer or applicant changed this record.'});
  // Store the detailed request only in the restricted application. Email is generic.
  await db.notificationDeliveries.insertOne({id:uid('OUT'),accountId:a.id,to:a.email,channel:'email',
   subject:'IPS Specialist Network — application update',
   text:'IPS needs additional professional information. Open the restricted Specialist application review at '+config.origin+
    ' using your verified email and password. Your academic work access remains unavailable until approval.',
   kind:'specialist_application_review',status:'pending',attempts:0,createdAt:at,nextAttemptAt:at});
  await audit(req.actor,'academic_specialist_credentials_requested',a.id,{version:version+1});
  res.json({application:applicationView(u)});
 }));
 app.get('/api/specialist/application/credentials/:id',wrap(async(req,res)=>{
  const a=await own(req);if(!a)return deny(res);
  return download(req,res,a);
 }));
 app.get('/api/administration/people/:id/application/credentials/:fileId',wrap(async(req,res)=>{
  if(!reviewer(req,res))return;
  const a=await db.accounts.findOne({id:req.params.id,role:'specialist',verified:true});
  if(!a)return deny(res);
  return download(req,res,a,req.params.fileId);
 }));
 async function download(req,res,a,id=req.params.id){
  const f=(a.credentialFiles||[]).find(x=>x.id===id);
  if(!f)return deny(res);
  if(f.scanStatus!=='clean'&&!(config.sandbox&&f.scanStatus==='synthetic_not_scanned'))return res.status(409).json({error:'Credential screening is not verified.'});
  await audit(req.actor||{id:a.id,role:'specialist'},'academic_specialist_credential_download_requested',a.id,{fileId:f.id,sha256:f.sha256});
  res.set('Content-Type',f.mime).set('Content-Disposition','attachment; filename="'+f.filename+'"')
   .set('Cache-Control','private,no-store').set('X-Content-Type-Options','nosniff').set('X-Content-SHA256',f.sha256);
  const reader=documentBucket.openDownloadStream(f.blobId);
  reader.on('error',()=>{if(!res.headersSent)res.status(503).json({error:'Private credential document unavailable.'});else res.destroy()});
  reader.pipe(res);
 }
}
