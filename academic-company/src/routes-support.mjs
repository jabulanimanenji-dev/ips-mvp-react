import {collectOperatingCapacity} from './operating-capacity.mjs';
import {isIncident,incidentState,openIncident,incidentFence,incidentContainment,incidentDecision} from './security-incident.mjs';
import {deliveryExceptionStates} from './communication-identity.mjs';
import {currentDeliveryAuthority} from './communication-consent.mjs';
import {recoverChallengeDeliveries} from './challenge-delivery.mjs';
// Central IPS communications, support ownership, academic queues and safe automation.
import {publicDocument} from './security.mjs';
import crypto from 'node:crypto';
import {sendPrivateDocument} from './private-document-read.mjs';
import {contextCategories,establishSupportContext,diagnoseSupport,checkStoredDocument,disputedQualityArtifact} from './support-context.mjs';
import {reviewCategories,artifactReview,ordinarySupport,independentSupport,excluded,reviewActor,reviewDepartment,supportFilter,canSeeSupport,reviewFence,priorParticipants,supportView} from './support-review.mjs';
import {reconcileResendDelivery} from './routes-resend-webhook.mjs';
import {caseFilter} from './case-access.mjs';
import {seriousCategory,seriousPending,seriousVisibility} from './public-complaint.mjs';
import {recoverIneligiblePendingOffers,ensureCoverageNotice} from './specialist-continuity.mjs';
import {ensureAcceptedCommission,reconcileUnpaidWithdrawal} from './quote-commission.mjs';
import {ensureAcceptedFee,recoverSpecialistCapacityBatch} from './assignment-recovery.mjs';
import {recoverDepartedWorkforceBatch} from './routes-people-governance.mjs';
import {uncertainDelivery,ensureDeliveryProjection,escalationJob,projectDeliveryOutcome,recoverCommunicationProjections} from './communication-recovery.mjs';
// Preserve the age of the actual business stage across administrative handoffs.
// Historic records use the existing timestamps as a compatibility fallback.
const earlier=(field,fallback,cutoff)=>({$or:[
 {[field]:{$lt:cutoff}}, {[field]:null,[fallback]:{$lt:cutoff}}
]});
export function operationalAgingFilters(at){
 const intake=new Date(at.getTime()-10*60000),day=new Date(at.getTime()-24*3600000);
 const waiting={status:'received',...earlier('scopeReviewRequestedAt','createdAt',intake)};
 return {
  intake:waiting,
  unassigned:{$and:[waiting,{$or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]}]},
  clarification:{status:'clarify',...earlier('scopeReviewedAt','updatedAt',day)},
  qa:{status:'qa_pending',...earlier('qaSubmittedAt','updatedAt',day)},
  clientDecision:{status:'client_delivery',...earlier('deliveryReleasedAt','updatedAt',day)},
  support:{status:'open',updatedAt:{$lt:new Date(at.getTime()-4*3600000)}},
  hold:{status:'on_hold','operationalHold.at':{$lt:day}},
  work:{status:{$in:['ready_for_assignment','specialist_assigned','root_in_progress',
   'correction_requested','student_revision_requested']},updatedAt:{$lt:day}},
  deadline:{status:{$in:['ready_for_assignment','awaiting_specialist_acceptance',
   'specialist_assigned','root_in_progress','correction_requested','student_revision_requested','qa_pending','on_hold']},
   paymentStatus:{$exists:true,$nin:['not_collected',null]},deadline:{$type:'string',$gt:'',$lt:at.toISOString().slice(0,10)}}
 };
}
// Exclude already-notified cases BEFORE the bounded worker batch. Otherwise
// the same first 100 unresolved rows can starve newer operational exceptions.
export function escalationCandidatePipeline(filter,rootEmail,kind,sortField='updatedAt'){
 return [
  {$match:filter},
  {$lookup:{from:'academic_notifications',localField:'id',foreignField:'ref',
   pipeline:[{$match:{accountId:rootEmail,kind}},{$project:{_id:1}},{$limit:1}],as:'existingAlert'}},
  {$match:{'existingAlert.0':{$exists:false}}},
  {$sort:{[sortField]:1,id:1}},{$limit:100},{$project:{existingAlert:0}}
 ];
}
const governanceAlertKinds=['communication_failure','communication_projection_error',
 'intake_escalation','unassigned_enquiry','support_escalation','qa_escalation',
 'workforce_coverage_recovered','workforce_reporting_gap','workforce_recovery_error',
 'capacity_recovery_error','assignment_fee_projection_error','commission_projection_error',
 'withdrawal_projection_error','document_persistence_uncertain','academic_hold_aging',
 'academic_work_aging','academic_clarification_aging','academic_delivery_aging','academic_deadline_missed','allocation_unavailable','specialist_coverage'];
