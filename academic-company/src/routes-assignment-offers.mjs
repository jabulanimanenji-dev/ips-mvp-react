// IPS Academic Services: explicit, voluntary Specialist fee and assignment consent.
// A company offer does not reserve a capacity slot or create a paid job.
// Capacity is reserved atomically only when the Specialist accepts the scoped
// work and agreed fee; decline/expiry returns the job to allocation.
import {SPECIALIST_AGREEMENT_VERSION} from './specialist-agreement.mjs';
import {caseStaffScope,caseFilter} from './case-access.mjs';
import {allocationEligibleForJob,withdrawPendingOffer,ensureCoverageNotice,coverageStages} from './specialist-continuity.mjs';
import {expertiseQuery} from './catalogue.mjs';
import {reserveSpecialistCapacity,releaseReservation,reservationFilter,acceptedAgreement,ensureAcceptedFee,preservedAssignmentFeeTotal} from './assignment-recovery.mjs';
import {updatedMilestones,exactField} from './case-lifecycle.mjs';

export function registerAssignmentOfferRoutes(ctx){
 const {app,db,authorize,wrap,audit,notify,now,uid,rootEmail,config}=ctx;
 const canOffer=a=>a?.role==='root'||a?.role==='manager'&&a.department==='academic_delivery';
 const requireOffer=(req,res)=>{
  if(!authorize(req,res,['root','manager']))return false;
  if(!canOffer(req.actor)){
   res.status(403).json({error:'Only IPS Academic Delivery management can propose Specialist work.'});return false;
  }
  return true;
 };
 const checkCandidate=async p=>{
  const eligibility=expertiseQuery(p);if(!eligibility)return null;
  const a=await db.accounts.findOne({id:p.specialistId,role:'specialist',
   verified:true,approved:true,status:'active',
   specialistAgreementVersion:SPECIALIST_AGREEMENT_VERSION,
   ...eligibility,availabilityStatus:{$in:['available','limited']}});
  if(!allocationEligibleForJob(a,p))return null;
  const actual=await db.projects.countDocuments({specialistId:a.id,
   status:{$nin:['completed','cancelled','closed']}});
  if(Math.max(actual,a.activeAssignments||0)>=a.maxConcurrentCases)return null;
  return a;
 };
 app.get('/api/academic/assignment-offers',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const items=await db.projects.find({status:'awaiting_specialist_acceptance',
   'assignmentOffer.specialistId':req.actor.id})
   .sort({'assignmentOffer.createdAt':-1}).limit(100).toArray();
  res.json({offers:items.map(p=>({
   id:p.id,serviceName:p.serviceName,serviceId:p.serviceId,subject:p.subject,
   ...(p.serviceIds?{serviceIds:p.serviceIds}:{}),...(p.requiredTools?.length?{requiredTools:p.requiredTools}:{}),
   deliverables:p.deliverables,deadline:p.deadline,
   feeMinor:p.assignmentOffer.feeMinor,currency:p.currency||'PLN',
   terms:p.assignmentOffer.terms,expiresAt:p.assignmentOffer.expiresAt,
   status:p.status,offerVersion:p.assignmentOffer.version,offeredAt:p.assignmentOffer.createdAt
  }))});
 }));
 app.post('/api/academic/commissions/:id/assignment-offer',wrap(async(req,res)=>{
  if(!requireOffer(req,res))return;
  const id=String(req.body?.specialistId||'');
  const feeMinor=Number(req.body?.feeMinor),
    terms=String(req.body?.terms||'').trim();
  if(!/^[A-Z0-9-]{7,80}$/.test(id)||!Number.isSafeInteger(feeMinor)||feeMinor<1||
   terms.length<20||terms.length>1600)
   return res.status(400).json({error:'Provide a qualified Specialist, a documented positive fee and complete assignment terms.'});
  const p=await db.projects.findOne({id:req.params.id,status:'ready_for_assignment',
   specialistId:'',paymentStatus:{$ne:'not_collected'}});
  if(!p)return res.status(409).json({error:'A genuinely commissioned, unassigned academic job is required before making an offer.'});
  if(req.actor.role==='manager'&&!caseStaffScope(req.actor,p))
   return res.status(403).json({error:'Claim Academic Delivery responsibility for this case before offering work.'});
  const priorFees=preservedAssignmentFeeTotal(p);
  if(priorFees===null)return res.status(409).json({error:'Preserved Specialist obligations require Finance review.'});
  if(feeMinor+priorFees>p.priceMinor)
   return res.status(400).json({error:'The proposed fee plus preserved accepted obligations cannot exceed the documented client quotation.'});
  const candidate=await checkCandidate({...p,specialistId:id});
  if(!candidate)return res.status(409).json({error:'This Specialist is not currently eligible or has insufficient capacity.'});
  const at=now(),expiresAt=new Date(Date.now()+48*3600000);
  const version=(p.assignmentVersion||0)+1;
  const offer={specialistId:id,feeMinor,terms,version,createdBy:req.actor.id,
   createdAt:at,expiresAt};
  const updated=await db.projects.findOneAndUpdate({id:p.id,status:'ready_for_assignment',
    specialistId:'',paymentStatus:{$ne:'not_collected'},
    assignmentVersion:Object.hasOwn(p,'assignmentVersion')?p.assignmentVersion:{$exists:false},
    ...(req.actor.role==='manager'?caseFilter(req.actor):{})},
   {$set:{status:'awaiting_specialist_acceptance',assignmentOffer:offer,
    assignmentVersion:version,updatedAt:at}},{returnDocument:'after'});
  if(!updated)return res.status(409).json({error:'Another manager updated this commission. Refresh the allocation.'});
  // Close the read/insert gap if the candidate paused or lost approval while
  // the offer was being written. Acceptance independently reserves only an active slot.
  const current=await db.accounts.findOne({id,role:'specialist'});
  if(!allocationEligibleForJob(current,p)){
   const withdrawn=await withdrawPendingOffer(ctx,updated,req.actor,'Specialist eligibility changed while issuing the offer.');
   if(withdrawn)return res.status(409).json({error:'Specialist availability changed. The unaccepted offer was withdrawn.'});
   return res.status(409).json({error:'The assignment changed during the offer. Refresh the case.'});
  }
  await audit(req.actor,'academic_specialist_offer_issued',p.id,{specialistId:id,version,feeMinor});
  await notify(id,'IPS has offered scoped '+p.serviceName+' work '+p.id+
   '. Review the deadline, fee and terms in your Specialist workspace.','assignment_offer');
  res.status(201).json({offered:true,commissionId:p.id,status:updated.status,offerVersion:version,expiresAt});
 }));
 // An accepted Specialist can report incapacity without being forced to
 // abandon a client obligation or forge a contractual deadline change.
 app.post('/api/academic/commissions/:id/coverage-request',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  if(req.rootOperatorId&&!config.sandbox)return res.status(403).json({error:'The assigned Specialist must submit their own coverage request.'});
  const reason=String(req.body?.reason||'').trim(),version=req.body?.assignmentVersion;
  if(reason.length<15||reason.length>1200||!Number.isSafeInteger(version)||version<1)
   return res.status(400).json({error:'Document the current accepted assignment and the deadline or capacity concern.'});
  const p=await db.projects.findOne({id:req.params.id,specialistId:req.actor.id,
   status:{$in:coverageStages},assignmentVersion:version,paymentStatus:{$exists:true,$nin:['not_collected',null]}});
  if(!p||p.acceptedAssignment?.specialistId!==req.actor.id||p.acceptedAssignment.version!==version)
   return res.status(409).json({error:'This accepted assignment is no longer yours to review.'});
  const prior=p.specialistCoverageRequest;
  if(prior?.status==='pending'){
   if(prior.specialistId!==req.actor.id||prior.assignmentVersion!==version)return res.status(409).json({error:'An earlier coverage request requires review.'});
   if(prior.noticePending)await ensureCoverageNotice(ctx,p);
   return res.json({success:true,alreadyRequested:true,requestId:prior.id});
  }
  if(prior?.noticePending)await ensureCoverageNotice(ctx,p);
  const current=await db.projects.findOne({id:p.id,specialistId:req.actor.id,status:p.status,assignmentVersion:version});
  if(!current||current.specialistCoverageRequest?.status==='pending')return res.status(409).json({error:'Coverage state changed. Reload the case.'});
  const at=now(),request={id:uid('COV'),specialistId:req.actor.id,assignmentVersion:version,
   reason,status:'pending',createdAt:at,noticePending:true};
  const changed=await db.projects.findOneAndUpdate({id:p.id,status:p.status,specialistId:req.actor.id,
   assignmentVersion:version,specialistCoverageRequest:exactField(current,'specialistCoverageRequest')},
   {$set:{specialistCoverageRequest:request},
    ...(current.specialistCoverageRequest?{$push:{specialistCoverageHistory:current.specialistCoverageRequest}}:{})},
   {returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Assignment changed while recording the request.'});
  await audit(req.actor,'academic_specialist_coverage_requested',p.id,{requestId:request.id,assignmentVersion:version});
  await ensureCoverageNotice(ctx,changed);
  res.status(201).json({success:true,requestId:request.id,alreadyRequested:false});
 }));
 app.post('/api/academic/commissions/:id/assignment-withdraw',wrap(async(req,res)=>{
  if(!requireOffer(req,res))return;
  const reason=String(req.body?.reason||'').trim();
  if(reason.length<15||reason.length>900)return res.status(400).json({error:'Document why this unaccepted assignment offer must be withdrawn.'});
  const offerVersion=req.body?.offerVersion;
  const offeredSpecialistId=String(req.body?.offeredSpecialistId||'');
  if(!Number.isSafeInteger(offerVersion)||offerVersion<1||!/^[A-Z0-9-]{7,80}$/.test(offeredSpecialistId))
   return res.status(400).json({error:'Review the exact written assignment offer before withdrawing it.'});
  const job=await db.projects.findOne({id:req.params.id,status:'awaiting_specialist_acceptance'});
  if(!job)return res.status(409).json({error:'No pending assignment offer remains.'});
  if(req.actor.role==='manager'&&!caseStaffScope(req.actor,job))
   return res.status(403).json({error:'Only the accountable Academic Delivery manager may withdraw this offer.'});
  // A stale management form must not withdraw a replacement offer, even
  // when the same Specialist was offered the job again on different terms.
  if(job.assignmentVersion!==offerVersion||job.assignmentOffer?.version!==offerVersion||
   job.assignmentOffer?.specialistId!==offeredSpecialistId)
   return res.status(409).json({error:'The assignment offer changed. Review the current written terms before withdrawing.'});
  const changed=await withdrawPendingOffer(ctx,job,req.actor,reason,'withdrawn_by_management',
   req.actor.role==='manager'?caseFilter(req.actor):{});
  if(!changed)return res.status(409).json({error:'The offer was already accepted, declined or withdrawn.'});
  res.json({success:true,commissionId:job.id,status:changed.status,capacityChanged:false});
 }));
 app.post('/api/academic/commissions/:id/assignment-decision',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const decision=String(req.body?.decision||''),reason=String(req.body?.reason||'').trim();
  const offerVersion=req.body?.offerVersion;
  if(!Number.isSafeInteger(offerVersion)||offerVersion<1)
   return res.status(400).json({error:'Review the current written assignment offer before recording your decision.'});
  if(!['accept','decline'].includes(decision)||
   decision==='decline'&&(reason.length<12||reason.length>1000))
   return res.status(400).json({error:'Accept the stated terms or document why the work must be declined.'});
  const p=await db.projects.findOne({id:req.params.id,
   status:'awaiting_specialist_acceptance',
   'assignmentOffer.specialistId':req.actor.id});
  if(!p)return res.status(409).json({error:'No current assignment offer exists for your verified Specialist account.'});
  const offered=p.assignmentOffer;
  if(offered.version!==offerVersion||p.assignmentVersion!==offerVersion)
   return res.status(409).json({error:'The written assignment offer has changed. Review the current scope and fee before deciding.'});
  if(new Date(offered.expiresAt)<=now())
   return res.status(409).json({error:'This offer has expired. IPS Academic Delivery must review a new allocation.'});
  if(decision==='decline'){
   const at=now();
   const next=await db.projects.findOneAndUpdate({id:p.id,
    status:'awaiting_specialist_acceptance',assignmentVersion:offered.version,
    'assignmentOffer.specialistId':req.actor.id},
    {$set:{status:'ready_for_assignment',updatedAt:at},
     $push:{assignmentHistory:{specialistId:req.actor.id,version:offered.version,
      decision:'declined',reason,at}},
     $unset:{assignmentOffer:''}},{returnDocument:'after'});
   if(!next)return res.status(409).json({error:'The offer was already changed or answered.'});
   await audit(req.actor,'academic_specialist_offer_declined',p.id);
   await notify(rootEmail,'Specialist declined academic assignment offer '+p.id,'assignment');
   return res.json({status:'ready_for_assignment',accepted:false,commissionId:p.id});
  }
  const priorFees=preservedAssignmentFeeTotal(p);
  if(priorFees===null||offered.feeMinor+priorFees>p.priceMinor)return res.status(409).json({error:'Preserved Specialist obligations require Finance review before acceptance.'});
  const specialist=await checkCandidate({...p,specialistId:req.actor.id});
  if(!specialist)return res.status(409).json({error:'Current service eligibility and capacity must be confirmed before acceptance.'});
  const reservation=await reserveSpecialistCapacity(ctx,p,specialist.id,'offer');
  if(!reservation)return res.status(409).json({error:'All available capacity has been assigned or an acceptance is already in progress.'});
  const at=now(),agreement=acceptedAgreement(p,offered,at);
  // Do not undo an ambiguous database write: the reservation journal is the
  // recovery authority if the server loses the result of this operation.
  const next=await db.projects.findOneAndUpdate({...reservationFilter(p,reservation),
    'assignmentOffer.expiresAt':{$gt:at},paymentStatus:{$ne:'not_collected'}},
    {$set:{status:'specialist_assigned',specialistId:specialist.id,
     allocationReservationId:reservation.id,acceptedAssignment:agreement,
     assignmentFeeProjectionPending:true,specialistFeeMinor:offered.feeMinor,
     assignmentTermsAcceptedAt:at,assignedBy:offered.createdBy,updatedAt:at,
     milestones:updatedMilestones(p,{'Specialist assignment':'complete'},at)},
     $push:{assignmentHistory:{specialistId:specialist.id,version:offered.version,
      decision:'accepted',feeMinor:offered.feeMinor,at}}},{returnDocument:'after'});
  await releaseReservation(ctx,reservation);
  if(!next)return res.status(409).json({error:'Another actor changed the assignment. No accepted allocation was created.'});
  await ensureAcceptedFee(ctx,next);
  await audit(req.actor,'academic_specialist_offer_accepted',p.id,
   {feeMinor:offered.feeMinor,version:offered.version});
  await notify(rootEmail,'Specialist accepted the scoped assignment and fee for '+p.id,'assignment');
  await notify(p.studentId,'An IPS Specialist has accepted your commissioned academic work '+p.id,'assignment');
  res.json({accepted:true,status:next.status,commissionId:p.id});
 }));
}
