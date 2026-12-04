// IPS Academic Services company operations v2.
// One case, one visible conversation and document tray; Root can intervene without
// copying an account's password, signing as a client or exposing private vendor details.
import crypto from 'node:crypto';
import express from 'express';
import {publicDocument,normalizeFilename,validEmail,email} from './security.mjs';
import {SPECIALIST_AGREEMENT_VERSION} from './specialist-agreement.mjs';
import {SERVICE_MAP,requiredServiceIds,requiredToolIds} from './catalogue.mjs';
import {availableSpecialists,scopeFeasibility,ensureCoverageNotice,coverageStages,coverageResolution} from './specialist-continuity.mjs';
import {caseStaffScope,caseFilter} from './case-access.mjs';
import {studentDocumentVisible,specialistDocumentVisible,exactField,updatedMilestones,assignmentWorkFence,documentAssignment} from './case-lifecycle.mjs';
import {syncSpecialistCapacity,acceptedAgreement,ensureAcceptedFee} from './assignment-recovery.mjs';
import {departments,caseCoveragePolicy,managerMayTransfer,replacementFilter,caseTransferPlan} from './department-handoff.mjs';
import {deliveryRetryFilter,mayRetryDelivery,deliveryExceptionStates} from './communication-identity.mjs';
import {canInspectDelivery,canRetryDelivery,currentDeliveryAuthority} from './communication-consent.mjs';
import {holdAuthority,holdTransition} from './commission-hold.mjs';
import {supportFilter as privateSupportFilter} from './support-review.mjs';
import {persistNewDocument,uncertainDocumentIncident} from './document-persistence.mjs';
import {ensureDeliveryProjection,escalationJob} from './communication-recovery.mjs';
import {GUEST_REFERENCE_MAX,guestReferenceAccess,guestReferenceHistory,guestReferenceIds,guestReferenceVisible,guestReferenceReceipt} from './guest-reference.mjs';