export function registerSupportRoutes(ctx){
 const {app,db,rootEmail,notify,audit,authorize,department,throttle,wrap,now,uid}=ctx;
 const canSee=canSeeSupport;
 const view=(t,a)=>supportView(publicDocument(t),a);
 const tellSupport=(t,to,message)=>notify(to,message,'support',{workspaceOnly:!!t.securityIncident});
 // Preserve actual written allegation and existing conversation with a digest
 // of the captured payload, not a finding of fraud or unlimited retention.
 const fraudPreservation=(id,report,at)=>{
  const transcript=report.replies.map(r=>({actorId:r.actorId,role:r.role,message:r.message,at:r.at}));
  // Original transcript remains on the same append-only case. Bind its
  // captured prefix by digest, retaining the original and escalation texts
  // without duplicating an arbitrarily large historical conversation.
  const payload={supportId:id,subject:report.subject,originalReport:transcript[0],lastCapturedReport:transcript.at(-1),capturedReplyCount:transcript.length,
   transcriptSha256:crypto.createHash('sha256').update(JSON.stringify(transcript)).digest('hex'),
   ...(report.supportContext?{linkedRecord:report.supportContext}:{}),...(report.financeReferral?{financeReferral:report.financeReferral}:{})};
  return {id:uid('IPS-EVID'),at,payload,sha256:crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex'),finding:'not_determined'};};
 const artifactExclusions=async (context,category)=>{
  const record=await db.projects.findOne({id:context.reference});
  const auditRows=await db.audit.find({ref:context.reference,action:{$in:['academic_qa_approve','academic_qa_return_for_correction']},'details.reviewedFileId':context.fileId},{projection:{actorId:1,_id:0}}).toArray();
  const file=category==='authorship_dispute'?await db.files.findOne({id:context.fileId,commissionId:context.reference}):null;
  const authorshipParticipants=category==='authorship_dispute'?[record?.deliveryOwnerId,record?.qaOwnerId,file?.uploadedBy,file?.specialistId]:[];
  return [...new Set([context.filedQaReviewer,record?.specialistId,...authorshipParticipants,...auditRows.map(r=>r.actorId)].filter(Boolean))];
 };
 // Accountable Finance can preserve a suspected billing issue for independent
 // Governance. This never changes the original billing record or contacts the Client.
 app.post('/api/finance/disputes/:id/fraud-referral',wrap(async(req,res)=>{
  if(!authorize(req,res,['manager']))return;
  const a=req.actor;
  if(a.department!=='finance'||req.rootOperatorId)return res.status(403).json({error:'Only the accountable Finance manager may refer a billing concern.'});
  const message=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  if(req.body?.preserveAndRefer!==true||message.length<25||message.length>2000)
   return res.status(400).json({error:'Document the observed concern and confirm it is a referral, not a finding of fraud.'});
  const dispute=await db.billingDisputes.findOne({id:req.params.id,status:'reviewing',assignedTo:a.id});
  if(!dispute)return res.status(403).json({error:'Only a billing concern currently under your review can be referred.'});
  const bill=await db.billing.findOne({commissionId:dispute.commissionId,studentId:dispute.studentId});
  if(!bill)return res.status(409).json({error:'The accepted billing record must be available to preserve exact evidence.'});
  const at=now(),key=crypto.createHash('sha256').update('ips-finance-fraud:'+dispute.id).digest('hex');
  const id='IPS-S-'+key.slice(0,18).toUpperCase(), _id='finance-referral:'+key;
  const financeReferral={disputeId:dispute.id,commissionId:dispute.commissionId,billingRecordId:bill.id,
   currency:bill.currency,amountMinor:bill.amountMinor,billingStatus:bill.state,paymentStatus:bill.paymentStatus,
   receiptIssued:bill.receiptIssued===true,invoiceNumber:bill.invoiceNumber||null,reviewerAtFiling:a.id,filedAt:at};
  const item={id,ownerId:a.id,ownerRole:a.role,subject:'Confidential Finance referral',category:'suspected_fraud',financeReferral,
   independentReview:{category:'suspected_fraud',requestedBy:a.id,requestedAt:at,excludedActorIds:[a.id]},
   status:'open',priority:'high',assignedTo:'',createdAt:at,updatedAt:at,replies:[{actorId:a.id,role:a.role,message,at}]};
  item.fraudPreservation=fraudPreservation(id,item,at);
  let added=false;
  try{const saved=await db.support.updateOne({_id},{$setOnInsert:item},{upsert:true});added=saved.upsertedCount===1}
  catch(err){if(err?.code!==11000)throw err}
  if(!added){
   const existing=await db.support.findOne({_id});
   if(existing?.ownerId===a.id&&existing.replies?.[0]?.message===message)
    return res.json({ticket:view(existing,a),duplicate:true,noSettlementAvailable:true});
   return res.status(409).json({error:'An independent referral is already on record. Do not duplicate the investigation.'});
  }
  await audit(a,'academic_finance_fraud_referred',id,{disputeId:dispute.id,sha256:item.fraudPreservation.sha256});
  await notify(rootEmail,'A confidential Finance referral awaits independent Governance allocation: '+id,'support');
  res.status(201).json({ticket:view(item,a),duplicate:false,noSettlementAvailable:true});
 }));
 app.post('/api/support',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','staff','manager']))return;
  const category=String(req.body?.category||'academic_service');
  if(!['academic_service',...contextCategories,...reviewCategories].includes(category))return res.status(400).json({error:'Choose a supported academic support or complaint category.'});
  const restricted=reviewCategories.includes(category);
  if(!restricted&&['staff','manager'].includes(req.actor.role))return res.status(403).json({error:'Employee reports require the confidential complaint route.'});
  const subject=String(req.body?.subject||'').trim(),message=String(req.body?.message||'').trim();
  if(subject.length<5||subject.length>180||message.length<15||message.length>5000)
   return res.status(400).json({error:'Explain the academic-service issue with a clear subject and written message.'});
  const supportContext=await establishSupportContext(db,category,req.body,req.actor);
  if(supportContext===false)return res.status(403).json({error:'Use a valid reference belonging to your verified academic account. For download assistance include the exact document reference.'});
  const initialExclusions=artifactReview(category)?await artifactExclusions(supportContext,category):[];
  const item={id:uid('IPS-S'),ownerId:req.actor.id,ownerRole:req.actor.role,
   ...(supportContext?{supportContext}:{}),
   subject,category,
   ...(restricted?{independentReview:{category,requestedBy:req.actor.id,requestedAt:now(),excludedActorIds:initialExclusions}}:{}),
   status:'open',priority:restricted?'high':'normal',assignedTo:'',createdAt:now(),updatedAt:now(),
   replies:[{actorId:req.actor.id,role:req.actor.role,message,at:now()}]};
  if(isIncident(category))item.securityIncident=openIncident(item,item.createdAt);
  if(category==='suspected_fraud')item.fraudPreservation=fraudPreservation(item.id,item,now());
  await db.support.insertOne(item);
  await tellSupport(item,rootEmail,(restricted?'Confidential complaint requires independent allocation: ':'New IPS Academic Services support request ')+item.id);
  await audit(req.actor,'academic_support_opened',item.id);
  res.status(201).json({ticket:view(item,req.actor)});
 }));
 app.get('/api/support',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const a=req.actor;
  res.json({tickets:(await db.support.find(supportFilter(a)).sort({updatedAt:-1}).limit(100).toArray()).map(t=>view(t,a))});
 }));
 // Inbox and departmental queues can reference an older case outside the
 // bounded recent list. Use exactly the same private visibility predicate.
 app.get('/api/support/:id',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const a=req.actor,t=await db.support.findOne({$and:[{id:req.params.id},supportFilter(a)]});
  if(!t)return res.status(404).json({error:'This support conversation is not available in your authorized records.'});
  res.json({ticket:view(t,a)});
 }));
 // Independent QA must inspect the exact disputed release even when the
 // original commission is completed. This narrow grant does not reopen a
 // commission or authorize access to any other academic documents.
 app.get('/api/support/:id/review-document',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const t=await db.support.findOne({id:req.params.id}),a=req.actor;
  if(!t||t.status!=='open'||!artifactReview(t.independentReview?.category)||!reviewActor(a,t))
   return res.status(403).json({error:'Only the assigned independent reviewer may inspect this disputed release.'});
  const c=t.supportContext;
  const record=await db.projects.findOne({id:c.reference});
  const file=await disputedQualityArtifact(db,t,record);
  if(!file||await checkStoredDocument(ctx.documentBucket,file)!=='verified')
   return res.status(503).json({error:'The exact disputed document failed private integrity or storage verification. Escalate recovery before determining the dispute.'});
  const current=await db.support.findOne({id:t.id,status:'open',assignedTo:a.id,'independentReview.category':t.independentReview.category,'independentReview.excludedActorIds':{$ne:a.id}});
  if(!current)return res.status(403).json({error:'Your independent review responsibility changed.'});
  await audit(a,'academic_disputed_release_download_authorized',t.id,{commissionId:record.id,fileId:file.id,sha256:file.sha256});
  res.setHeader('Cache-Control','private,no-store');res.setHeader('Content-Type',file.mime);
  res.setHeader('Content-Disposition','attachment; filename="'+file.filename.replace(/[^A-Za-z0-9_.-]/g,'_')+'"');
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Content-SHA256',file.sha256);
  sendPrivateDocument(res,ctx.documentBucket,file);
 }));
 // A linked support diagnosis is performed against the real reporting account,
 // its current case permissions and the actual private storage, never the
 // broader permissions of an employee acting as support.
 app.post('/api/support/:id/diagnose',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const t=await db.support.findOne({id:req.params.id}),a=req.actor;
  if(!t||!canSee(a,t))return res.status(403).json({error:'This support case is not available to you.'});
  const allowed=a.id===t.ownerId||(t.independentReview?reviewActor(a,t):a.role==='root'||t.assignedTo===a.id&&['staff','manager'].includes(a.role)&&a.department==='client_relations');
  if(!allowed)return res.status(403).json({error:'Only the reporting account or accountable support reviewer may diagnose the linked record.'});
  if(t.status!=='open'||!t.supportContext)return res.status(409).json({error:'Open a linked support case before checking its current condition.'});
  if(await throttle.limited(req,'academic-support-diagnosis',20))return res.status(429).json({error:'Please wait before repeating the private diagnostic check.'});
  const diagnosis=await diagnoseSupport(ctx,t),at=now(),entry={...diagnosis,at,by:a.id};
  const changed=await db.support.findOneAndUpdate({id:t.id,status:'open',updatedAt:t.updatedAt,...reviewFence(t)},
   {$set:{latestDiagnosis:entry,updatedAt:at},$push:{diagnosisHistory:entry}},{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The support case changed during checking. Refresh before continuing.'});
  await audit(a,'academic_support_record_diagnosed',t.id,{reference:t.supportContext.reference,code:entry.code});
  if(['document_integrity_mismatch','document_storage_unavailable','document_integrity_unconfirmed','quotation_review_overdue','assignment_no_longer_current'].includes(entry.code)&&t.latestDiagnosis?.code!==entry.code)
   await notify(rootEmail,'Linked academic support requires accountable follow-up: '+t.id,'support');
  res.json({ticket:view(changed,a),diagnosis:entry,accessChanged:false,contractChanged:false});
 }));
 // A support reply never silently changes accountable ownership. Explicitly claim,
 // hand off or revoke responsibility with a traceable assignment history.
 app.post('/api/support/:id/claim',wrap(async(req,res)=>{
  if(!department(req,res,['client_relations']))return;
  const at=now();
  const t=await db.support.findOneAndUpdate({id:req.params.id,status:'open',...ordinarySupport,
   $or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]},
   {$set:{assignedTo:req.actor.id,assignedAt:at,updatedAt:at},
    $push:{ownershipHistory:{to:req.actor.id,by:req.actor.id,reason:'Responsibility claimed',at}}},
   {returnDocument:'after'});
  if(!t)return res.status(409).json({error:'This support case is closed or another employee already owns it.'});
  await audit(req.actor,'academic_support_claimed',t.id);
  await notify(t.ownerId,'An IPS representative is now responsible for support case '+t.id,'support');
  res.json({ticket:view(t,req.actor)});
 }));
 app.post('/api/support/:id/assign',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='client_relations')
   return res.status(403).json({error:'Only Client Relations management can transfer support responsibility.'});
  const optionalReason=String(req.body?.reason||'').trim();
  if(optionalReason&&(optionalReason.length<12||optionalReason.length>900))
   return res.status(400).json({error:'Optional handoff note must contain 12–900 characters.'});
  const current=await db.support.findOne({id:req.params.id,status:'open'});
  if(!current)return res.status(409).json({error:'Only open support cases can be transferred.'});
  const restricted=!!current.independentReview,targetId=String(req.body?.assigneeId||'');
  let extraExclusions=[];
  if(restricted){
   if(req.actor.role!=='root')return res.status(403).json({error:'Only Root may allocate a confidential independent review.'});
   if(optionalReason.length<20||req.body?.conflictChecked!==true)
    return res.status(400).json({error:'Document the independent reviewer selection and confirm the conflict-of-interest check.'});
   const implicated=String(req.body?.implicatedActorId||'').trim();
   if(implicated){
    if(implicated!==rootEmail&&!await db.accounts.findOne({id:implicated},{projection:{id:1}}))
     return res.status(400).json({error:'The identified implicated account reference is not recognized.'});
    extraExclusions=[implicated];
   }
   if((current.financeReferral||current.securityIncident)&&targetId===rootEmail)
    return res.status(403).json({error:'This confidential case requires a separate Governance manager.'});
   if(targetId===current.ownerId||excluded(current,targetId)||extraExclusions.includes(targetId))
    return res.status(403).json({error:'The complainant or an implicated participant cannot investigate this complaint.'});
  }
  const target=restricted&&targetId===rootEmail?{id:rootEmail}:await db.accounts.findOne({id:targetId,
   verified:true,status:'active',department:restricted?reviewDepartment(current):'client_relations',
   role:restricted?'manager':{$in:['manager','staff']}});
  if(!target)return res.status(400).json({error:restricted?'Choose an active independent manager in the responsible review department or unimplicated Root.':'Choose an active Client Relations employee.'});
  if(current.assignedTo===target.id&&!extraExclusions.length)return res.json({ticket:view(current,req.actor),alreadyAssigned:true});
  const reason=optionalReason||(current.assignedTo?
   'Manager transferred responsibility to the selected Client Relations employee.':
   'Manager assigned an available Client Relations employee.');
  const at=now();
  const t=await db.support.findOneAndUpdate({id:current.id,status:'open',updatedAt:current.updatedAt,
   ...(restricted?{...independentSupport,'independentReview.excludedActorIds':{$ne:target.id}}:ordinarySupport),
   ...(current.assignedTo?{assignedTo:current.assignedTo}:
    {$or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]})},
   {$set:{assignedTo:target.id,assignedAt:at,updatedAt:at,...(restricted?{'independentReview.assignmentReason':reason}:{})},
    ...(extraExclusions.length?{$addToSet:{'independentReview.excludedActorIds':{$each:extraExclusions}}}:{}),
    $push:{ownershipHistory:{from:current.assignedTo||'',to:target.id,
     by:req.actor.id,reason,at}}},{returnDocument:'after'});
  if(!t)return res.status(409).json({error:'Support ownership changed; reload before transferring.'});
  await audit(req.actor,'academic_support_reassigned',t.id,{from:current.assignedTo||'',to:target.id,reason});
  await tellSupport(t,target.id,'IPS assigned support case '+t.id+' to you');
  res.json({ticket:view(t,req.actor)});
 }));
 // Escalation keeps the exact record and history; the previous handling team
 // loses both mutation authority and access to the confidential investigation.
 app.post('/api/support/:id/escalate',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const t=await db.support.findOne({id:req.params.id});
  if(!t)return res.status(404).json({error:'Support case not found.'});
  if(req.actor.id!==t.ownerId&&req.actor.role!=='root'&&!(req.actor.role==='manager'&&req.actor.department==='client_relations'&&t.assignedTo===req.actor.id))
   return res.status(403).json({error:'Only the case owner or accountable management can request an independent review.'});
  if(t.independentReview)return res.status(409).json({error:'This case already has confidential independent review.'});
  const category=String(req.body?.category||'higher_level_review'),reason=String(req.body?.reason||'').trim();
  if(!reviewCategories.includes(category)||artifactReview(category)||reason.length<20||reason.length>2000)
   return res.status(400).json({error:'Choose a complaint category and explain the need for independent review.'});
  const at=now(),previous=t.assignedTo||'',participants=priorParticipants(t);
  const escalationReply={actorId:req.actor.id,role:req.actor.role,message:'Independent review requested: '+reason,at};
  const preservation=category==='suspected_fraud'?fraudPreservation(t.id,{...t,replies:[...t.replies,escalationReply]},at):null;
  const securityIncident=isIncident(category)?openIncident({...t,replies:[...t.replies,escalationReply]},at):null;
  const updated=await db.support.findOneAndUpdate({id:t.id,...ordinarySupport,status:t.status,updatedAt:t.updatedAt},
   {$set:{status:'open',priority:'high',assignedTo:'',assignedAt:null,updatedAt:at,
    independentReview:{category,requestedBy:req.actor.id,requestedAt:at,excludedActorIds:participants},...(preservation?{fraudPreservation:preservation}:{}),...(securityIncident?{securityIncident}:{})},
    $unset:{closedBy:'',closedAt:''},
    $push:{ownershipHistory:{from:previous,to:'',by:req.actor.id,reason:'Confidential independent review',at},
     escalationHistory:{category,by:req.actor.id,reason,at,priorStatus:t.status,priorClosedAt:t.closedAt||null,priorClosedBy:t.closedBy||''},
     replies:escalationReply}},
   {returnDocument:'after'});
  if(!updated)return res.status(409).json({error:'The support case changed during escalation. Refresh before retrying.'});
  await audit(req.actor,'academic_support_independent_review_requested',t.id,{category});
  await tellSupport(updated,rootEmail,'Confidential independent review requires allocation: '+t.id);
  if(req.actor.id!==t.ownerId)await tellSupport(updated,t.ownerId,'Your support case '+t.id+' has moved to independent review.');
  res.json({ticket:view(updated,req.actor)});
 }));
 app.post('/api/support/:id/incident-containment',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const t=await db.support.findOne({id:req.params.id}),a=req.actor;
  if(!t?.securityIncident||!reviewActor(a,t))
   return res.status(403).json({error:'Only the assigned, unimplicated Governance reviewer may record containment.'});
  if(t.status!=='open'||incidentState(t)!=='reported')
   return res.status(409).json({error:'This report is closed or its current containment step is already recorded.'});
  const evidence=incidentContainment(t.independentReview.category,req.body);
  if(!evidence)return res.status(400).json({error:'Confirm the case-specific protective action and preserve a private evidence note without secrets or file contents.'});
  const at=now();
  const saved=await db.support.findOneAndUpdate({id:t.id,status:'open',...reviewFence(t),...incidentFence(t),
   'independentReview.excludedActorIds':{$ne:a.id}},
   {$set:{'securityIncident.status':'containment_recorded',updatedAt:at},
    $push:{'securityIncident.trail':{kind:'containment_recorded',by:a.id,at,...evidence}}},{returnDocument:'after'});
  if(!saved)return res.status(409).json({error:'Responsibility or containment changed; refresh the case.'});
  await audit(a,'academic_security_containment_recorded',t.id,{action:evidence.action});
  res.json({ticket:view(saved,a),externalNoticeSent:false});
 }));
 app.post('/api/support/:id/reply',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const t=await db.support.findOne({id:req.params.id});if(!t)return res.status(404).json({error:'Support case does not exist.'});
  if(!canSee(req.actor,t))return res.status(403).json({error:'You cannot read or respond to this case.'});
  const message=String(req.body?.message||'').trim();
  if(message.length<2||message.length>3500)return res.status(400).json({error:'Write a helpful private reply.'});
  if(t.status==='closed')return res.status(409).json({error:'The case is closed; request reopening through IPS.'});
  const employee=['manager','staff'].includes(req.actor.role)&&req.actor.id!==t.ownerId;
  if(t.independentReview&&req.actor.id!==t.ownerId&&!reviewActor(req.actor,t))
   return res.status(403).json({error:'Only the independently assigned, unimplicated reviewer may respond.'});
  const incidentReply=t.securityIncident&&req.actor.id!==t.ownerId;
  if(incidentReply&&incidentState(t)!=='containment_recorded')
   return res.status(409).json({error:'Record containment before sending a reply in this case.'});
  if(employee&&t.assignedTo&&t.assignedTo!==req.actor.id)
   return res.status(409).json({error:'This support case belongs to another employee. Ask an authorized manager to transfer it.'});
  let assumed=false;
  if(employee&&!t.assignedTo&&!t.independentReview){
   // A legitimate first response claims an unassigned case atomically.
   // Do not make a Student wait for a second form or separate Claim button.
   const at=now();
   const claimed=await db.support.findOneAndUpdate({id:t.id,status:'open',...ordinarySupport,
    $or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]},
    {$set:{assignedTo:req.actor.id,assignedAt:at,updatedAt:at},
     $push:{ownershipHistory:{to:req.actor.id,by:req.actor.id,
      reason:'Responsible employee accepted the case while replying',at}}},
    {returnDocument:'after'});
   if(!claimed)return res.status(409).json({
    error:'Another IPS employee took responsibility or the case has closed. Refresh to continue.'});
   assumed=true;
  }
  const at=now();
  const update={$push:{replies:{actorId:req.actor.id,role:req.actor.role,message,at}},
    $set:{updatedAt:at}};
  const written=await db.support.updateOne({id:t.id,status:'open',...reviewFence(t),
   ...(incidentReply?incidentFence(t):{}),
   ...(employee?{assignedTo:req.actor.id}:{})},update);
  if(!written.matchedCount)return res.status(409).json({
   error:'The support case changed or closed before your reply. Refresh the case.'});
  if(assumed)await audit(req.actor,'academic_support_claimed',t.id,{
   mode:'automatic_on_first_reply'});
  await tellSupport(t,req.actor.id===t.ownerId?t.assignedTo||rootEmail:t.ownerId,
   'Confidential academic support response on '+t.id);
  await audit(req.actor,'academic_support_replied',t.id);
  res.json({success:true,claimedAutomatically:assumed});
 }));
 app.post('/api/support/:id/resolve',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const t=await db.support.findOne({id:req.params.id});if(!t)return res.status(404).json({error:'Support case not found.'});
  if(!canSee(req.actor,t))return res.status(403).json({error:'You cannot resolve this case.'});
  const restricted=!!t.independentReview,outcome=String(req.body?.outcome||'').trim();
  if(restricted&&!reviewActor(req.actor,t))return res.status(403).json({error:'Only the unimplicated assigned investigator may conclude this review.'});
  let decision;
  if(t.securityIncident){
   if(t.status!=='open'||incidentState(t)!=='containment_recorded')
    return res.status(409).json({error:'Record case containment before deciding the incident.'});
   decision=incidentDecision(req.body);
   if(!decision)return res.status(400).json({error:'Record a supported finding, notification decision and private rationale. No external notice will be sent.'});
  }
  if(restricted&&artifactReview(t.independentReview.category)&&(
   req.body?.artifactReviewed!==true||req.body?.reviewedFileId!==t.supportContext.fileId||
   req.body?.reviewedFileSha256!==t.supportContext.filedFileSha256||
   !await db.audit.findOne({actorId:req.actor.id,action:'academic_disputed_release_download_authorized',ref:t.id,'details.fileId':t.supportContext.fileId})))
   return res.status(409).json({error:'Retrieve the exact disputed release and explicitly confirm your review of that recorded artifact before determining the independent outcome.'});
  const judgmentDisposition=String(req.body?.judgmentDisposition||'');
  if(t.supportContext?.disputeMode==='qa_judgment'&&!['uphold','refer_for_fresh_review','insufficient_evidence'].includes(judgmentDisposition))
   return res.status(400).json({error:'Record whether the original QA judgment is upheld, needs fresh QA, or lacks sufficient evidence. This does not release or amend academic work.'});
  const authorshipDisposition=String(req.body?.authorshipDisposition||'');
  if(t.independentReview?.category==='authorship_dispute'&&
   !['attribution_concern_documented','attribution_concern_not_supported','insufficient_evidence'].includes(authorshipDisposition))
   return res.status(400).json({error:'Record an evidence-based attribution outcome. This does not change author names or the original work.'});
  const fraudDisposition=String(req.body?.fraudDisposition||'');
  if(t.financeReferral&&(!['insufficient_evidence','further_investigation_required','no_supporting_evidence'].includes(fraudDisposition)||
   req.body?.reviewedFinanceEvidenceSha256!==t.fraudPreservation?.sha256||req.body?.financeEvidenceReviewed!==true))
   return res.status(400).json({error:'Confirm review of the preserved Finance evidence and record an independent disposition.'});
  if(restricted&&(outcome.length<20||outcome.length>3500))return res.status(400).json({error:'Record a reasoned investigation outcome and next steps before closure.'});
  if(['manager','staff'].includes(req.actor.role)&&t.assignedTo!==req.actor.id)
   return res.status(403).json({error:'Only the responsible employee may resolve this support case.'});
  const at=now(),update={$set:{status:'closed',closedBy:req.actor.id,closedAt:at,updatedAt:at}};
  if(restricted)update.$push={reviewOutcomes:{by:req.actor.id,at,outcome,...(t.financeReferral?{fraudDisposition,reviewedFinanceEvidenceSha256:t.fraudPreservation.sha256}:{}),...(artifactReview(t.independentReview.category)?{reviewedFileId:t.supportContext.fileId,reviewedFileSha256:t.supportContext.filedFileSha256,reviewerConfirmed:true,...(t.supportContext.disputeMode==='qa_judgment'?{judgmentDisposition}:{}),...(t.independentReview.category==='authorship_dispute'?{authorshipDisposition}:{})}:{})},replies:{actorId:req.actor.id,role:req.actor.role,message:'Independent review outcome: '+outcome,at}};
  if(decision){
   update.$set['securityIncident.status']=decision.notice==='referred_to_authorized_owner'?'notice_review_pending':'review_recorded';
   update.$push['securityIncident.trail']={kind:'review_recorded',by:req.actor.id,at,...decision};
  }
  const p=await db.support.findOneAndUpdate({id:t.id,status:'open',...reviewFence(t),
   ...(decision?{...incidentFence(t),'independentReview.excludedActorIds':{$ne:req.actor.id}}:{}),
   ...(['manager','staff'].includes(req.actor.role)?{assignedTo:req.actor.id}:{})},
   update,{returnDocument:'after'});
  if(!p)return res.status(409).json({error:'Support case already closed.'});
  await audit(req.actor,'academic_support_resolved',t.id);
  if(decision)await audit(req.actor,'academic_security_review_recorded',t.id,{result:decision.result,notice:decision.notice});
  if(decision?.notice==='referred_to_authorized_owner')await tellSupport(t,rootEmail,'A notification decision requires authorized Root review: '+t.id);
  if(restricted)await tellSupport(t,t.ownerId,'Independent review outcome recorded for '+t.id);
  if(t.supportContext?.disputeMode==='qa_judgment'&&judgmentDisposition==='refer_for_fresh_review')await notify(rootEmail,'Independent QA recommended fresh authorized review of case '+t.id+'. Original judgment and release restrictions remain intact.','quality');
  res.json({success:true,ticket:view(p,req.actor)});
 }));
 app.post('/api/support/:id/incident-notice-review',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const t=await db.support.findOne({id:req.params.id}),a=req.actor;
  if(!t?.securityIncident||t.ownerId===a.id||excluded(t,a.id))return res.status(403).json({error:'Only unimplicated Root may record the referred notification decision.'});
  if(t.status!=='closed'||incidentState(t)!=='notice_review_pending')
   return res.status(409).json({error:'There is no pending notification review for this case.'});
  const finding=req.body?.finding,note=typeof req.body?.note==='string'?req.body.note.trim():'';
  if(!['no_notice_determined','separate_authorized_action_required'].includes(finding)||note.length<24||note.length>1800)
   return res.status(400).json({error:'Record an authorized decision and private rationale. Any external action stays outside this workflow.'});
  const at=now(),saved=await db.support.findOneAndUpdate({id:t.id,status:'closed',closedAt:t.closedAt,...incidentFence(t),
   'independentReview.excludedActorIds':{$ne:a.id}},
   {$set:{'securityIncident.status':'notice_decided',updatedAt:at},
    $push:{'securityIncident.trail':{kind:'notice_review_recorded',by:a.id,at,result:finding,note}}},{returnDocument:'after'});
  if(!saved)return res.status(409).json({error:'The notification review changed; refresh the case.'});
  await audit(a,'academic_security_notice_decision_recorded',t.id,{finding});
  res.json({ticket:view(saved,a),externalNoticeSent:false});
 }));
 // Reopening is a continuation of the original case, not a disconnected new
 // ticket. Owners, Root and Client Relations management may reopen in writing.
 // Reuse the same reference and preserve replies, closure and ownership history.
 app.post('/api/support/:id/reopen',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const t=await db.support.findOne({id:req.params.id});
  if(!t)return res.status(404).json({error:'Support case not found.'});
  const permitted=req.actor.role==='root'||req.actor.id===t.ownerId||
   (t.independentReview?reviewActor(req.actor,t):req.actor.role==='manager'&&req.actor.department==='client_relations');
  if(!permitted)return res.status(403).json({error:'This support case is not yours to reopen.'});
  const message=String(req.body?.reason||'').trim();
  if(message.length<12||message.length>2000)return res.status(400).json({
   error:'Briefly explain why the support case needs additional attention (12–2,000 characters).'});
  if(t.status!=='closed')return res.status(409).json({error:'The support case is already open.'});
  if(incidentState(t)==='notice_review_pending')return res.status(409).json({error:'The referred notification decision must be recorded before reopening.'});
  const at=now();
  const restricted=!!t.independentReview;
  const stillActive=t.assignedTo&&!excluded(t,t.assignedTo)?(restricted&&t.assignedTo===rootEmail?{id:rootEmail}:await db.accounts.findOne({
   id:t.assignedTo,role:restricted?'manager':{$in:['manager','staff']},department:restricted?reviewDepartment(t):'client_relations',
   verified:true,status:'active'},{projection:{id:1}})):null;
  const nextOwner=stillActive?t.assignedTo:'';
  const prevClosed=t.closedAt;
  const updated=await db.support.findOneAndUpdate({id:t.id,status:'closed',
   closedAt:prevClosed,...reviewFence(t),...(t.securityIncident?incidentFence(t):{})},{$set:{status:'open',assignedTo:nextOwner,updatedAt:at,
    reopenedAt:at,...(t.securityIncident?{'securityIncident.status':'reported'}:{})},$unset:{closedAt:'',closedBy:''},$inc:{reopenCount:1},
    $push:{...(t.securityIncident?{'securityIncident.trail':{kind:'reopened',at,by:req.actor.id}}:{}),
      replies:{actorId:req.actor.id,role:req.actor.role,message:'Reopening request: '+message,at},
      reopeningHistory:{by:req.actor.id,role:req.actor.role,at,
       reason:message,priorClosedAt:prevClosed||null,priorAssignee:t.assignedTo||''}}},
   {returnDocument:'after'});
  if(!updated)return res.status(409).json({
   error:'This support case was already reopened. Refresh to see the latest status.'});
  await audit(req.actor,'academic_support_reopened',t.id,{assignedTo:nextOwner||''});
  await tellSupport(t,nextOwner||rootEmail,
   'Academic support case '+t.id+' has been reopened and requires review.');
  if(req.actor.id!==t.ownerId)await tellSupport(t,t.ownerId,
   'IPS has reopened your support case '+t.id+'.');
  res.json({ticket:view(updated,req.actor),reopened:true});
 }));
 app.get('/api/notifications',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  res.json({notifications:(await db.notifications.find({accountId:req.actor.id})
   .sort({createdAt:-1}).limit(60).toArray()).map(publicDocument)});
 }));
 app.post('/api/notifications/:id/read',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const p=await db.notifications.updateOne({id:req.params.id,accountId:req.actor.id},{$set:{read:true}});
  if(!p.matchedCount)return res.status(404).json({error:'Notification not found.'});
  res.json({success:true});
 }));
 // Capacity indicators are isolated from the basic Reports request.
 app.get('/api/administration/report-capacity',wrap(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!authorize(req,res,['root']))return;
  const requested=req.query.days??'30';
  if(typeof requested!=='string'||!['7','30','90'].includes(requested))
   return res.status(400).json({error:'Choose a report period of 7, 30 or 90 days.'});
  res.json(await collectOperatingCapacity(db,now(),Number(requested)));
 }));
 // Reports contain only aggregate counts, never case names, identities or messages.
 app.get('/api/administration/reports',wrap(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!authorize(req,res,['root']))return;
  const requested=req.query.days??'30';
  if(typeof requested!=='string'||!['7','30','90'].includes(requested))
   return res.status(400).json({error:'Choose a report period of 7, 30 or 90 days.'});
  const days=Number(requested),asOf=now(),since=new Date(asOf.getTime()-days*86400000);
  const aging=operationalAgingFilters(asOf);
  const [intakeTotal,intakeOverdue,deliveryTotal,allocationWaiting,deliveryOverdue,
   qualityTotal,qualityOverdue,studentTotal,studentOverdue,supportTotal,supportOverdue,
   communicationsAttention,completedInPeriod,completedWithoutDate]=await Promise.all([
   db.quotes.countDocuments({status:'received'}),db.quotes.countDocuments(aging.intake),
   db.projects.countDocuments({status:{$in:['ready_for_assignment','awaiting_specialist_acceptance',
    'specialist_assigned','root_in_progress','correction_requested','student_revision_requested','on_hold']}}),
   db.projects.countDocuments({status:'ready_for_assignment'}),db.projects.countDocuments(aging.deadline),
   db.projects.countDocuments({status:'qa_pending'}),db.projects.countDocuments(aging.qa),
   db.projects.countDocuments({status:'client_delivery'}),db.projects.countDocuments(aging.clientDecision),
   db.support.countDocuments({status:'open'}),db.support.countDocuments(aging.support),
   db.notificationDeliveries.countDocuments({status:{$in:deliveryExceptionStates}}),
   db.projects.countDocuments({status:'completed',rootEvaluationDecision:{$ne:true},milestones:{$elemMatch:{
    name:'Secure final delivery',status:'complete',at:{$gte:since,$lte:asOf}}}}),
   db.projects.countDocuments({status:'completed',rootEvaluationDecision:{$ne:true},milestones:{$not:{$elemMatch:{
    name:'Secure final delivery',status:'complete',at:{$type:'date'}}}}})
  ]);
  res.json({asOf,since,days,completedInPeriod,completedWithoutDate,
   intake:{total:intakeTotal,overdue:intakeOverdue},
   delivery:{total:deliveryTotal,waitingAssignment:allocationWaiting,overdue:deliveryOverdue},
   quality:{total:qualityTotal,overdue:qualityOverdue},
   studentDecision:{total:studentTotal,overdue:studentOverdue},
   support:{total:supportTotal,overdue:supportOverdue},communications:{deliveryExceptions:communicationsAttention}});
 }));
 app.get('/api/administration/queues',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const a=req.actor,root=a.role==='root',dept=a.department||'';
  const queues=[],at=now(),aging=operationalAgingFilters(at);
  const overdueSince=(date,hours)=>!!date&&new Date(date).getTime()<at.getTime()-hours*3600000;
  if(root||dept==='client_relations'){
   const ownership=a.role==='staff'?{$or:[{assignedTo:a.id},{assignedTo:''},
     {assignedTo:null},{assignedTo:{$exists:false}}]}:{};
   const cases=await db.quotes.find({status:{$in:['received','clarify','offer_delivery_failed']},
    ...ownership}).sort({createdAt:1}).limit(50).toArray();
   queues.push({department:'client_relations',name:'Academic enquiries awaiting review or reply',
    count:await db.quotes.countDocuments({status:{$in:['received','clarify','offer_delivery_failed']},...ownership}),items:cases.map(q=>({id:q.id,service:q.serviceName,subject:q.subject,
      stage:q.status,assignedTo:q.assignedTo||'',createdAt:q.createdAt,
      attention:q.status==='clarify'&&overdueSince(q.scopeReviewedAt??q.updatedAt,24)?
       'Awaiting client clarification; written follow-up required.':''}))});
   const support=await db.support.find({status:'open',...ordinarySupport,...ownership}).sort({updatedAt:1,createdAt:1,id:1}).limit(50).toArray();
   queues.push({department:'client_relations',name:'Written student/specialist support',
    count:await db.support.countDocuments({status:'open',...ordinarySupport,...ownership}),items:support.map(t=>({id:t.id,type:'support',service:'Support',subject:t.subject,ownerId:t.assignedTo||'',
      stage:t.status,createdAt:t.createdAt,
      attention:overdueSince(t.updatedAt,4)?'Unresolved support case requires review.':''}))});
   if(!root){
    // Show in-progress client coordination immediately. Keep allocation, QA,
    // and unpaid commissioning stages in their existing departmental queues.
    // The same live ownership filter protects both this list and the workroom.
    const active={status:{$in:['specialist_assigned','root_in_progress','correction_requested',
      'student_revision_requested','client_delivery','on_hold']},...caseFilter(a)};
    const [activeCount,coordinated]=await Promise.all([
     db.projects.countDocuments(active),db.projects.find(active).sort({updatedAt:1,id:1}).limit(50).toArray()]);
    queues.push({department:'client_relations',name:'Active academic cases in your care',count:activeCount,
     items:coordinated.map(p=>({id:p.id,service:p.serviceName,subject:p.subject,stage:p.status,
      ownerId:p.coordinatorId,createdAt:p.updatedAt}))});
   }
   const decisionFilter={$and:[aging.clientDecision,root?{}:caseFilter(a)]};
   const decisions=await db.projects.find(decisionFilter).sort({updatedAt:1,id:1}).limit(50).toArray();
   queues.push({department:'client_relations',name:'Overdue client delivery decisions',
    count:await db.projects.countDocuments(decisionFilter),items:decisions.map(p=>({
     id:p.id,service:p.serviceName,subject:p.subject,stage:p.status,ownerId:p.coordinatorId||'',
     createdAt:p.deliveryReleasedAt??p.updatedAt,
     attention:'Follow up in writing; do not presume client acceptance.'}))});
  }
  if(root||dept==='specialist_network'){
   const applications=await db.accounts.find({role:'specialist',status:'pending_review',verified:true})
    .sort({createdAt:1}).limit(50).toArray();
   queues.push({department:'specialist_network',name:'Verified Specialist applications awaiting evaluation',
    count:await db.accounts.countDocuments({role:'specialist',status:'pending_review',verified:true}),items:applications.map(a=>({id:a.id,service:'Specialist application',
      subject:a.name,type:'specialist',stage:'pending_review',createdAt:a.createdAt}))});
  }
  if(root||dept==='quality_assurance'){
   const qaQueue=root?{status:'qa_pending'}:{status:'qa_pending',
    $or:[caseFilter(a),{qaOwnerId:''},{qaOwnerId:null},{qaOwnerId:{$exists:false}}]};
   const waiting=await db.projects.find(qaQueue).sort({updatedAt:1}).limit(50).toArray();
   queues.push({department:'quality_assurance',name:'Academic deliverables awaiting QA',
    count:await db.projects.countDocuments(qaQueue),items:waiting.map(p=>({id:p.id,service:p.serviceName,subject:p.subject,
      stage:'qa_pending',ownerId:p.qaOwnerId||'',createdAt:p.qaSubmittedAt??p.updatedAt,
      attention:overdueSince(p.qaSubmittedAt??p.updatedAt,24)?'QA review overdue.':''}))});
  }
  if(root||dept==='academic_delivery'){
   const deliveryQueue=root?{status:'ready_for_assignment'}:{status:'ready_for_assignment',
    $or:[caseFilter(a),{deliveryOwnerId:''},{deliveryOwnerId:null},{deliveryOwnerId:{$exists:false}}]};
   const ready=await db.projects.find(deliveryQueue).sort({updatedAt:1}).limit(50).toArray();
   queues.push({department:'academic_delivery',name:'Commissioned academic work awaiting a qualified Specialist',
    count:await db.projects.countDocuments(deliveryQueue),items:ready.map(p=>({id:p.id,service:p.serviceName,subject:p.subject,
      stage:p.status,ownerId:p.deliveryOwnerId||'',createdAt:p.updatedAt,
      attention:p.deadline&&p.deadline<at.toISOString().slice(0,10)?'Agreed delivery date passed; review feasible recovery.':
       overdueSince(p.updatedAt,24)?'Allocation needs progress review.':''}))});
   const activeScope=root?{}:{$or:[caseFilter(a),{
    status:{$in:['specialist_assigned','root_in_progress','correction_requested','student_revision_requested']},
    $or:[{deliveryOwnerId:''},{deliveryOwnerId:null},{deliveryOwnerId:{$exists:false}}]}]};
   const exceptionFilter={$and:[{$or:[aging.work,aging.deadline,{'specialistCoverageRequest.status':'pending'}]},
    {status:{$ne:'ready_for_assignment'}},activeScope]};
   const exceptions=await db.projects.find(exceptionFilter).sort({updatedAt:1,id:1}).limit(50).toArray();
   queues.push({department:'academic_delivery',name:'Academic work requiring progress or deadline review',
    count:await db.projects.countDocuments(exceptionFilter),items:exceptions.map(p=>({
     id:p.id,service:p.serviceName,subject:p.subject,stage:p.status,ownerId:p.deliveryOwnerId||'',
     createdAt:p.updatedAt,attention:p.specialistCoverageRequest?.status==='pending'?(p.specialistCoverageRequest.source==='ips_delivery'?'IPS escalated a documented progress concern; review coverage.':'Specialist reported a deadline or capacity concern; review coverage.'):p.deadline&&p.deadline<at.toISOString().slice(0,10)?
      'Agreed delivery date passed; review feasible recovery.':'Responsible-team progress review required.'}))});
  }
  if(root||dept==='finance'){
   const waiting=await db.projects.find({status:'awaiting_payment_integration'}).sort({updatedAt:1}).limit(50).toArray();
   queues.push({department:'finance',name:'Accepted academic quotations blocked until payment integration',
    count:await db.projects.countDocuments({status:'awaiting_payment_integration'}),items:waiting.map(p=>({id:p.id,service:p.serviceName,subject:p.subject,
      stage:p.status,createdAt:p.updatedAt}))});
  }

  if(root||dept==='communications'){
   const inbound=await db.telegramMessages.find({direction:'inbound',read:false})
    .sort({createdAt:1}).limit(50).toArray();
   const exceptions=await db.notificationDeliveries.find({
    status:{$in:deliveryExceptionStates}})
    .sort({createdAt:1}).limit(50).toArray();
   queues.push({department:'communications',name:'Unanswered private Telegram messages',
    count:await db.telegramMessages.countDocuments({direction:'inbound',read:false}),
    items:inbound.map(m=>({id:m.id,type:'telegram',accountId:m.accountId,
     subject:'Private linked IPS account',service:'Telegram conversation',stage:'unread',
     createdAt:m.createdAt}))});
   queues.push({department:'communications',name:'Provider delivery exceptions',
    count:await db.notificationDeliveries.countDocuments({
     status:{$in:deliveryExceptionStates}}),
    items:exceptions.map(d=>({id:d.id,type:'delivery',service:'Written delivery exception',
     subject:d.kind||'Provider notice',stage:d.status,createdAt:d.createdAt}))});
  }
  if(root||dept==='governance'){
   const reviewFilter={...independentSupport,status:'open','independentReview.category':{$ne:'quality_dispute'},...(root?{}:{assignedTo:a.id,'independentReview.excludedActorIds':{$ne:a.id}})};
   const reviews=await db.support.find(reviewFilter).sort({updatedAt:1}).limit(50).toArray();
   queues.push({department:'governance',name:'Confidential independent support reviews',count:await db.support.countDocuments(reviewFilter),items:reviews.map(t=>({id:t.id,type:'support',confidential:true,service:'Independent review',subject:t.subject,stage:t.status,createdAt:t.createdAt,ownerId:t.assignedTo||''}))});
   // Support alerts must not disclose unrelated private case references via
   // the shared Governance exceptions panel. Root retains overall oversight.
   if(root){
    const pending={'securityIncident.status':'notice_review_pending',status:'closed'};
    const incidents=await db.support.find(pending).sort({updatedAt:1}).limit(50).toArray();
    queues.push({department:'governance',name:'Incident notification decisions',count:await db.support.countDocuments(pending),
     items:incidents.map(t=>({id:t.id,type:'support',confidential:true,service:'Authorized notice decision',
      subject:'Confidential incident awaiting Root review',stage:'notice_review_pending',createdAt:t.updatedAt,ownerId:rootEmail}))});
   }
   const ownReviews=!root&&a.role==='manager'?await db.support.distinct('id',reviewFilter):[];
   const alertFilter={accountId:rootEmail,read:false,...(root?{kind:{$in:governanceAlertKinds}}:{$or:[
    {kind:{$in:governanceAlertKinds.filter(k=>k!=='support_escalation')}},
    {kind:'support_escalation',ref:{$in:ownReviews}}
   ]})};
   const overdue=await db.notifications.find(alertFilter).sort({createdAt:1}).limit(50).toArray();
   queues.push({department:'governance',name:'Security, recovery and operating exceptions',
    count:await db.notifications.countDocuments(alertFilter),
    items:overdue.map(n=>({id:n.id,type:n.kind==='support_escalation'?'support_alert':'alert',service:'Governance exception',
     ...(n.kind==='support_escalation'?{supportCaseId:n.ref}:{}),subject:n.message,stage:'unread',createdAt:n.createdAt}))});
  }

  if(root||dept==='quality_assurance'&&a.role==='manager'){
   const filter={...independentSupport,status:'open','independentReview.category':'quality_dispute',...(root?{}:{assignedTo:a.id,'independentReview.excludedActorIds':{$ne:a.id}})};
   const reviews=await db.support.find(filter).sort({updatedAt:1}).limit(50).toArray();
   queues.push({department:'quality_assurance',name:'Independent academic quality disputes',count:await db.support.countDocuments(filter),items:reviews.map(t=>({id:t.id,type:'support',confidential:true,service:'Quality dispute',subject:t.subject,stage:t.status,createdAt:t.createdAt,ownerId:t.assignedTo||''}))});
  }
  if(root||dept==='governance'&&a.role==='manager'){
   const filter={category:seriousCategory,contactVerified:true,...seriousPending,...seriousVisibility(a)};
   const cases=await db.publicContacts.find(filter).sort({receivedAt:1}).limit(50).toArray();
   queues.push({department:'governance',name:'Confidential verified public complaints',count:await db.publicContacts.countDocuments(filter),
    items:cases.map(c=>({id:c.id,type:'contact',service:'Serious public complaint',subject:c.subject,stage:c.seriousReview?.reviewStatus==='reviewed'?'Reviewed; written response pending':c.assignedTo?'Independent review pending':'Independent allocation pending',ownerId:c.assignedTo||'',createdAt:c.receivedAt||c.createdAt}))});
  }
  for(const [category,owner,name] of [
   ['general','client_relations','Verified guest enquiries requiring a written reply'],
   ['specialist_appeal','specialist_network','Specialist application appeals and reviews'],
   ['privacy_request','governance','Privacy and data-rights requests']]){
   if(!root&&dept!==owner)continue;
   const filter={category,contactVerified:true,status:'open',
    ...(a.role==='staff'?{$or:[{assignedTo:a.id},{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]}:{})};
   const cases=await db.publicContacts.find(filter).sort({receivedAt:1}).limit(50).toArray();
   queues.push({department:owner,name,
    count:await db.publicContacts.countDocuments(filter),
    items:cases.map(c=>({id:c.id,type:'contact',service:'Verified written contact',
     subject:c.subject,stage:c.status,ownerId:c.assignedTo||'',
     createdAt:c.receivedAt||c.createdAt}))});
  }
  res.json({queues,product:'IPS Academic Services',paymentsEnabled:false});
 }));
}
// Shared delivery leases: a worker whose lock has expired cannot overwrite
// the outcome of a newer worker which reclaimed the same MongoDB job.
export async function claimNotificationDelivery(collection,{now=new Date(),leaseId}={}){
 if(typeof leaseId!=='string'||!/^LEASE-[A-F0-9]{18}$/.test(leaseId))
  throw Error('A fresh IPS delivery lease identity is required.');
 const stale=new Date(now.getTime()-65000);
 return collection.findOneAndUpdate({
  nextAttemptAt:{$lte:now},
  $or:[{status:'pending'},{status:'sending',lockedAt:{$lt:stale}}]
 },{$set:{status:'sending',lockedAt:now,leaseId}},
 {sort:{createdAt:1},returnDocument:'after'});
}
export async function settleNotificationDelivery(collection,job,update){
 if(!job?.id||!job.leaseId)throw Error('A claimed IPS delivery lease is required.');
 return collection.updateOne({id:job.id,status:'sending',leaseId:job.leaseId},update);
}
export function beginCompanyAutomation(ctx){
 const {db,rootEmail,notify,notifyQuotation,audit,sendEmail,sendTelegram,uid,config}=ctx;
 let busy=false,mailBusy=false,capacityCursor='',lastCapacitySweep=0,workforceCursor='',lastWorkforceSweep=0;
 const deliveryTick=async()=>{
  if(mailBusy)return;mailBusy=true;
  try{
   for(let i=0;i<8;i++){
    const job=await claimNotificationDelivery(db.notificationDeliveries,{
     now:new Date(),leaseId:uid('LEASE')});
    if(!job)break;
    let receipt,attemptStarted=false;
    try{
     if(uncertainDelivery(job,new Date(),config)){
      const settled=await settleNotificationDelivery(db.notificationDeliveries,job,{
       $set:{status:'delivery_uncertain',lastError:'Prior transmission may have been accepted; manual reconciliation required.',
        outcomeProjectionPending:true},$unset:{lockedAt:'',leaseId:''}});
      if(settled.modifiedCount===1){
       await projectDeliveryOutcome(db,{...job,status:'delivery_uncertain'});
       await escalate('communication_failure',job.id,'Outgoing IPS delivery '+job.id+' has an uncertain provider outcome; do not resend automatically.');
      }
      continue;
     }
     if(!await currentDeliveryAuthority(ctx,job)){
      const cancelled=await settleNotificationDelivery(db.notificationDeliveries,job,{
       $set:{status:'cancelled',lastError:'Current delivery authority or destination is unavailable',outcomeProjectionPending:true},
       $unset:{lockedAt:'',leaseId:''}});
      if(cancelled.modifiedCount===1){
       await projectDeliveryOutcome(db,{...job,status:'cancelled'});
       await escalate('communication_failure',job.id,'Outgoing IPS delivery '+job.id+' requires consent or destination review. The private workspace record is retained.');
      }
      continue;
     }
     // Mark the potential external side effect BEFORE calling the provider.
     // A stale lease holder may not transmit once it has lost this fence.
     const stamp=job.providerAttemptStartedAt||new Date();
     const marked=await settleNotificationDelivery(db.notificationDeliveries,job,{
      $set:{providerAttemptStartedAt:stamp,lastTransmissionLease:job.leaseId}});
     if(marked.matchedCount!==1)continue;
     // Recheck after acquiring the transmission fence. An already in-flight
     // provider call cannot be recalled; a revocation before this check can.
     if(!await currentDeliveryAuthority(ctx,job)){
      const cancelled=await settleNotificationDelivery(db.notificationDeliveries,job,{$set:{status:'cancelled',lastError:'Delivery authority changed before transmission',outcomeProjectionPending:true},$unset:{lockedAt:'',leaseId:''}});
      if(cancelled.modifiedCount===1){
        await projectDeliveryOutcome(db,{...job,status:'cancelled'});
        await escalate('communication_failure',job.id,'Outgoing IPS delivery '+job.id+' requires consent or destination review. The private workspace record is retained.');
       }
      continue;
     }
     attemptStarted=true;
     if(job.channel==='telegram')receipt=await sendTelegram(job.chatId,job.text,job.id);
     else receipt=await sendEmail(job.to,job.subject,job.text,job.id);
    }catch(e){
     const attempts=(job.attempts||0)+1;
     const uncertain=!config.sandbox&&job.channel==='telegram'&&attemptStarted;
     const failed=attempts>=4, status=uncertain?'delivery_uncertain':failed?'failed':'pending';
     const delay=Math.min(180000,4000*(2**(attempts-1)));
     const error=uncertain?'Transmission may have been accepted; manual reconciliation required.':'Provider delivery failed';
     const settled=await settleNotificationDelivery(db.notificationDeliveries,job,{
      $set:{status,attempts,nextAttemptAt:new Date(Date.now()+delay),lastError:error,
       outcomeProjectionPending:status!=='pending'},$unset:{lockedAt:'',leaseId:''}});
     if(settled.modifiedCount!==1)continue;
     if(status!=='pending'){
      await projectDeliveryOutcome(db,{...job,status,lastError:error});
      await escalate('communication_failure',job.id,'An outgoing IPS notice requires delivery reconciliation: '+job.id);
     }
     continue;
    }
    // A provider receipt is durable independently of conversation projection.
    // Projection errors cannot send the message again.
    const status=config.sandbox?'synthetic_dispatched':'provider_accepted',acceptedAt=new Date();
    const settled=await settleNotificationDelivery(db.notificationDeliveries,job,{
     $set:{status,provider:receipt.provider,providerMessageId:receipt.id,acceptedAt,
      outcomeProjectionPending:true},$unset:{lockedAt:'',leaseId:'',lastError:''}});
    if(settled.modifiedCount!==1)continue;
    await projectDeliveryOutcome(db,{...job,status,provider:receipt.provider,providerMessageId:receipt.id,acceptedAt});
    if(receipt.provider==='resend')await reconcileResendDelivery(db,receipt.id,ctx);
   }
  }catch(err){console.error('IPS academic notification delivery incident',err?.name||'Error')}
  finally{mailBusy=false}
 };
 const escalate=async(kind,ref,message)=>{
  const at=new Date();
  try{await db.notifications.updateOne({accountId:rootEmail,kind,ref},
   {$setOnInsert:{id:uid('NT'),accountId:rootEmail,kind,ref,message,
    read:false,createdAt:at,deliveryProjectionPending:kind!=='communication_failure'&&kind!=='communication_projection_error'}},{upsert:true})}
  catch(e){if(e?.code!==11000)throw e}
  // Do not recursively email the on-call mailbox about its own failed delivery.
  const notice=await db.notifications.findOne({accountId:rootEmail,kind,ref});
  if(notice?.deliveryProjectionPending){
   await ensureDeliveryProjection(db,escalationJob(ctx,notice));
   await db.notifications.updateOne({id:notice.id},{$set:{deliveryProjectionPending:false}});
  }
 };
 const tick=async()=>{
  if(busy)return;busy=true;
  try{
   await recoverChallengeDeliveries(ctx,escalate);
   await recoverCommunicationProjections(ctx,escalate);
   for(const p of await db.projects.find({'specialistCoverageRequest.noticePending':true}).limit(100).toArray())
    try{await ensureCoverageNotice(ctx,p)}catch{await escalate('communication_projection_error',p.id,'Specialist coverage notice requires reconciliation.');}
   // A recorded decision survives loss of a web response or a restart between
   // the quote, commission and billing writes. Recovery never invents consent.
   for(const q of await db.quotes.find({status:'accepted',commissionProjectionPending:true})
    .sort({clientDecisionAt:1}).limit(100).toArray()){
    try{await ensureAcceptedCommission(ctx,q)}
    catch{await escalate('commission_projection_error',q.id,'Recorded academic acceptance '+q.id+' requires commission reconciliation.')}
   }
   for(const p of await db.projects.find({status:'cancelled',paymentStatus:'not_collected',withdrawalProjectionPending:true})
    .sort({cancelledAt:1}).limit(100).toArray()){
    try{await reconcileUnpaidWithdrawal(ctx,p)}
    catch{await escalate('withdrawal_projection_error',p.id,'Recorded unpaid withdrawal '+p.id+' requires billing reconciliation.')}
   }
   for(const p of await db.projects.find({assignmentFeeProjectionPending:true})
    .sort({updatedAt:1}).limit(100).toArray()){
    try{await ensureAcceptedFee(ctx,p)}
    catch{await escalate('assignment_fee_projection_error',p.id,'Accepted Specialist fee '+p.id+' requires governance reconciliation.')}
   }
   if(Date.now()-lastCapacitySweep>=(config.sandbox?1200:60000)){
    lastCapacitySweep=Date.now();
    try{capacityCursor=await recoverSpecialistCapacityBatch(ctx,capacityCursor,escalate)}
    catch{await escalate('capacity_recovery_error','specialist-capacity','Specialist reservation reconciliation needs operational review.')}
   }
   if(Date.now()-lastWorkforceSweep>=(config.sandbox?1200:60000)){
    lastWorkforceSweep=Date.now();
    try{workforceCursor=await recoverDepartedWorkforceBatch(ctx,workforceCursor,escalate)}
    catch{await escalate('workforce_recovery_error','departed-workforce','Departmental coverage reconciliation needs operational review.')}
   }
   const aging=operationalAgingFilters(new Date());
   const candidates=(collection,filter,kind,field)=>collection.aggregate(
    escalationCandidatePipeline(filter,rootEmail,kind,field)).toArray();
   for(const q of await candidates(db.quotes,aging.intake,'intake_escalation','createdAt'))
    await escalate('intake_escalation',q.id,'Academic enquiry has been waiting for review: '+q.id);
   // A Specialist must never remain allocated to an unanswered, time-limited
   // offer. Expiry is atomic and audited; it does not consume capacity.
   const at=new Date();
   for(const p of await db.projects.find({
    status:'awaiting_specialist_acceptance',
    'assignmentOffer.expiresAt':{$lte:at}}).limit(100).toArray()){
    const prior=p.assignmentOffer||{};
    const reset=await db.projects.findOneAndUpdate({id:p.id,
     status:'awaiting_specialist_acceptance',assignmentVersion:prior.version,
     'assignmentOffer.expiresAt':{$lte:at}},
     {$set:{status:'ready_for_assignment',updatedAt:at},
      $unset:{assignmentOffer:''},
      $push:{assignmentHistory:{specialistId:prior.specialistId,
       version:prior.version,decision:'expired',reason:'Offer expired automatically',at}}},{returnDocument:'after'});
    if(!reset)continue;
    await audit({id:'system',role:'system'},'academic_specialist_offer_expired',p.id,
     {specialistId:prior.specialistId,version:prior.version});
    await notify(rootEmail,'Specialist offer expired without acceptance for '+p.id+
     '. Academic Delivery must allocate the work again.','assignment_offer_expired');
    if(prior.specialistId)await notify(prior.specialistId,
     'The IPS assignment offer for '+p.id+' expired and is no longer available.','assignment_offer');
   }
   // Recover an interrupted allocation pause or an offer created concurrently
   // with suspension. Filter before limiting so eligible pending work cannot
   // starve the exception queue. Never change accepted assignments automatically.
   await recoverIneligiblePendingOffers(ctx);
   // Alert on overdue work without changing its contractual or payment state.
   for(const [collection,filter,kind,field,message] of [
    [db.projects,aging.qa,'qa_escalation','qaSubmittedAt','Academic deliverable QA overdue for '],
    [db.quotes,aging.unassigned,'unassigned_enquiry','createdAt','Academic enquiry remains unassigned after the intake target: '],
    [db.quotes,aging.clarification,'academic_clarification_aging','scopeReviewedAt','Client clarification requires written follow-up for '],
    [db.support,aging.support,'support_escalation','updatedAt','A private IPS written support case requires review: '],
    [db.projects,aging.hold,'academic_hold_aging','updatedAt','Paused academic work requires documented follow-up, not automatic resumption: '],
    [db.projects,aging.work,'academic_work_aging','updatedAt','Commissioned academic work needs responsible-team progress review: '],
    [db.projects,aging.clientDecision,'academic_delivery_aging','deliveryReleasedAt','Client delivery decision requires written follow-up; do not assume acceptance: '],
    [db.projects,aging.deadline,'academic_deadline_missed','deadline','Agreed academic delivery date passed; review feasible recovery with the responsible team: ']
   ])for(const item of await candidates(collection,filter,kind,field))
    await escalate(kind,item.id,message+item.id);
    // Date-only quote validity is expressed in UTC to keep enforcement stable.
    // Transition expiry atomically; only the winning worker notifies the Student.
    const today=new Date().toISOString().slice(0,10);
    const inTwoDays=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
    for(const q of await db.quotes.find({status:'offered',expires:{$gt:'',$lt:today}})
      .limit(100).toArray()){
     const expired=await db.quotes.findOneAndUpdate({
      id:q.id,status:'offered',expires:{$gt:'',$lt:today}
     },{$set:{status:'expired',expiredAt:new Date(),updatedAt:new Date()}},
     {returnDocument:'after'});
     if(expired){
      await notifyQuotation(expired,'Your reviewed academic quotation has expired. IPS can issue an updated offer.',
       'quotation_expired');
      await audit({id:'system',role:'system'},'academic_quotation_expired',q.id);
     }
    }
    for(const q of await db.quotes.find({status:'offered',
     expires:{$gte:today,$lte:inTwoDays},reminderSentAt:{$exists:false}})
     .limit(100).toArray()){
     const claimed=await db.quotes.findOneAndUpdate({
      id:q.id,status:'offered',expires:{$gte:today,$lte:inTwoDays},
      reminderSentAt:{$exists:false}
     },{$set:{reminderSentAt:new Date()}},{returnDocument:'after'});
     if(claimed)await notifyQuotation(claimed,'Your reviewed academic quotation '+claimed.id+' will expire soon.',
      'quotation_expiry_reminder');
    }
  }catch(e){console.error('IPS academic automation incident',e?.name||'Error')}
  finally{busy=false}
 };
 const handle=setInterval(tick,config.sandbox?1200:60000);handle.unref?.();void tick();
 const mailHandle=setInterval(deliveryTick,2500);mailHandle.unref?.();void deliveryTick();
}
