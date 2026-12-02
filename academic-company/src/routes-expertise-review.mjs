// Approved professional eligibility changes must not rewrite accepted obligations.
import {SERVICE_MAP,normalizeTools} from './catalogue.mjs';
import {exactField} from './case-lifecycle.mjs';
import {noReservations} from './assignment-recovery.mjs';
import {withdrawPendingOffer} from './specialist-continuity.mjs';
export const expertiseProposalView=p=>p?{id:p.id,expertise:p.expertise,tools:p.tools||[],reason:p.reason,status:p.status,
 createdAt:p.createdAt,reviewedAt:p.reviewedAt||null,reviewNote:p.reviewNote||''}:null;
export const expertiseReviewer=a=>a?.role==='root'||a?.role==='manager'&&a.department==='specialist_network';
export const activeSpecialist={role:'specialist',status:'active',verified:true,approved:true};
export function expertiseDecisionFilter(a,id,approve){
 return {id:a.id,...activeSpecialist,'expertiseProposal.id':id,'expertiseProposal.status':'pending',
  expertise:exactField(a,'expertise'),approvedTools:exactField(a,'approvedTools'),...(approve?noReservations:{})};
}
export function normalizeExpertise(input){
 if(!Array.isArray(input)||input.length>12||!input.length||input.some(x=>typeof x!=='string'||!SERVICE_MAP.has(x)))return null;
 return [...new Set(input)].sort();
}
export function registerExpertiseReviewRoutes(ctx){
 const {app,db,authorize,wrap,audit,notify,now,uid,rootEmail,throttle}=ctx;
 app.get('/api/specialist/expertise-change',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const a=await db.accounts.findOne({id:req.actor.id,...activeSpecialist});
  if(!a)return res.status(403).json({error:'Active approved Specialist access required.'});
  res.json({expertise:a.expertise||[],approvedTools:a.approvedTools||[],proposal:expertiseProposalView(a.expertiseProposal)});
 }));
 app.post('/api/specialist/expertise-change',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  if(await throttle.limited(req,'academic-expertise-request',8))return res.status(429).json({error:'Please retry later.'});
  const expertise=normalizeExpertise(req.body?.expertise),reason=String(req.body?.reason||'').trim();
  if(!expertise||reason.length<15||reason.length>1200)return res.status(400).json({error:'Select professional services and describe the relevant qualification evidence.'});
  const a=await db.accounts.findOne({id:req.actor.id,...activeSpecialist});
  if(!a)return res.status(403).json({error:'Active approved Specialist access required.'});
  const tools=normalizeTools(req.body?.tools===undefined?a.approvedTools:req.body.tools);
  if(!tools)return res.status(400).json({error:'Enter up to 16 named professional tools.'});
  if(a.expertiseProposal?.status==='pending'||(JSON.stringify([...(a.expertise||[])].sort())===JSON.stringify(expertise)&&JSON.stringify(a.approvedTools||[])===JSON.stringify(tools)))
   return res.status(409).json({error:'A review is already pending or these services are already approved.'});
  const proposal={id:uid('EXP'),expertise,tools,reason,status:'pending',createdAt:now()};
  const changed=await db.accounts.findOneAndUpdate({id:a.id,...activeSpecialist,
   'expertiseProposal.status':{$ne:'pending'},expertise:exactField(a,'expertise'),approvedTools:exactField(a,'approvedTools')},
   {$set:{expertiseProposal:proposal,updatedAt:proposal.createdAt}},{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Professional eligibility changed. Refresh your profile.'});
  await audit(req.actor,'academic_expertise_change_requested',a.id,{proposalId:proposal.id});
  await notify(rootEmail,'Specialist '+a.id+' requested a professional eligibility review.','recruitment');
  res.status(202).json({proposal:expertiseProposalView(proposal),currentExpertise:changed.expertise,approvedTools:changed.approvedTools||[]});
 }));
 app.post('/api/administration/people/:id/expertise-review',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(!expertiseReviewer(req.actor))return res.status(403).json({error:'Specialist Network management required.'});
  const a=await db.accounts.findOne({id:req.params.id,...activeSpecialist});
  if(!a)return res.status(404).json({error:'Active approved Specialist not found.'});
  const decision=String(req.body?.decision||''),id=String(req.body?.proposalId||''),note=String(req.body?.reviewNote||'').trim(),p=a.expertiseProposal;
  if(!['approve','decline'].includes(decision)||note.length<25||note.length>1500||
   decision==='approve'&&req.body?.credentialEvidenceReviewed!==true)return res.status(400).json({error:'Record a substantive review and confirm independent credential checking before approval.'});
  if(!p||p.id!==id||p.status!=='pending')return res.status(409).json({error:'This proposal is no longer pending.'});
  const approve=decision==='approve',expertise=normalizeExpertise(p.expertise),tools=normalizeTools(p.tools===undefined?a.approvedTools:p.tools);
  if(approve&&(!expertise||!tools))return res.status(409).json({error:'The proposed services are no longer valid.'});
  const record={...p,status:approve?'approved':'declined',reviewedAt:now(),reviewedBy:req.actor.id,reviewNote:note};
  const changed=await db.accounts.findOneAndUpdate(expertiseDecisionFilter(a,id,approve),
   {$set:{expertiseProposal:record,updatedAt:record.reviewedAt,...(approve?{expertise,approvedTools:tools}:{})},
    $push:{expertiseHistory:{...record,priorExpertise:a.expertise||[],priorApprovedTools:a.approvedTools||[]}}},{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Eligibility or an in-flight allocation changed. Refresh and retry.'});
  // The account-side reservation fence prevents approval during acceptance.
  // Existing assignments and accepted fees remain intact, irrespective of new eligibility.
  // The periodic worker also reconciles incompatible unaccepted offers after interruption.
  if(approve){
   const offers=await db.projects.find({status:'awaiting_specialist_acceptance',
    'assignmentOffer.specialistId':a.id,$or:[{serviceId:{$nin:expertise}},
     {serviceIds:{$elemMatch:{$nin:expertise}}},{requiredTools:{$elemMatch:{$nin:tools}}}]}).limit(100).toArray();
   for(const job of offers)await withdrawPendingOffer(ctx,job,req.actor,'Reviewed professional eligibility no longer includes the required service or software for this unaccepted offer.');
  }
  await audit(req.actor,'academic_expertise_change_reviewed',a.id,{proposalId:id,decision});
  await notify(a.id,'IPS recorded your professional eligibility review. Open your Specialist profile for the outcome.','recruitment');
  res.json({proposal:expertiseProposalView(record),currentExpertise:changed.expertise,approvedTools:changed.approvedTools||[]});
 }));
}