export function registerOperationsRoutes(ctx){
 const {app,db,documentBucket,inspectAcademicUpload,config,rootEmail,notify,notifyQuotation,audit,authorize,throttle,wrap,now,uid}=ctx;
 const deny=res=>res.status(403).json({error:'You do not have access to this academic case.'});
 const staff=a=>a&&(['root','manager','staff'].includes(a.role));
 const intake=a=>a?.role==='root'||(staff(a)&&a.department==='client_relations');
 const delivery=a=>a?.role==='root'||(staff(a)&&['academic_delivery','quality_assurance'].includes(a.department));
 const caseAccess=(a,p)=>a&&(a.role==='root'||a.role==='student'&&p.studentId===a.id||
   a.role==='specialist'&&p.specialistId===a.id||
   staff(a)&&caseStaffScope(a,p));
 const quoteAccess=(a,q)=>!!a&&q.status!=='awaiting_contact_verification'&&(a.role==='root'||
  a.role==='student'&&q.studentId===a.id||
  a.role==='manager'&&a.department==='client_relations'||
  a.role==='staff'&&a.department==='client_relations'&&
   (!q.assignedTo||q.assignedTo===a.id));
 const quickFile=input=>{
  const filename=normalizeFilename(input?.filename),mime=String(input?.mime||''),
    data=String(input?.data||''),purpose=String(input?.purpose||'');
  const approved={'.pdf':'application/pdf','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.txt':'text/plain'};
  const ext=Object.keys(approved).find(x=>filename.toLowerCase().endsWith(x));
  if(!ext||approved[ext]!==mime||!['reference','deliverable'].includes(purpose)||
    !/^[a-zA-Z0-9_.-]{1,100}$/.test(filename)||data.length<16||data.length>7100000||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
   return {error:'Choose a valid PDF, DOCX or TXT file under 5 MB.'};
  const buffer=Buffer.from(data,'base64');
  if(buffer.length<12||buffer.length>5*1024*1024)return {error:'File exceeds the 5 MB per-document limit.'};
  if(mime==='application/pdf'&&buffer.subarray(0,5).toString()!=='%PDF-')return {error:'PDF contents are invalid.'};
  if(mime.includes('wordprocessingml')&&buffer.subarray(0,2).toString()!=='PK')return {error:'DOCX contents are invalid.'};
  return {filename,mime,purpose,buffer};
 };
 const binaryDocument=req=>{
  let rawName='';
  try{rawName=decodeURIComponent(String(req.get('X-IPS-File-Name')||''))}
  catch{return {error:'Academic document filename encoding is invalid.'}}
  const filename=normalizeFilename(rawName),mime=String(req.get('X-IPS-File-Type')||'');
  const format=filename.toLowerCase().split('.').pop();
  const supported={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain'};
  const buffer=req.body;
  if(!Buffer.isBuffer(buffer)||buffer.length<12||buffer.length>20*1024*1024||
   supported[format]!==mime||!/^[A-Za-z0-9_.-]{1,100}$/.test(filename))
   return {error:'Choose a genuine PDF, DOCX or TXT document not exceeding 20 MB.'};
  if(mime==='application/pdf'&&buffer.subarray(0,5).toString()!=='%PDF-'||
    mime.includes('wordprocessingml')&&buffer.subarray(0,2).toString()!=='PK')
   return {error:'The academic document contents do not match its file type.'};
  return {filename,mime,buffer};
 };
 const storePrivateBlob=async({id,filename,mime,buffer,context})=>{
  const sha256=crypto.createHash('sha256').update(buffer).digest('hex');
  const blobId=await new Promise((resolve,reject)=>{
   const writer=documentBucket.openUploadStream(filename,{metadata:{
    academicFileId:id,sha256,mime,...context}});
   writer.once('error',reject);
   writer.once('finish',()=>resolve(writer.id));
   writer.end(buffer);
  });
  return {blobId,byteLength:buffer.length,sha256};
 };
 const streamPrivateBlob=(res,file)=>{
  if(file.blobId){
   if(Number.isSafeInteger(file.byteLength))res.set('Content-Length',file.byteLength);
   const reader=documentBucket.openDownloadStream(file.blobId);
   reader.on('error',()=>{
    if(!res.headersSent)res.status(503).json({error:'Private academic document storage is unavailable.'});
    else res.destroy();
   });
   reader.pipe(res);
  }else res.send(Buffer.from(file.fileData?.buffer||file.fileData));
 };
 const verifyScan=async(res,buffer)=>{
  const result=await inspectAcademicUpload(buffer);
  if(!result.allowed){res.status(result.http).json({error:result.error});return null}
  return result.status;
 };
 const metadata=x=>({id:x.id,commissionId:x.commissionId,filename:x.filename,mime:x.mime,
  purpose:x.purpose||x.kind||'deliverable',sha256:x.sha256,scanStatus:x.scanStatus||'legacy_unverified',createdAt:x.createdAt,
  uploadedBy:x.uploadedBy||'',revision:x.revision??0,approved:!!x.approved});
 const visibleFile=(a,p,f)=>{
  if(a.role==='root'||staff(a)&&caseStaffScope(a,p))return true;
  if(a.role==='student'&&a.id===p.studentId)return studentDocumentVisible(p,f);
  if(a.role==='specialist'&&a.id===p.specialistId)return specialistDocumentVisible(p,f,a.id);
  return false;
 };
 const quoteMessageFilter=(a,q)=>a.role==='student'?{audience:{$in:['student','shared']}}:{};
 app.get('/api/operations/delivery-status',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  if(!canInspectDelivery(req.actor))return deny(res);
  const statuses=['pending','sending','provider_accepted','synthetic_dispatched','delayed','delivered','bounced','complained','suppressed','failed','cancelled','delivery_uncertain'];
  const [counts,exceptions]=await Promise.all([
   Promise.all(statuses.map(async status=>[status,
    await db.notificationDeliveries.countDocuments({status})])),
   db.notificationDeliveries.find({status:{$in:deliveryExceptionStates}},
    {projection:{_id:0,id:1,kind:1,status:1,attempts:1,createdAt:1,lastError:1,
     retryProhibited:1,channel:1,providerAttemptStartedAt:1,providerMessageId:1,
     accountId:1,to:1,quoteId:1,publicContactId:1,publicReplyId:1,chatId:1,
     telegramGeneration:1,telegramMessageId:1,guestNoticeType:1,guestOfferVersion:1,
     guestOfferGeneration:1}})
    .sort({createdAt:-1}).limit(40).toArray()
  ]);
  // Retry eligibility is a snapshot of both operational state and current authority.
  // Never send the destination, consent identifiers or private message to the UI.
  const at=now();
  const views=await Promise.all(exceptions.map(async x=>({id:x.id,kind:x.kind,
   status:x.status,attempts:x.attempts,createdAt:x.createdAt,lastError:x.lastError,
   retryAllowed:canRetryDelivery(req.actor)&&mayRetryDelivery(x,at,config.sandbox)&&
    await currentDeliveryAuthority(ctx,x)})));
  res.json({counts:Object.fromEntries(counts),exceptions:views});
 }));
 app.post('/api/operations/delivery/:id/retry',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(!canRetryDelivery(req.actor))return deny(res);
  const filter=deliveryRetryFilter(req.params.id,now(),config.sandbox);
  const current=await db.notificationDeliveries.findOne(filter);
  if(!current||!await currentDeliveryAuthority(ctx,current))return res.status(409).json({error:'Delivery is not eligible for retry under current consent or destination authority.'});
  const job=await db.notificationDeliveries.findOneAndUpdate(filter,{
    $set:{status:'pending',attempts:0,nextAttemptAt:now()},
    $unset:{lockedAt:'',lastError:''}
   },{returnDocument:'after'});
  if(!job)return res.status(409).json({error:'This delivery is not eligible for a safe retry. Preserve its provider outcome for review.'});
  await audit(req.actor,'academic_notification_retry_requested',job.id,{kind:job.kind});
  res.json({success:true,status:'pending'});
 }));
 app.get('/api/operations/available-specialists',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  if(req.actor.role!=='root'&&req.actor.department!=='academic_delivery')
   return res.status(403).json({error:'Academic Delivery authority is required.'});
  const service=String(req.query.service||'');
  let services=service?[service]:[],tools=[],job=null;
  if(req.query.commissionId){
   job=await db.projects.findOne({id:String(req.query.commissionId)});
   if(!job||!caseAccess(req.actor,job))return deny(res);
   services=requiredServiceIds(job);tools=requiredToolIds(job);
   if(!services||!tools)return res.status(409).json({error:'The commission service scope requires review.'});
  }else if(service&&!SERVICE_MAP.has(service))return res.status(400).json({error:'Unknown academic service.'});
  // Filter occupied capacity before the bounded result. A directory of
  // already-full Specialists must not conceal later eligible candidates.
  // The actual active-case count and the reservation-aware account counter
  // are both respected; the atomic offer acceptance remains authoritative.
  const specialists=await availableSpecialists(db,services,tools);
  const feasibility=job?await scopeFeasibility(ctx,job,job.deadline||''):null;
  res.json({specialists,...(job?{feasibility}:{})});
 }));
 // A deliberate allocation exception is a durable Root responsibility,
 // not consent to an unqualified assignment or an automatic change of terms.
 app.post('/api/operations/:id/allocation-escalate',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const actor=req.actor;
  if(actor.role!=='root'&&actor.department!=='academic_delivery')return deny(res);
  const reason=String(req.body?.reason||'').trim();
  if(reason.length<15||reason.length>1200)return res.status(400).json({error:'Document the capacity or deadline issue and proposed recovery.'});
  const filter={id:req.params.id,status:'ready_for_assignment',
   paymentStatus:{$exists:true,$nin:['not_collected',null]},...caseFilter(actor)};
  const job=await db.projects.findOne(filter);
  if(!job)return res.status(409).json({error:'An accountable commissioned job awaiting allocation is required.'});
  const feasibility=await scopeFeasibility(ctx,job,job.deadline||'');
  if(!feasibility)return res.status(409).json({error:'The approved service scope needs governance review.'});
  if(feasibility.availableCount>0&&(!feasibility.deadline||feasibility.normalTurnaroundFits>0))
   return res.status(409).json({error:'Qualified capacity currently exists. Review the available candidates before escalating this capacity exception.'});
  if(!await db.projects.findOne({...filter,assignmentVersion:exactField(job,'assignmentVersion')}))
   return res.status(409).json({error:'The allocation changed. Refresh the case before escalating.'});
  const kind='allocation_unavailable',ref=job.id,at=now();
  const notice={id:uid('NT'),accountId:rootEmail,kind,ref,
   message:'Academic allocation requires Root review for '+ref+'. '+reason,
   read:false,createdAt:at,deliveryProjectionPending:true,
   allocationReview:{by:actor.id,reason,feasibility}};
  let created=false;
  try{const result=await db.notifications.updateOne({accountId:rootEmail,kind,ref},
   {$setOnInsert:notice},{upsert:true});created=result.upsertedCount===1}
  catch(err){if(err?.code!==11000)throw err}
  const saved=await db.notifications.findOne({accountId:rootEmail,kind,ref});
  if(!saved)throw Error('Durable allocation escalation missing');
  if(created)await audit(actor,'academic_allocation_escalated',ref,{reason,feasibility});
  if(saved.deliveryProjectionPending){
   await ensureDeliveryProjection(db,escalationJob(ctx,saved));
   await db.notifications.updateOne({id:saved.id},{$set:{deliveryProjectionPending:false}});
  }
  res.json({success:true,alreadyEscalated:!created,reference:ref,status:'ready_for_assignment'});
 }));
 // Explicit department claim precedes private case access. Root remains an
 // override supervisor; staff never get blanket read access by department title.
 app.post('/api/operations/:id/claim',wrap(async(req,res)=>{
  if(!authorize(req,res,['manager','staff']))return;
  const a=req.actor;
  const policy={
   academic_delivery:{field:'deliveryOwnerId',managerField:'deliveryManagerId',
    statuses:['ready_for_assignment','specialist_assigned','root_in_progress',
     'correction_requested','student_revision_requested']},
   quality_assurance:{field:'qaOwnerId',managerField:'qaManagerId',
    statuses:['qa_pending','client_delivery','correction_requested']}
  }[a.department];
  if(!policy)return res.status(403).json({error:'This department cannot claim confidential academic jobs.'});
  const at=now(),empty={$or:[{[policy.field]:''},{[policy.field]:null},
   {[policy.field]:{$exists:false}}]};
  const assigned=await db.projects.findOneAndUpdate({id:req.params.id,
   status:{$in:policy.statuses},...empty},
   {$set:{[policy.field]:a.id,[policy.managerField]:a.role==='manager'?a.id:a.managerId||'',
    updatedAt:at},
    $push:{caseOwnershipHistory:{department:a.department,to:a.id,
     by:a.id,action:'claim',at}}},{returnDocument:'after'});
  if(!assigned)return res.status(409).json({error:'The job has another owner or cannot be claimed in its current state.'});
  await audit(req.actor,'academic_case_department_claimed',assigned.id,
   {department:a.department,ownerId:a.id});
  await notify(rootEmail,'IPS '+a.department+' accepted responsibility for '+assigned.id,'workforce');
  res.json({success:true,commissionId:assigned.id,department:a.department,ownerId:a.id});
 }));
 app.post('/api/operations/:id/hold',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const p=await db.projects.findOne({id:req.params.id}),a=req.actor;
  if(!p||!holdAuthority(a,p))return deny(res);
  const decision=String(req.body?.decision||''),reason=String(req.body?.reason||'').trim();
  if(!['pause','resume'].includes(decision)||reason.length<15||reason.length>1200)
   return res.status(400).json({error:'Document a valid pause or resume decision and its business reason.'});
  const plan=holdTransition(p,a,decision,reason,now(),uid('HOLD'),
   String(req.body?.expectedStatus||''),String(req.body?.holdId||''));
  if(!plan)return res.status(409).json({error:'The commission state changed, or it is not eligible for this decision. Withdraw an unaccepted offer before pausing.'});
  const updated=await db.projects.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'});
  if(!updated)return res.status(409).json({error:'Another operation changed the job. Review the current stage.'});
  await audit(a,'academic_commission_'+decision,p.id,{reason,from:p.status,to:updated.status});
  await notify(p.studentId,'IPS academic commission '+p.id+(decision==='pause'?' is temporarily paused for review.':' has resumed at its authorized stage.'),'academic_work');
  if(p.specialistId)await notify(p.specialistId,'IPS academic commission '+p.id+(decision==='pause'?' has been paused. Preserve existing work.':' has resumed.'),'academic_work');
  res.json({success:true,status:updated.status,holdId:updated.operationalHold?.id||'',paymentChanged:false});
 }));
 app.get('/api/operations/:id/coverage',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const job=await db.projects.findOne({id:req.params.id});
  if(!job||!caseAccess(req.actor,job))return deny(res);
  const a=req.actor,choices=[];
  for(const department of Object.keys(departments)){
   const policy=caseCoveragePolicy(job,department);
   if(!policy||!managerMayTransfer(a,job,department))continue;
   const targets=await db.accounts.find(replacementFilter(a,department),
    {projection:{id:1,name:1,role:1,_id:0}}).sort({name:1,id:1}).toArray();
   choices.push({department,ownerId:job[policy.field]||'',employees:targets.filter(x=>x.id!==job[policy.field])});
  }
  res.json({choices});
 }));
 app.post('/api/operations/:id/handoff',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const a=req.actor,department=String(req.body?.department||''),
   targetId=String(req.body?.assigneeId||''),reason=String(req.body?.reason||'').trim();
  if(!Object.hasOwn(departments,department)||reason.length<15||reason.length>900)
   return res.status(400).json({error:'Choose a department and document the reason for this individual case handoff.'});
  const job=await db.projects.findOne({id:req.params.id});
  if(!job||!managerMayTransfer(a,job,department))return deny(res);
  if(!caseCoveragePolicy(job,department))return res.status(409).json({error:'This job is not eligible for that department’s responsibility.'});
  const target=await db.accounts.findOne({id:targetId,...replacementFilter(a,department)});
  if(!target)return res.status(409).json({error:'Choose an active verified employee within your authorized department and team.'});
  const plan=caseTransferPlan(job,department,target,a,reason,now());
  if(!plan)return res.status(409).json({error:'The requested responsibility has not changed or is no longer available.'});
  const changed=await db.projects.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The case changed during handoff. Refresh before continuing.'});
  await audit(a,'academic_case_department_handoff',job.id,{department,from:job[departments[department].field]||'',to:target.id,reason});
  await notify(target.id,'IPS assigned departmental responsibility for academic case '+job.id,'workforce');
  res.json({success:true,commissionId:job.id,department,ownerId:target.id});
 }));
 app.get('/api/operations/inbox',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const a=req.actor,page=Number(req.query.page||1),pageSize=Number(req.query.pageSize||20),
   term=String(req.query.search||'').trim(),status=String(req.query.status||'all');
  if(!Number.isSafeInteger(page)||page<1||page>10000||
   !Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100||term.length>100||
   (status!=='all'&&!/^[a-z_]{3,45}$/.test(status)))
   return res.status(400).json({error:'Choose a valid private inbox search, status and page.'});
  const qFilter=a.role==='student'?{studentId:a.id}:
   a.role==='root'||a.role==='manager'&&a.department==='client_relations'?{status:{$ne:'awaiting_contact_verification'}}:
   a.role==='staff'&&a.department==='client_relations'?
    {status:{$ne:'awaiting_contact_verification'},$or:[{assignedTo:a.id},{assignedTo:''},{assignedTo:null},
      {assignedTo:{$exists:false}}]}:{id:'none'};
  const cFilter=a.role==='student'?{studentId:a.id}:
   a.role==='specialist'?{specialistId:a.id}:
   a.role==='root'?{}:staff(a)?caseFilter(a):{id:'none'};
  const supportFilter=privateSupportFilter(a);
  const projections=(type,service,statusValue,updatedAt)=>({$project:{
   _id:0,type:{$literal:type},id:'$id',subject:'$subject',
   service:typeof service==='string'&&service.startsWith('$')?service:{$literal:service},
   status:typeof statusValue==='string'&&statusValue.startsWith('$')?statusValue:{$literal:statusValue},
   updatedAt:updatedAt||'$updatedAt'
  }});
  const pipeline=[
   {$match:qFilter},projections('quote','$serviceName','$status','$updatedAt'),
   {$unionWith:{coll:'academic_commissions',
    pipeline:[{$match:cFilter},projections('commission','$serviceName','$status','$updatedAt')]}},
   {$unionWith:{coll:'academic_support_cases',
    pipeline:[{$match:supportFilter},projections('support','Support','$status','$updatedAt')]}},
   {$unionWith:{coll:'academic_direct_messages',
    pipeline:[{$match:a.role==='root'?{}:{toId:a.id}},
     projections('direct','Direct company message','message','$createdAt')]}},
   {$unionWith:{coll:'academic_notifications',
    pipeline:[{$match:{accountId:a.id,read:false}},
     {$project:{_id:0,type:{$literal:'alert'},id:'$id',
      subject:'$message',service:{$literal:'Company update'},
      status:{$literal:'unread'},updatedAt:'$createdAt'}}]}}
  ];
  if(status!=='all')pipeline.push({$match:{status}});
  if(term){
   // Never compile user-controlled query regex directly.
   const escaped=term.replace(/[^A-Za-z0-9 ]/g,'\\$&');
   const pattern=new RegExp(escaped,'i');
   pipeline.push({$match:{$or:[
    {subject:pattern},{service:pattern},{id:pattern},{status:pattern},{type:pattern}]}});
  }
  pipeline.push({$sort:{updatedAt:-1,id:1}},
   {$facet:{items:[{$skip:(page-1)*pageSize},{$limit:pageSize}],
    totals:[{$count:'count'}]}});
  const result=await db.quotes.aggregate(pipeline,{allowDiskUse:true,maxTimeMS:15000}).toArray();
  const inbox=result[0]?.items||[],total=result[0]?.totals?.[0]?.count||0;
  res.json({inbox,page,pageSize,total,hasNext:page*pageSize<total,
   hasPrevious:page>1,query:term,statusFilter:status});
 }));
 app.get('/api/academic/quotes/:id/messages',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const q=await db.quotes.findOne({id:req.params.id});
  if(!q||!quoteAccess(req.actor,q))return deny(res);
  const rows=await db.quoteMessages.find({quoteId:q.id,...quoteMessageFilter(req.actor,q)})
   .sort({createdAt:1}).limit(250).toArray();
  res.json({messages:rows.map(publicDocument),quoteId:q.id});
 }));
 app.post('/api/academic/quotes/:id/messages',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const q=await db.quotes.findOne({id:req.params.id});
  if(!q||!quoteAccess(req.actor,q))return deny(res);
  const body=String(req.body?.body||'').trim(),a=req.actor;
  if(body.length<2||body.length>3500)return res.status(400).json({error:'Write a message between 2 and 3,500 characters.'});
  const audience=a.role==='student'?'student':String(req.body?.audience||'student');
  if(!['student','internal'].includes(audience))return res.status(400).json({error:'Choose Student or internal company correspondence.'});
  const msg={id:uid('QM'),quoteId:q.id,actorId:req.rootOperatorId||a.id,
   actorRole:req.rootOperatorId?'root':a.role,body,audience,createdAt:now(),
   ...(req.rootOperatorId?{assistedAccountId:a.id,rootAssisted:true}:{})};
  await db.quoteMessages.insertOne(msg);
  await db.quotes.updateOne({id:q.id},{$set:{updatedAt:now()}});
  if(a.role==='student')await notify(rootEmail,'Student replied to academic enquiry '+q.id,'quote_message');
  else if(audience==='student'){
   await notifyQuotation(q,'IPS replied to your academic enquiry '+q.id,'quote_message');
  }
  await audit(a,'academic_quote_message',q.id,{audience});
  res.status(201).json({message:publicDocument(msg)});
 }));
 // A verified guest upload is authorized before reading its binary body.
 // Metadata is private and visible only after the quote's scope-version CAS
 // commits the exact file identity. Ambiguous writes are preserved for review.
 app.post('/api/academic/guest-reference/:id/file',async(req,res,next)=>{
  try{
   if(await throttle.limited(req,'academic-guest-reference-upload',20))
    return res.status(429).json({error:'Please retry your supporting document upload later.'});
   const token=String(req.get('X-IPS-Guest-Reference-Token')||'');
   const filter=guestReferenceAccess(ctx,req.params.id,token);
   const q=filter?await db.quotes.findOne(filter):null;
   if(!q)return res.status(404).json({error:'This private supporting-document link is invalid or no longer available.'});
   req.ipsGuestReference={q,token};
   next();
  }catch{res.status(503).json({error:'IPS cannot authorize the private document upload at present.'})}
 },express.raw({type:'application/octet-stream',limit:'21mb'}),wrap(async(req,res)=>{
  const {q,token}=req.ipsGuestReference;
  const requestId=String(req.get('X-IPS-Guest-Reference-Request')||'');
  if(!/^[A-Za-z0-9_-]{20,100}$/.test(requestId))
   return res.status(400).json({error:'A stable supporting-document request identity is required.'});
  const checked=binaryDocument(req);
  if(checked.error)return res.status(400).json({error:checked.error});
  const sha256=crypto.createHash('sha256').update(checked.buffer).digest('hex'),
   requestKey=ctx.security.digest('ips-guest-reference-request:'+q.id+':'+requestId);
  const history=guestReferenceHistory(q),prior=history.find(x=>x.requestKey===requestKey);
  if(prior){
   if(prior.sha256!==sha256||prior.filename!==checked.filename||prior.mime!==checked.mime)
    return res.status(409).json({error:'This upload identity already refers to a different supporting document.'});
   const file=await db.quoteFiles.findOne({id:prior.fileId,quoteId:q.id,guestReference:true,sha256});
   if(!file)return res.status(503).json({error:'IPS must reconcile this previously recorded supporting document before retrying.'});
   return res.json({file:guestReferenceReceipt(prior),duplicate:true,scopeRevision:q.scopeRevision??0});
  }
  if(history.length>=GUEST_REFERENCE_MAX)
   return res.status(409).json({error:'This enquiry already contains the maximum number of guest supporting documents. Contact IPS in writing if more are required.'});
  const scanStatus=await verifyScan(res,checked.buffer);
  if(!scanStatus)return;
  // Do not store bytes after a credential was revoked or the enquiry changed
  // during scanning. Repeat the same fence again at the actual commit.
  const currentFilter=()=>({...guestReferenceAccess(ctx,q.id,token),status:q.status,
   scopeRevision:exactField(q,'scopeRevision'),'guestReferenceHistory.requestKey':{$ne:requestKey}});
  if(!await db.quotes.findOne(currentFilter(),{projection:{id:1}}))
   return res.status(409).json({error:'The enquiry or upload link changed. Review the current request before retrying.'});
  const id=uid('QF'),at=now(),blob=await storePrivateBlob({id,...checked,context:{kind:'guest_enquiry_reference',quoteId:q.id}});
  const file={id,quoteId:q.id,studentId:'',filename:checked.filename,mime:checked.mime,purpose:'enquiry_reference',
   audience:'student',...blob,scanStatus,uploadedBy:'verified_guest',uploadedRole:'guest',guestReference:true,createdAt:at};
  const entry={fileId:id,requestKey,filename:file.filename,mime:file.mime,sha256:blob.sha256,byteLength:blob.byteLength,at,
   priorStatus:q.status,priorScopeDecision:q.scopeDecision||'',priorScopeNote:q.scopeNote||'',
   priorReviewedBy:q.reviewedBy||'',priorScopeReviewedAt:q.scopeReviewedAt||null};
  const stored=await persistNewDocument({collection:db.quoteFiles,bucket:documentBucket,file,incident:uncertainDocumentIncident(ctx,q.id),
   commit:()=>db.quotes.findOneAndUpdate(currentFilter(),
    {$set:{status:'received',scopeDecision:'pending',scopeNote:'',reviewedBy:'',scopeReviewRequestedAt:at,updatedAt:at},
     $unset:{scopeReviewedAt:'',scopeFeasibility:''},$inc:{scopeRevision:1},$push:{guestReferenceHistory:entry}},
    {returnDocument:'after'})});
  if(!stored.accepted)
   return res.status(409).json({error:'The enquiry or upload link changed during submission. Review it before retrying.'});
  const changed=stored.result;
  await audit({id:'verified_guest',role:'guest'},'academic_guest_reference_uploaded',q.id,
   {fileId:id,sha256:blob.sha256,byteLength:blob.byteLength,scopeRevision:changed.scopeRevision});
  await notify(changed.assignedTo||rootEmail,'Verified guest supplied supporting instructions for '+q.id+'; review the new academic scope version.','quote_file');
  res.status(201).json({file:guestReferenceReceipt(entry),duplicate:false,scopeRevision:changed.scopeRevision});
 }));
 // Registered Student and authorized staff retain the established private
 // quotation document tray and its ownership boundaries.
 app.post('/api/academic/quotes/:id/files-binary',
  express.raw({type:'application/octet-stream',limit:'21mb'}),wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  if(await throttle.limited(req,'academic-quote-file',20))
   return res.status(429).json({error:'Please retry your document upload later.'});
  const q=await db.quotes.findOne({id:req.params.id});
  if(!q||!quoteAccess(req.actor,q))return deny(res);
  if(req.actor.role==='student'&&(!q.studentId||q.studentId!==req.actor.id))return deny(res);
  const checked=binaryDocument(req);
  if(checked.error)return res.status(400).json({error:checked.error});
  const a=req.actor,audience=a.role==='student'?'student':
   String(req.get('X-IPS-File-Audience')||'student');
  if(!['student','internal'].includes(audience))
   return res.status(400).json({error:'Choose the appropriate private enquiry audience.'});
  const id=uid('QF'),date=now();
  const scanStatus=await verifyScan(res,checked.buffer);
  if(!scanStatus)return;
  const blob=await storePrivateBlob({id,...checked,context:{kind:'enquiry_reference',quoteId:q.id}});
  const file={id,quoteId:q.id,studentId:q.studentId,filename:checked.filename,
   mime:checked.mime,purpose:'enquiry_reference',audience,...blob,scanStatus,
   uploadedBy:req.rootOperatorId||a.id,
   uploadedRole:req.rootOperatorId?'root':a.role,createdAt:date};
  await persistNewDocument({collection:db.quoteFiles,bucket:documentBucket,file,incident:uncertainDocumentIncident(ctx,q.id)});
  await db.quotes.updateOne({id:q.id},{$set:{updatedAt:now()}});
  await notify(a.role==='student'?rootEmail:q.studentId,
   'Academic enquiry document uploaded for '+q.id,'quote_file');
  await audit(a,'academic_enquiry_document_uploaded',q.id,
   {fileId:id,audience,sha256:blob.sha256,byteLength:blob.byteLength});
  res.status(201).json({file:{id,filename:file.filename,mime:file.mime,
   audience,sha256:blob.sha256,byteLength:blob.byteLength,createdAt:date}});
 }));
 app.post('/api/academic/quotes/:id/files',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const q=await db.quotes.findOne({id:req.params.id});
  if(!q||!quoteAccess(req.actor,q))return deny(res);
  if(req.actor.role==='student'&&(!q.studentId||q.studentId!==req.actor.id))
   return deny(res);
  const checked=quickFile({...req.body,purpose:'reference'});
  if(checked.error)return res.status(400).json({error:checked.error});
  const a=req.actor;
  const audience=a.role==='student'?'student':String(req.body?.audience||'student');
  if(!['student','internal'].includes(audience))return res.status(400).json({error:'Choose a valid quotation document audience.'});
  const {filename,mime,buffer}=checked;
  const scanStatus=await verifyScan(res,buffer);
  if(!scanStatus)return;
  const file={id:uid('QF'),quoteId:q.id,studentId:q.studentId,
   filename,mime,purpose:'enquiry_reference',audience,
   sha256:crypto.createHash('sha256').update(buffer).digest('hex'),fileData:buffer,scanStatus,
   uploadedBy:req.rootOperatorId||a.id,uploadedRole:req.rootOperatorId?'root':a.role,createdAt:now()};
  await db.quoteFiles.insertOne(file);
  await db.quotes.updateOne({id:q.id},{$set:{updatedAt:now()}});
  await notify(a.role==='student'?rootEmail:q.studentId,
   'Academic enquiry document uploaded for '+q.id,'quote_file');
  await audit(a,'academic_enquiry_document_uploaded',q.id,{fileId:file.id,audience,sha256:file.sha256});
  res.status(201).json({file:{id:file.id,filename:file.filename,mime:file.mime,
   sha256:file.sha256,audience:file.audience,createdAt:file.createdAt}});
 }));
 app.get('/api/academic/quotes/:id/files',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const q=await db.quotes.findOne({id:req.params.id});
  if(!q||!quoteAccess(req.actor,q))return deny(res);
  const a=req.actor,filter={quoteId:q.id,...(a.role==='student'?{audience:'student'}:{}),
   $or:[{guestReference:{$ne:true}},{id:{$in:guestReferenceIds(q)}}]};
  const rows=await db.quoteFiles.find(filter).sort({createdAt:-1}).limit(100).toArray();
  res.json({files:rows.map(x=>({id:x.id,filename:x.filename,mime:x.mime,
    audience:x.audience,sha256:x.sha256,createdAt:x.createdAt,uploadedRole:x.uploadedRole}))});
 }));
 app.get('/api/academic/quote-files/:id',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const file=await db.quoteFiles.findOne({id:req.params.id});
  if(!file)return res.status(404).json({error:'Quotation document not found.'});
  const q=await db.quotes.findOne({id:file.quoteId});
  if(!q||!quoteAccess(req.actor,q)||!guestReferenceVisible(q,file)||req.actor.role==='student'&&file.audience!=='student')return deny(res);
  await audit(req.actor,'academic_enquiry_document_download_authorized',q.id,{fileId:file.id,sha256:file.sha256});
  res.set('Content-Type',file.mime).set('Content-Disposition','attachment; filename="'+file.filename+'"')
   .set('Cache-Control','private,no-store').set('X-Content-Type-Options','nosniff')
   .set('X-Content-SHA256',file.sha256);
  streamPrivateBlob(res,file);
 }));
 // De-identified research material is not a general case attachment. Keep
 // it out of standard lists, support links, and external supplier channels.
 const researchAssignment=p=>['specialist_assigned','correction_requested','student_revision_requested','qa_pending','client_delivery'].includes(p.status)&&
  Number.isSafeInteger(p.assignmentVersion)&&p.assignmentVersion>0&&p.specialistId&&
  p.acceptedAssignment?.specialistId===p.specialistId&&p.acceptedAssignment?.version===p.assignmentVersion;
 const researchVisible=(p,f,a)=>a.role==='root'||a.role==='student'&&a.id===p.studentId||
  a.role==='specialist'&&researchAssignment(p)&&a.id===p.specialistId&&f.grant?.specialistId===a.id&&
  f.grant.assignmentVersion===p.assignmentVersion;
 const researchMeta=(p,f,a)=>({id:f.id,filename:f.filename,sha256:f.sha256,
  createdAt:f.createdAt,byteLength:f.byteLength,grantRevision:f.grantRevision,
  shared:!!f.grant&&!!researchAssignment(p)&&f.grant.specialistId===p.specialistId&&f.grant.assignmentVersion===p.assignmentVersion,
  ...(a.role==='student'?{priorGrant:!!f.grant}:{} )});
 const researchCase=async(req,res)=>{
  if(req.rootOperatorId||!authorize(req,res,['student','specialist','root'])){
   if(req.rootOperatorId)deny(res);return null;
  }
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!caseAccess(req.actor,p)){deny(res);return null}
  return p;
 };
 app.get('/api/operations/:id/research-data',wrap(async(req,res)=>{
  const p=await researchCase(req,res);if(!p)return;
  const rows=await db.researchReferences.find({commissionId:p.id}).sort({createdAt:-1}).limit(100).toArray();
  res.json({files:rows.filter(f=>researchVisible(p,f,req.actor)).map(f=>researchMeta(p,f,req.actor)),
   mayShare:req.actor.role==='student'&&!!researchAssignment(p)});
 }));
 app.post('/api/operations/:id/research-data',express.raw({type:'application/octet-stream',limit:'1mb'}),wrap(async(req,res)=>{
  const p=await researchCase(req,res);if(!p)return;
  if(req.actor.role!=='student')return deny(res);
  if(['completed','cancelled','closed'].includes(p.status))return res.status(409).json({error:'This academic case no longer accepts research material.'});
  if(req.get('X-IPS-Research-Classification')!=='deidentified'||
   req.get('X-IPS-Research-Minimized')!=='true'||req.get('X-IPS-Research-Permission')!=='true')
   return res.status(400).json({error:'Upload only minimized, de-identified material after confirming you have permission to use it. Identifiable participant data is not accepted.'});
  if(await throttle.limited(req,'academic-research-reference',14))return res.status(429).json({error:'Please retry later.'});
  const checked=binaryDocument(req);
  if(checked.error||checked.mime!=='text/plain'||checked.buffer.length>512*1024)
   return res.status(400).json({error:'Choose a minimized plain-text research extract of no more than 512 KB.'});
  try{const content=new TextDecoder('utf-8',{fatal:true}).decode(checked.buffer);
   if(content.includes(String.fromCharCode(0))||!content.trim())throw Error('not text');
  }catch{return res.status(400).json({error:'Supply a readable UTF-8 text extract.'});}
  const scanStatus=await verifyScan(res,checked.buffer);if(!scanStatus)return;
  const id=uid('IPS-RDATA'),createdAt=now();
  const blob=await storePrivateBlob({id,...checked,context:{kind:'restricted_research_reference',commissionId:p.id}});
  const file={id,commissionId:p.id,studentId:p.studentId,filename:checked.filename,mime:checked.mime,
   ...blob,scanStatus,createdAt,grantRevision:0,grant:null,
   declaration:{version:1,classification:'deidentified',minimized:true,permissionConfirmed:true,by:req.actor.id,at:createdAt}};
  await persistNewDocument({collection:db.researchReferences,bucket:documentBucket,file,incident:uncertainDocumentIncident(ctx,p.id)});
  await audit(req.actor,'academic_research_reference_deposited',p.id,{fileId:id,sha256:file.sha256});
  res.status(201).json({file:researchMeta(p,file,req.actor)});
 }));
 app.post('/api/operations/:id/research-data/:fileId/access',wrap(async(req,res)=>{
  const p=await researchCase(req,res);if(!p)return;
  if(req.actor.role!=='student')return deny(res);
  const input=req.body||{};
  if(!['share','revoke'].includes(input.decision)||!Number.isSafeInteger(input.grantRevision)||
   !/^[a-f0-9]{64}$/.test(input.sha256||''))
   return res.status(400).json({error:'Confirm the precise research extract and its current sharing revision.'});
  const share=input.decision==='share';
  if(share&&input.authorizedSharing!==true)
   return res.status(400).json({error:'Confirm authorization to disclose only this extract to this assignment’s Specialist.'});
  if(share&&!researchAssignment(p))
   return res.status(409).json({error:'Only the currently accepted Specialist assignment can receive this research extract.'});
  const at=now(),grant=share?{specialistId:p.specialistId,assignmentVersion:p.assignmentVersion,at}:null;
  const f=await db.researchReferences.findOneAndUpdate({id:req.params.fileId,commissionId:p.id,studentId:req.actor.id,
   sha256:input.sha256,grantRevision:input.grantRevision},{$set:{grant},
   $inc:{grantRevision:1},$push:{grantHistory:{decision:input.decision,by:req.actor.id,at,...(grant||{})}}},
   {returnDocument:'after'});
  if(!f)return res.status(409).json({error:'Research extract or permissions changed. Reload the case before deciding.'});
  await audit(req.actor,'academic_research_reference_'+input.decision,p.id,{fileId:f.id,sha256:f.sha256,
   ...(grant?{specialistId:grant.specialistId,assignmentVersion:grant.assignmentVersion}:{})});
  res.json({file:researchMeta(p,f,req.actor)});
 }));
 app.get('/api/operations/:id/research-data/:fileId',wrap(async(req,res)=>{
  const p=await researchCase(req,res);if(!p)return;
  const f=await db.researchReferences.findOne({id:req.params.fileId,commissionId:p.id});
  if(!f||!researchVisible(p,f,req.actor))return deny(res);
  // Recheck the assignment immediately before streaming to avoid granting a
  // stale request whose Specialist was replaced during the storage lookup.
  if(req.actor.role==='specialist'){
   const [current,latest]=await Promise.all([db.projects.findOne({id:p.id}),db.researchReferences.findOne({id:f.id,commissionId:p.id,grantRevision:f.grantRevision})]);
   if(!current||!latest||!researchVisible(current,latest,req.actor))return deny(res);
  }
  await audit(req.actor,'academic_research_reference_download_authorized',p.id,{fileId:f.id,sha256:f.sha256});
  res.set('Content-Type','text/plain; charset=utf-8').set('Content-Disposition','attachment; filename="'+f.filename+'"')
   .set('Cache-Control','private,no-store').set('X-Content-Type-Options','nosniff').set('X-Content-SHA256',f.sha256);
  streamPrivateBlob(res,f);
 }));
 app.post('/api/operations/:id/upload-reference-binary',
  express.raw({type:'application/octet-stream',limit:'21mb'}),wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root']))return;
  if(await throttle.limited(req,'academic-case-reference',20))
   return res.status(429).json({error:'Please retry the academic document upload later.'});
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!caseAccess(req.actor,p))return deny(res);
  const a=req.actor;
  if(!(a.role==='root'||a.role==='student'&&p.studentId===a.id||
    a.role==='specialist'&&p.specialistId===a.id))
   return res.status(403).json({error:'Only the Client, assigned Specialist or Root may upload private case references.'});
  const checked=binaryDocument(req);
  if(checked.error)return res.status(400).json({error:checked.error});
  const id=uid('AF'),date=now();
  const scanStatus=await verifyScan(res,checked.buffer);
  if(!scanStatus)return;
  const blob=await storePrivateBlob({id,...checked,context:{
   kind:'client_reference',commissionId:p.id}});
  const file={id,commissionId:p.id,studentId:p.studentId,
   specialistId:p.specialistId,filename:checked.filename,mime:checked.mime,
   purpose:'reference',kind:'client_reference',...blob,scanStatus,
   createdAt:date,revision:p.revisionCount||0,uploadedBy:req.rootOperatorId||a.id};
  await persistNewDocument({collection:db.files,bucket:documentBucket,file,incident:uncertainDocumentIncident(ctx,p.id)});
  await db.projects.updateOne({id:p.id},{$set:{updatedAt:now()}});
  await audit(a,'academic_reference_uploaded',p.id,
   {fileId:id,sha256:blob.sha256,byteLength:blob.byteLength});
  await notify(rootEmail,'New academic reference uploaded for '+p.id,'file');
  res.status(201).json({file:metadata(file),storage:'private_gridfs',
   byteLength:blob.byteLength});
 }));
 // Nyoro may deliver large, permitted Root-managed work just as an assigned
 // Specialist can. A private 20 MiB binary file is scanner-gated and
 // GridFS-backed, and is NEVER client-delivered before governed QA.
 app.post('/api/operations/:id/upload-deliverable-binary',
  express.raw({type:'application/octet-stream',limit:'21mb'}),wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  if(await throttle.limited(req,'academic-root-deliverable',20))
   return res.status(429).json({error:'Please retry your private Root document submission later.'});
  const eligible=['root_in_progress','correction_requested','student_revision_requested'];
  const p=await db.projects.findOne({id:req.params.id});
  if(!p)return res.status(404).json({error:'Academic job not found.'});
  if(p.paymentStatus==='not_collected'||p.status==='awaiting_payment_integration')
   return res.status(409).json({error:'No academic deliverable may bypass genuine payment commissioning.'});
  if(!eligible.includes(p.status)||p.fulfilmentMode!=='root')
   return res.status(409).json({error:'Only a Root-managed, eligible academic job accepts Nyoro direct submissions.'});
  const checked=binaryDocument(req);
  if(checked.error)return res.status(400).json({error:checked.error});
  const scanned=await verifyScan(res,checked.buffer);
  if(!scanned)return;
  const id=uid('AF'),at=now();
  const blob=await storePrivateBlob({id,...checked,
   context:{kind:'academic_submission',commissionId:p.id,rootSubmission:true}});
  const file={id,commissionId:p.id,studentId:p.studentId,specialistId:'',
   filename:checked.filename,mime:checked.mime,purpose:'deliverable',
   kind:'academic_submission',...blob,scanStatus:scanned,createdAt:at,
   uploadedBy:rootEmail,rootSubmission:true,revision:p.revisionCount||0,...documentAssignment(p)};
  const stored=await persistNewDocument({collection:db.files,bucket:documentBucket,file,
   incident:uncertainDocumentIncident(ctx,p.id),commit:()=>db.projects.findOneAndUpdate({id:p.id,status:p.status,
    ...assignmentWorkFence(p)},
    {$set:{status:'qa_pending',pendingFileId:id,qaSubmittedAt:at,qaMode:'root_supervised_exception',updatedAt:at}},{returnDocument:'after'})});
  if(!stored.accepted)return res.status(409).json({error:'The Root-managed job changed during upload. Refresh before retrying.'});
  await audit(req.actor,'academic_root_gridfs_deliverable_submitted',p.id,{
   fileId:id,sha256:blob.sha256,byteLength:blob.byteLength,
   qaMode:'root_supervised_exception'});
  await notify(rootEmail,'Root-managed deliverable awaiting documented QA on '+p.id,'quality');
  res.status(201).json({file:metadata(file),needsQa:true,storage:'private_gridfs',
   byteLength:blob.byteLength,qaMode:'root_supervised_exception'});
 }));
 app.post('/api/operations/:id/upload',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','student','specialist','manager','staff']))return;
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!caseAccess(req.actor,p))return deny(res);
  const checked=quickFile(req.body||{});
  if(checked.error)return res.status(400).json({error:checked.error});
  const {filename,mime,purpose,buffer}=checked,a=req.actor;
  if(purpose==='reference'){
   if(!(a.role==='root'||a.role==='student'&&p.studentId===a.id||
    a.role==='specialist'&&p.specialistId===a.id))
    return res.status(403).json({error:'Only the client, assigned Specialist or Root may upload reference material.'});
  }else{
   if(!(a.role==='root'||(a.role==='specialist'&&a.id===p.specialistId)))
    return res.status(403).json({error:'Only the assigned academic Specialist or Nyoro Root may submit deliverables.'});
   if(!['specialist_assigned','root_in_progress','correction_requested','student_revision_requested'].includes(p.status)||
    p.paymentStatus==='not_collected'||a.role==='root'&&p.fulfilmentMode!=='root')
    return res.status(409).json({error:'Only the eligible commissioned Specialist or Root-managed job can receive a new deliverable.'});
  }
  const scanStatus=await verifyScan(res,buffer);
  if(!scanStatus)return;
  const file={id:uid('AF'),commissionId:p.id,studentId:p.studentId,specialistId:p.specialistId,
   filename,mime,purpose,kind:purpose==='reference'?'client_reference':'academic_submission',
   sha256:crypto.createHash('sha256').update(buffer).digest('hex'),fileData:buffer,scanStatus,
   createdAt:now(),uploadedBy:req.rootOperatorId||a.id,revision:p.revisionCount||0,
   ...(purpose==='deliverable'?documentAssignment(p):{}),rootSubmission:a.role==='root'};
  await db.files.insertOne(file);
  if(purpose==='deliverable'){
   const updated=await db.projects.updateOne({id:p.id,status:p.status,...assignmentWorkFence(p)},
    {$set:{pendingFileId:file.id,status:'qa_pending',qaSubmittedAt:file.createdAt,updatedAt:now()}});
   if(!updated.modifiedCount){await db.files.deleteOne({id:file.id});return res.status(409).json({error:'The academic case changed while uploading. Try again.'})}
   await notify(rootEmail,'Academic deliverable submitted for QA on '+p.id,'quality');
  }else await db.projects.updateOne({id:p.id},{$set:{updatedAt:now()}});
  await audit(a,'academic_'+purpose+'_uploaded',p.id,{fileId:file.id,sha256:file.sha256,
   operator:req.rootOperatorId||a.id});
  if(purpose==='reference')await notify(rootEmail,'New academic reference on '+p.id,'file');
  res.status(201).json({file:metadata(file),needsQa:purpose==='deliverable'});
 }));
 app.get('/api/operations/:id/files',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','student','specialist','manager','staff']))return;
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!caseAccess(req.actor,p))return deny(res);
  const rows=await db.files.find({commissionId:p.id}).sort({createdAt:-1}).toArray();
  res.json({files:rows.filter(f=>visibleFile(req.actor,p,f)).map(metadata)});
 }));
 // Authorized delivery supervisor reports documented progress risk.
 app.post('/api/operations/:id/coverage-escalate',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const a=req.actor,input=req.body||{},reason=String(input.reason||'').trim(),version=input.assignmentVersion,specialistId=input.expectedSpecialistId;
  if(a.role!=='root'&&a.department!=='academic_delivery')return deny(res);
  if(!Number.isSafeInteger(version)||version<1||typeof specialistId!=='string'||!specialistId||
   reason.length<15||reason.length>1200)return res.status(400).json({error:'Document actual follow-up and the exact assignment at risk.'});
  const filter={...caseFilter(a),id:req.params.id,status:{$in:coverageStages},specialistId,assignmentVersion:version,
   paymentStatus:{$exists:true,$nin:['not_collected',null]}};
  const p=await db.projects.findOne(filter);
  if(!p||p.acceptedAssignment?.specialistId!==specialistId||p.acceptedAssignment.version!==version)
   return res.status(409).json({error:'The accepted assignment changed or is not within your responsibility.'});
  const prior=p.specialistCoverageRequest;
  if(prior?.status==='pending'){
   if(prior.specialistId!==specialistId||prior.assignmentVersion!==version)return res.status(409).json({error:'An earlier coverage request requires review.'});
   if(prior.noticePending)await ensureCoverageNotice(ctx,p);
   return res.json({success:true,alreadyRequested:true,requestId:prior.id});
  }
  if(prior?.noticePending)await ensureCoverageNotice(ctx,p);
  const current=await db.projects.findOne(filter);
  if(!current||current.specialistCoverageRequest?.status==='pending')
   return res.status(409).json({error:'Coverage state changed. Reload the case.'});
  const request={id:uid('COV'),specialistId,assignmentVersion:version,reason,source:'ips_delivery',
   reportedBy:a.id,status:'pending',createdAt:now(),noticePending:true};
  const changed=await db.projects.findOneAndUpdate({...filter,status:current.status,
   specialistCoverageRequest:exactField(current,'specialistCoverageRequest')},
   {$set:{specialistCoverageRequest:request},
    ...(current.specialistCoverageRequest?{$push:{specialistCoverageHistory:current.specialistCoverageRequest}}:{})},
   {returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Assignment changed while recording the escalation.'});
  await audit(a,'academic_specialist_coverage_escalated',p.id,{requestId:request.id,assignmentVersion:version});
  await ensureCoverageNotice(ctx,changed);
  res.status(201).json({success:true,requestId:request.id,alreadyRequested:false,deadlineChanged:false,assignmentChanged:false});
 }));
 app.post('/api/operations/:id/coverage-review',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const a=req.actor,requestId=String(req.body?.requestId||''),note=String(req.body?.note||'').trim();
  if(a.role!=='root'&&a.department!=='academic_delivery')return deny(res);
  if(!requestId||note.length<15||note.length>1200)return res.status(400).json({error:'Document how the current Specialist can continue the accepted scope.'});
  const p=await db.projects.findOne({id:req.params.id,status:{$in:coverageStages},
   ...caseFilter(a),'specialistCoverageRequest.id':requestId,'specialistCoverageRequest.status':'pending'});
  if(!p||p.specialistCoverageRequest.specialistId!==p.specialistId||
   p.specialistCoverageRequest.assignmentVersion!==p.assignmentVersion)
   return res.status(409).json({error:'The current coverage request changed or is not within your responsibility.'});
  const at=now(),resolution=coverageResolution(p,'reviewed',a.id,note,at);
  const result=await db.projects.findOneAndUpdate({id:p.id,status:p.status,specialistId:p.specialistId,
   assignmentVersion:p.assignmentVersion,'specialistCoverageRequest.id':requestId,
   'specialistCoverageRequest.status':'pending',...caseFilter(a)},
   {$set:resolution},{returnDocument:'after'});
  if(!result)return res.status(409).json({error:'The assignment or coverage review changed.'});
  await audit(a,'academic_specialist_coverage_reviewed',p.id,{requestId,note});
  await notify(p.specialistId,'IPS reviewed your coverage concern for '+p.id+'. Open the case for the written plan.','assignment');
  res.json({success:true,status:result.status,deadlineChanged:false});
 }));
 // Confirmed replacement returns the SAME commissioned case to allocation.
 // The next Specialist must independently accept their own scoped offer.
 app.post('/api/operations/:id/reallocate',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const input=req.body||{},reason=String(input.reason||'').trim();
  if(input.confirmedAssignmentChange!==true||reason.length<15||reason.length>1200||
   !Number.isSafeInteger(input.expectedAssignmentVersion)||input.expectedAssignmentVersion<1)
   return res.status(400).json({error:'Confirm the exact accepted assignment and document the replacement reason.'});
  const p=await db.projects.findOne({id:req.params.id,status:{$in:coverageStages},
   paymentStatus:{$exists:true,$nin:['not_collected',null]}});
  if(!p||p.status!==input.expectedStatus||p.specialistId!==input.expectedSpecialistId||
   p.assignmentVersion!==input.expectedAssignmentVersion||!p.specialistId||
   p.acceptedAssignment?.specialistId!==p.specialistId||p.acceptedAssignment.version!==p.assignmentVersion)
   return res.status(409).json({error:'The accepted Specialist assignment changed. Refresh and review it before replacement.'});
  // Persist the accepted obligation before releasing the case. Its original
  // record remains immutable and visible to the former Specialist and Finance.
  const fee=await ensureAcceptedFee(ctx,p);
  const at=now(),history={fromSpecialistId:p.specialistId,fromAssignmentVersion:p.assignmentVersion,
   fromStatus:p.status,feeAgreement:p.acceptedAssignment,compensationRecordId:fee.id,
   priorPendingFileId:p.pendingFileId||'',reason,by:req.actor.id,at};
  const resolved=coverageResolution(p,'reallocated',req.actor.id,reason,at);
  const changed=await db.projects.findOneAndUpdate({id:p.id,status:p.status,specialistId:p.specialistId,
   assignmentVersion:p.assignmentVersion,'acceptedAssignment.version':p.assignmentVersion,
   assignmentFeeProjectionPending:{$ne:true},specialistCoverageRequest:exactField(p,'specialistCoverageRequest')},
   {$set:{status:'ready_for_assignment',specialistId:'',updatedAt:at,...resolved,
    milestones:updatedMilestones(p,{'Specialist assignment':'pending'},at)},
    $unset:{assignmentOffer:'',acceptedAssignment:'',assignmentTermsAcceptedAt:'',specialistFeeMinor:'',
     allocationReservationId:'',pendingFileId:'',qaSubmittedAt:''},
    $push:{assignmentReplacementHistory:history,assignmentHistory:{specialistId:p.specialistId,
     version:p.assignmentVersion,decision:'returned_for_replacement',reason,at}}},
   {returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The assignment or coverage state changed while preparing replacement.'});
  await syncSpecialistCapacity(ctx,p.specialistId);
  if(changed.specialistCoverageRequest?.noticePending)await ensureCoverageNotice(ctx,changed);
  await audit(req.actor,'academic_specialist_returned_for_replacement',p.id,{priorSpecialistId:p.specialistId,version:p.assignmentVersion,reason});
  await notify(p.specialistId,'IPS reassigned academic job '+p.id+'. Your accepted fee agreement and prior records remain preserved.','assignment');
  await notify(p.studentId,'IPS is arranging new qualified academic coverage for '+p.id+'. Your accepted client terms remain unchanged.','assignment');
  res.json({success:true,commission:publicDocument(changed),paymentChanged:false});
 }));
 app.post('/api/operations/:id/takeover',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  // Routine unassigned work needs ONE action, not a mandatory narrative form.
  // A standard, specific reason remains recorded for governance. Root may add
  // a detailed reason when a specialist is being replaced or in an exception.
  const customReason=String(req.body?.reason||'').trim();
  if(customReason&& (customReason.length<12||customReason.length>1200))
   return res.status(400).json({error:'An optional handoff note must contain 12–1200 characters.'});
  const note=customReason||'Nyoro Root Admin assumed direct responsibility for this academic job.';
  const eligible=['ready_for_assignment','awaiting_specialist_acceptance',
   'specialist_assigned','correction_requested','student_revision_requested'];
  const p=await db.projects.findOne({id:req.params.id});
  if(!p)return res.status(404).json({error:'Academic job not found.'});
  if(p.paymentStatus==='not_collected'||p.status==='awaiting_payment_integration')
   return res.status(409).json({error:'Root may review this job but cannot start a paid commission before the payment gate.'});
  if(p.status==='root_in_progress'&&p.managedBy===rootEmail)
   return res.json({commission:publicDocument(p),rootInCharge:true,alreadyManaged:true});
  if(!eligible.includes(p.status))return res.status(409).json({error:'This job is in QA, delivery or completed status. Reopen it through an authorized case change.'});
  const before=p.specialistId||'';
  const offered=p.status==='awaiting_specialist_acceptance'?p.assignmentOffer:null;
  if(p.status==='awaiting_specialist_acceptance'&&
    (!offered?.specialistId||!Number.isSafeInteger(offered.version)))
   return res.status(409).json({error:'The outstanding assignment is inconsistent. Refresh before taking over.'});
  // Bind any disruptive takeover to the exact offer/assignment the operator saw.
  // An old unassigned button or a direct request without explicit confirmation
  // cannot silently cancel a newly issued offer or replace a Specialist.
  const snapshot=req.body||{},disruptive=Boolean(offered||before);
  if(disruptive&&(snapshot.confirmedAssignmentChange!==true||snapshot.expectedStatus!==p.status))
   return res.status(409).json({error:'Review and confirm the current Specialist assignment before taking over.'});
  if(snapshot.expectedStatus!==undefined&&(
   snapshot.expectedStatus!==p.status||snapshot.expectedAssignmentVersion!==(p.assignmentVersion??null)||
   snapshot.expectedSpecialistId!==before||snapshot.expectedOfferedSpecialistId!==(offered?.specialistId||'')))
   return res.status(409).json({error:'The assignment changed. Refresh and review the current case before taking over.'});
  const previousSpecialistFilter=before?{specialistId:before}:
   {$or:[{specialistId:''},{specialistId:null},{specialistId:{$exists:false}}]};
  const offerFilter=offered?{assignmentVersion:offered.version,
   'assignmentOffer.specialistId':offered.specialistId}:{};
  const at=now();
  const preserved=p.acceptedAssignment|| (p.assignmentTermsAcceptedAt&&p.assignmentOffer?.specialistId===before?
   acceptedAgreement(p,p.assignmentOffer,p.assignmentTermsAcceptedAt):null);
  const resolved=coverageResolution(p,'root_takeover',req.actor.id,note,at);
  const change={$set:{status:'root_in_progress',specialistId:'',managedBy:rootEmail,...resolved,
    fulfilmentMode:'root',updatedAt:at,milestones:updatedMilestones(p,{'Specialist assignment':'complete'},at),
    ...(preserved?{acceptedAssignment:preserved,assignmentFeeProjectionPending:true}:{})},$unset:{assignmentOffer:''},
   ...(offered?{$push:{assignmentHistory:{specialistId:offered.specialistId,
    version:offered.version,decision:'withdrawn_by_root',reason:note,at}}}:{})};
  // CAS on status, specialist and offered-version prevents a pending Specialist
  // acceptance from succeeding after Root withdraws the offer.
  const u=await db.projects.findOneAndUpdate({
   id:p.id,status:p.status,paymentStatus:p.paymentStatus,
   assignmentVersion:Object.hasOwn(p,'assignmentVersion')?p.assignmentVersion:{$exists:false},
   ...previousSpecialistFilter,...offerFilter,specialistCoverageRequest:exactField(p,'specialistCoverageRequest')},
   change,{returnDocument:'after'});
  if(!u)return res.status(409).json({error:'The case changed while Root took responsibility.'});
  // Reassignment immediately releases the former Specialist's reserved capacity.
  if(before)await syncSpecialistCapacity(ctx,before);
  if(u.specialistCoverageRequest?.noticePending)await ensureCoverageNotice(ctx,u);
  // Fee projection is independently recoverable and must not interrupt Root's
  // takeover of an already accepted business obligation.
  if(preserved)try{await ensureAcceptedFee(ctx,u)}catch{
   console.error('IPS accepted fee reconciliation pending',u.id);
  }
  await db.rootOperations.updateOne({commissionId:p.id},
   {$set:{mode:'root',managedBy:rootEmail,reason:note,priorSpecialistId:before,
      updatedAt:now()}},{upsert:true});
  await audit(req.actor,'root_academic_job_takeover',p.id,{
   reason:note,priorSpecialist:before,
   withdrawnOfferSpecialist:offered?.specialistId||''});
  if(before)await notify(before,'IPS Root Administration has reassigned academic job '+p.id,'assignment');
  if(offered?.specialistId)await notify(offered.specialistId,
   'IPS withdrew the pending Specialist offer for academic job '+p.id+'. No action is required.',
   'assignment_offer');
  await notify(p.studentId,'IPS is directly coordinating your academic work '+p.id,'assignment');
  res.json({commission:publicDocument(await db.projects.findOne({id:p.id})),rootInCharge:true});
 }));
 app.post('/api/operations/:id/outsourcing',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const p=await db.projects.findOne({id:req.params.id});
  if(!p)return res.status(404).json({error:'Academic job not found.'});
  if(!['root_in_progress','ready_for_assignment'].includes(p.status))
   return res.status(409).json({error:'Take responsibility for this case before recording private external fulfilment.'});
  if(p.paymentStatus==='not_collected')return res.status(409).json({error:'A paid commission must pass its payment gate first.'});
  const provider=String(req.body?.provider||'').trim(),
    instructions=String(req.body?.instructions||'').trim();
  if(provider.length<3||provider.length>200||instructions.length<12||instructions.length>3000)
   return res.status(400).json({error:'Enter a meaningful private provider reference and outsourcing brief.'});
  await db.rootOperations.updateOne({commissionId:p.id},
   {$set:{mode:'private_external',managedBy:rootEmail,providerReference:provider,
     privateInstructions:instructions,activationStatus:'draft',
     agreementReference:'',clientDisclosureReference:'',updatedAt:now()}},{upsert:true});
  await db.projects.updateOne({id:p.id},{$set:{fulfilmentMode:'root',managedBy:rootEmail,updatedAt:now()}});
  await audit(req.actor,'root_private_external_fulfilment_recorded',p.id);
  res.json({success:true,rootOnly:true,message:'Root-only external sourcing record saved. IPS remains responsible for review, delivery and client correspondence.'});
 }));
 app.get('/api/operations/:id/outsourcing',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const r=await db.rootOperations.findOne({commissionId:req.params.id});
  res.json({privateFulfilment:r?publicDocument(r):null});
 }));
 // Explicit Root-only authorization: nobody may represent a supplier as cleared
 // until Nyoro attests to an agreement, privacy disclosure and academic integrity.
 app.post('/api/operations/:id/outsourcing/authorize',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const p=await db.projects.findOne({id:req.params.id});
  if(!p)return res.status(404).json({error:'Academic job not found.'});
  if(p.status!=='root_in_progress'||p.paymentStatus==='not_collected')
   return res.status(409).json({error:'Root must own an actually commissioned case first.'});
  const agreementReference=String(req.body?.agreementReference||'').trim(),
   clientDisclosureReference=String(req.body?.clientDisclosureReference||'').trim();
  if(agreementReference.length<12||agreementReference.length>350||
   clientDisclosureReference.length<12||clientDisclosureReference.length>350||
   req.body?.confidentialityChecked!==true||req.body?.academicIntegrityChecked!==true||
   req.body?.minimumNecessaryDataOnly!==true)
   return res.status(400).json({error:'Record agreement, lawful client disclosure and all privacy/integrity checks before supplier approval.'});
  const existing=await db.rootOperations.findOne({commissionId:p.id,
   mode:'private_external',providerReference:{$type:'string'}});
  if(!existing)return res.status(409).json({error:'Record the private outsourcing agreement and supplier first.'});
  await db.rootOperations.updateOne({commissionId:p.id,mode:'private_external'},{
   $set:{activationStatus:'authorized',agreementReference,clientDisclosureReference,
    confidentialityChecked:true,academicIntegrityChecked:true,minimumNecessaryDataOnly:true,
    authorizedBy:rootEmail,authorizedAt:now(),updatedAt:now()}});
  await audit(req.actor,'root_private_supplier_authorized',p.id,{
   agreementRecorded:true,privacyDisclosureRecorded:true});
  res.json({authorized:true,rootOnly:true});
 }));
 // The supplier workroom is separate from all Student, Specialist, manager and
 // employee file trays. Even the file metadata is Root-only.
 app.post('/api/operations/:id/external-files',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const p=await db.projects.findOne({id:req.params.id});
  if(!p)return res.status(404).json({error:'Academic job not found.'});
  if(p.status!=='root_in_progress'||p.paymentStatus==='not_collected')
   return res.status(409).json({error:'Only an active Root-managed commissioned job may have supplier documents.'});
  const arrangement=await db.rootOperations.findOne({commissionId:p.id,mode:'private_external'});
  if(!arrangement)return res.status(409).json({error:'A private supplier workroom must be registered first.'});
  const kind=String(req.body?.kind||'');
  if(!['agreement','instructions','supplier_return','qa_reference'].includes(kind))
   return res.status(400).json({error:'Select a documented private supplier file type.'});
  if(kind==='supplier_return'&&arrangement.activationStatus!=='authorized')
   return res.status(409).json({error:'Supplier work cannot be accepted before confidentiality and agreement authorization.'});
  const checked=quickFile({...req.body,purpose:'reference'});
  if(checked.error)return res.status(400).json({error:checked.error});
  const {filename,mime,buffer}=checked;
  const scanStatus=await verifyScan(res,buffer);
  if(!scanStatus)return;
  const source={id:uid('XF'),commissionId:p.id,kind,filename,mime,
   providerReference:arrangement.providerReference,sha256:crypto.createHash('sha256').update(buffer).digest('hex'),
   fileData:buffer,scanStatus,uploadedBy:rootEmail,createdAt:now(),status:'private',
   createdInMode:'private_external'};
  await db.rootExternalFiles.insertOne(source);
  await audit(req.actor,'root_private_supplier_file_received',p.id,{
   fileId:source.id,kind,sha256:source.sha256});
  res.status(201).json({file:{id:source.id,commissionId:p.id,kind,filename,mime,
   sha256:source.sha256,createdAt:source.createdAt},rootOnly:true});
 }));
 app.get('/api/operations/:id/external-files',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const rows=await db.rootExternalFiles.find({commissionId:req.params.id})
   .sort({createdAt:-1}).limit(250).toArray();
  res.json({files:rows.map(f=>({id:f.id,commissionId:f.commissionId,kind:f.kind,
   filename:f.filename,mime:f.mime,sha256:f.sha256,status:f.status,
   createdAt:f.createdAt,qaFileId:f.qaFileId||''})),rootOnly:true});
 }));
 app.get('/api/operations/external-files/:fileId',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const f=await db.rootExternalFiles.findOne({id:req.params.fileId});
  if(!f)return res.status(404).json({error:'Private supplier file not found.'});
  await audit(req.actor,'root_private_supplier_file_downloaded',f.commissionId,{
   fileId:f.id,sha256:f.sha256});
  res.set('Content-Type',f.mime).set('Content-Disposition','attachment; filename="'+f.filename+'"')
   .set('Cache-Control','private,no-store').set('X-Content-Type-Options','nosniff')
   .set('X-Content-SHA256',f.sha256);
  res.send(Buffer.from(f.fileData?.buffer||f.fileData));
 }));
 app.post('/api/operations/:id/external-files/:fileId/submit-qa',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||p.status!=='root_in_progress'||p.fulfilmentMode!=='root'||
   p.paymentStatus==='not_collected')
   return res.status(409).json({error:'QA handoff requires an actual Root-managed paid commission.'});
  const arrangement=await db.rootOperations.findOne({commissionId:p.id,
   activationStatus:'authorized',mode:'private_external'});
  const source=await db.rootExternalFiles.findOne({id:req.params.fileId,
   commissionId:p.id,kind:'supplier_return',status:'private'});
  if(!arrangement||!source||source.providerReference!==arrangement.providerReference)
   return res.status(409).json({error:'Choose an authorized, unused supplier return from this same private arrangement.'});
  if(!config.sandbox&&source.scanStatus!=='clean')
   return res.status(409).json({error:'Supplier document requires security screening before academic release.'});
  const buffer=Buffer.from(source.fileData?.buffer||source.fileData);
  const sha256=crypto.createHash('sha256').update(buffer).digest('hex');
  if(sha256!==source.sha256)return res.status(409).json({error:'Supplier return checksum mismatch; QA release prohibited.'});
  const file={id:uid('AF'),commissionId:p.id,studentId:p.studentId,specialistId:'',
   filename:source.filename,mime:source.mime,purpose:'deliverable',kind:'academic_submission',
   sha256,fileData:buffer,scanStatus:source.scanStatus||'legacy_unverified',createdAt:now(),uploadedBy:rootEmail,
   revision:p.revisionCount||0,rootSubmission:true,...documentAssignment(p),privateExternalSourceId:source.id};
  await db.files.insertOne(file);
  const updated=await db.projects.findOneAndUpdate({id:p.id,status:'root_in_progress',
   ...assignmentWorkFence(p)},{$set:{pendingFileId:file.id,status:'qa_pending',qaSubmittedAt:file.createdAt,updatedAt:now(),
   qaMode:'root_supervised_exception'}},{returnDocument:'after'});
  if(!updated){
   await db.files.deleteOne({id:file.id});
   return res.status(409).json({error:'The academic job changed while preparing the QA handoff.'});
  }
  await db.rootExternalFiles.updateOne({id:source.id,status:'private'},
   {$set:{status:'sent_to_qa',qaFileId:file.id,qaSentAt:now()}});
  await audit(req.actor,'root_supplier_return_accepted_for_qa',p.id,{
   privateSourceId:source.id,qaFileId:file.id,sha256});
  await notify(rootEmail,'Private Root-sourced academic material awaits governed QA on '+p.id,'quality');
  res.json({success:true,qaPending:true,fileId:file.id,sha256,
   releaseMode:'root_supervised_exception',rootOnly:true});
 }));
 app.post('/api/operations/direct-message/file',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const target=await db.accounts.findOne({id:String(req.body?.recipientId||''),
   verified:true,status:'active',role:{$in:['student','specialist','manager','staff']}});
  if(!target)return res.status(404).json({error:'Choose a verified recipient.'});
  const checked=quickFile({...req.body,purpose:'reference'});
  if(checked.error)return res.status(400).json({error:checked.error});
  const {filename,mime,buffer}=checked;
  const scanStatus=await verifyScan(res,buffer);
  if(!scanStatus)return;
  const f={id:uid('DMF'),toId:target.id,fromId:rootEmail,filename,mime,
   sha256:crypto.createHash('sha256').update(buffer).digest('hex'),
   fileData:buffer,scanStatus,createdAt:now()};
  await db.directFiles.insertOne(f);
  const note={id:uid('DM'),toId:target.id,fromId:rootEmail,fromRole:'root',recipientRole:target.role,
   body:'IPS has shared a private academic document: '+filename,subject:'Secure academic document',
   attachmentId:f.id,createdAt:now()};
  await db.directMessages.insertOne(note);
  await notify(target.id,'IPS sent a private academic document '+filename,'direct_file');
  await audit(req.actor,'root_direct_file_sent',target.id,{fileId:f.id,sha256:f.sha256});
  res.status(201).json({file:{id:f.id,filename,mime,sha256:f.sha256,toId:f.toId,createdAt:f.createdAt}});
 }));
 app.get('/api/operations/direct-file/:id',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','student','specialist','manager','staff']))return;
  const f=await db.directFiles.findOne({id:req.params.id});
  if(!f||req.actor.role!=='root'&&f.toId!==req.actor.id)return deny(res);
  await audit(req.actor,'academic_direct_document_download_authorized',f.id,{sha256:f.sha256});
  res.set('Content-Type',f.mime).set('Content-Disposition','attachment; filename="'+f.filename+'"')
   .set('Cache-Control','private,no-store').set('X-Content-Type-Options','nosniff')
   .set('X-Content-SHA256',f.sha256);
  res.send(Buffer.from(f.fileData?.buffer||f.fileData));
 }));
 app.get('/api/operations/direct-message/:id/thread',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','student','specialist','manager','staff']))return;
  const seed=await db.directMessages.findOne({id:req.params.id});
  if(!seed||req.actor.role!=='root'&&seed.toId!==req.actor.id&&seed.fromId!==req.actor.id)return deny(res);
  const threadId=seed.threadId||seed.id;
  const rows=await db.directMessages.find({$or:[{id:threadId},{threadId}]})
    .sort({createdAt:1}).limit(200).toArray();
  const relevant=rows.filter(m=>req.actor.role==='root'||m.toId===req.actor.id||m.fromId===req.actor.id);
  res.json({messages:relevant.map(publicDocument),threadId});
 }));
 app.post('/api/operations/direct-message/:id/reply',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','student','specialist','manager','staff']))return;
  const seed=await db.directMessages.findOne({id:req.params.id});
  if(!seed)return res.status(404).json({error:'Conversation not found.'});
  if(req.actor.role!=='root'&&seed.toId!==req.actor.id)return deny(res);
  const body=String(req.body?.body||'').trim();
  if(body.length<2||body.length>3500)return res.status(400).json({error:'Write a private reply.'});
  const threadId=seed.threadId||seed.id;
  const recipient=req.actor.role==='root'?(seed.fromId===rootEmail?seed.toId:seed.fromId):rootEmail;
  const m={id:uid('DM'),threadId,fromId:req.actor.id,fromRole:req.actor.role,
    toId:recipient,body,subject:'IPS private message',createdAt:now()};
  await db.directMessages.insertOne(m);
  await notify(recipient,'A new written reply is available in your private IPS inbox','direct_message');
  await audit(req.actor,'academic_direct_message_replied',threadId,{recipient});
  res.status(201).json({message:publicDocument(m)});
 }));
 app.post('/api/operations/direct-message',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const target=await db.accounts.findOne({id:String(req.body?.recipientId||''),
   role:{$in:['student','specialist','manager','staff']},verified:true,status:'active'});
  if(!target)return res.status(404).json({error:'Choose a verified active IPS recipient.'});
  const body=String(req.body?.body||'').trim();
  if(body.length<2||body.length>3500)return res.status(400).json({error:'Write a clear company message.'});
  const item={id:uid('DM'),toId:target.id,fromId:rootEmail,fromRole:'root',
   recipientRole:target.role,body,subject:'Message from IPS',createdAt:now()};
  await db.directMessages.insertOne(item);
  await notify(target.id,'A message from IPS is available in your workspace','direct_message');
  // Email-preferring accounts receive an automatic generic notification through the
  // retryable queue; workspace/Telegram preferences do not trigger unsolicited email.
  await audit(req.actor,'root_direct_academic_message',target.id,{messageId:item.id});
  res.status(201).json({message:publicDocument(item)});
 }));
 app.get('/api/operations/direct-message',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','student','specialist','manager','staff']))return;
  const filter=req.actor.role==='root'?{}:{toId:req.actor.id};
  const rows=await db.directMessages.find(filter).sort({createdAt:-1}).limit(100).toArray();
  res.json({messages:rows.map(publicDocument)});
 }));
}
