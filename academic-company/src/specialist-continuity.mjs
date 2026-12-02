import {SPECIALIST_AGREEMENT_VERSION} from './specialist-agreement.mjs';
import {hasRequiredExpertise} from './catalogue.mjs';
// A pending offer is not an accepted obligation. Pausing allocations or
// losing eligibility may withdraw ONLY the still-unaccepted version.
export const activeAssignmentFilter=id=>({specialistId:id,status:{$nin:['completed','cancelled','closed']}});
export const pendingOfferFilter=id=>({status:'awaiting_specialist_acceptance','assignmentOffer.specialistId':id});
export const allocationEligible=account=>!!account&&account.role==='specialist'&&account.verified===true&&
 account.approved===true&&account.status==='active'&&['available','limited'].includes(account.availabilityStatus)&&
 Number.isSafeInteger(account.maxConcurrentCases)&&account.maxConcurrentCases>0;
export const allocationEligibleForService=(account,serviceId)=>allocationEligible(account)&&
 account.specialistAgreementVersion===SPECIALIST_AGREEMENT_VERSION&&
 typeof serviceId==='string'&&Array.isArray(account.expertise)&&account.expertise.includes(serviceId);
export const allocationEligibleForJob=(account,job)=>allocationEligible(account)&&
 account.specialistAgreementVersion===SPECIALIST_AGREEMENT_VERSION&&hasRequiredExpertise(account,job);

// $filter scoped account alias: $$s, not $s. Pending offers reserve no capacity.
export const ineligiblePendingOffersPipeline=(limit=100)=>[
 {$match:{status:'awaiting_specialist_acceptance'}},
 {$lookup:{from:'academic_accounts',localField:'assignmentOffer.specialistId',foreignField:'id',as:'candidate'}},
 {$set:{eligibleCandidate:{$filter:{input:'$candidate',as:'s',cond:{$and:[
  {$eq:['$$s.role','specialist']},{$eq:['$$s.verified',true]},
  {$eq:['$$s.approved',true]},{$eq:['$$s.status','active']},
  {$in:['$$s.availabilityStatus',['available','limited']]},
  {$isNumber:'$$s.maxConcurrentCases'},{$gt:['$$s.maxConcurrentCases',0]},
  {$eq:['$$s.specialistAgreementVersion',SPECIALIST_AGREEMENT_VERSION]},
  {$in:['$serviceId',{$cond:[{$isArray:'$s.expertise'},'$s.expertise',[]]}]},
  {$setIsSubset:[{$cond:[{$isArray:'$serviceIds'},'$serviceIds',['$serviceId']]},
   {$cond:[{$isArray:'$s.expertise'},'$s.expertise',[]]}]}
 ]}}}}},
 {$match:{'eligibleCandidate.0':{$exists:false}}},
 {$project:{candidate:0,eligibleCandidate:0}},{$limit:limit}
];
export async function recoverIneligiblePendingOffers(ctx,limit=100){
 const candidates=await ctx.db.projects.aggregate(ineligiblePendingOffersPipeline(limit)).toArray();
 let withdrawn=0;
 for(const job of candidates){
  // Recheck the account after aggregate selection before exact-offer CAS.
  const current=await ctx.db.accounts.findOne({id:job.assignmentOffer?.specialistId});
  if(allocationEligibleForJob(current,job))continue;
  if(await withdrawPendingOffer(ctx,job,{id:'system',role:'system'},
   'Specialist is no longer eligible for new allocation; automated unaccepted-offer recovery.'))withdrawn++;
 }
 return withdrawn;
}
export async function withdrawPendingOffer(ctx,job,actor,reason,decision='withdrawn_for_coverage',scope={}){
 const offer=job?.assignmentOffer;
 if(job?.status!=='awaiting_specialist_acceptance'||!offer?.specialistId||!Number.isSafeInteger(offer.version))return null;
 const at=ctx.now?ctx.now():new Date();
 const changed=await ctx.db.projects.findOneAndUpdate({...scope,id:job.id,
  status:'awaiting_specialist_acceptance',assignmentVersion:offer.version,
  'assignmentOffer.version':offer.version,'assignmentOffer.specialistId':offer.specialistId},
  {$set:{status:'ready_for_assignment',updatedAt:at},$unset:{assignmentOffer:''},
   $push:{assignmentHistory:{specialistId:offer.specialistId,version:offer.version,decision,reason,at}}},
  {returnDocument:'after'});
 if(!changed)return null;
 await ctx.audit(actor,'academic_specialist_offer_withdrawn',job.id,{specialistId:offer.specialistId,
  version:offer.version,reason,decision});
 await ctx.notify(ctx.rootEmail,'An unaccepted Specialist offer for '+job.id+' was withdrawn. Academic Delivery must allocate it again.','assignment');
 await ctx.notify(offer.specialistId,'IPS withdrew the unaccepted assignment offer for '+job.id+'. No capacity or accepted fee was changed.','assignment_offer');
 return changed;
}
export async function withdrawSpecialistOffers(ctx,id,actor,reason){
 let count=0;
 const jobs=await ctx.db.projects.find(pendingOfferFilter(id)).limit(200).toArray();
 for(const job of jobs)if(await withdrawPendingOffer(ctx,job,actor,reason))count++;
 return count;
}
