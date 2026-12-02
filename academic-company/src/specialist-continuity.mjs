import {SPECIALIST_AGREEMENT_VERSION} from './specialist-agreement.mjs';
import {hasRequiredExpertise,requiredServiceIds,requiredToolIds} from './catalogue.mjs';
import {ensureDeliveryProjection,escalationJob} from './communication-recovery.mjs';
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

export const coverageStages=['specialist_assigned','correction_requested','student_revision_requested'];
export function coverageResolution(job,status,by,note,at){
 const c=job.specialistCoverageRequest;
 return c?.status==='pending'?{'specialistCoverageRequest.status':status,
  'specialistCoverageRequest.resolvedAt':at,'specialistCoverageRequest.resolvedBy':by,
  'specialistCoverageRequest.resolutionNote':note}:{};
}
export async function ensureCoverageNotice(ctx,job){
 const c=job.specialistCoverageRequest;
 if(!c?.id||!c.noticePending)return;
 const {db,rootEmail,uid,now}=ctx,kind='specialist_coverage',ref=c.id;
 const filter={accountId:rootEmail,kind,ref};
 try{await db.notifications.updateOne(filter,{$setOnInsert:{id:uid('NT'),accountId:rootEmail,kind,ref,
  caseRef:job.id,message:(c.source==='ips_delivery'?'IPS Academic Delivery escalated a documented progress concern on ':'A Specialist reported a deadline or capacity concern on ')+job.id+'. Review the private case.',
  read:false,createdAt:c.createdAt||now(),deliveryProjectionPending:true}},{upsert:true})}
 catch(err){if(err?.code!==11000)throw err}
 const notice=await db.notifications.findOne(filter);
 if(!notice)throw Error('Coverage notice was not persisted.');
 if(notice.deliveryProjectionPending){await ensureDeliveryProjection(db,escalationJob(ctx,notice));
  await db.notifications.updateOne({id:notice.id},{$set:{deliveryProjectionPending:false}})}
 await db.projects.updateOne({id:job.id,'specialistCoverageRequest.id':c.id},{$set:{'specialistCoverageRequest.noticePending':false}});
}
// Shared authoritative availability query. Filter occupied capacity before
// applying the directory limit. Feasibility counts the entire eligible set.
export const availableSpecialistStages=(services,tools=[])=>[
   {$match:{role:'specialist',verified:true,approved:true,status:'active',
    availabilityStatus:{$in:['available','limited']},
    specialistAgreementVersion:SPECIALIST_AGREEMENT_VERSION,
    maxConcurrentCases:{$type:'number',$gt:0,$lte:Number.MAX_SAFE_INTEGER},
    ...(services.length?{expertise:{$all:services}}:{}),...(tools.length?{approvedTools:{$all:tools,$type:'array'}}:{})}},
   {$match:{$expr:{$eq:['$maxConcurrentCases',{$trunc:'$maxConcurrentCases'}]}}},
   {$set:{reservedCount:{$ifNull:['$activeAssignments',0]}}},
   {$match:{reservedCount:{$type:'number',$gte:0}}},
   {$lookup:{from:'academic_commissions',localField:'id',foreignField:'specialistId',
    pipeline:[{$match:{status:{$nin:['completed','cancelled','closed']}}},{$count:'count'}],
    as:'activeCases'}},
   {$set:{occupied:{$max:['$reservedCount',{$ifNull:[{$arrayElemAt:['$activeCases.count',0]},0]}]}}},
   {$match:{$expr:{$gt:['$maxConcurrentCases','$occupied']}}},
];
export async function availableSpecialists(db,services,tools=[]){
 return db.accounts.aggregate([...availableSpecialistStages(services,tools),
   {$sort:{name:1,id:1}},{$limit:100},
   {$project:{_id:0,id:1,name:1,expertise:{$ifNull:['$expertise',[]]},approvedTools:{$ifNull:['$approvedTools',[]]},availabilityStatus:1,
    maxConcurrentCases:1,activeAssignments:'$occupied',
    availableSlots:{$subtract:['$maxConcurrentCases','$occupied']},
    turnaroundDays:{$ifNull:['$turnaroundDays',0]}}}
 ]).toArray();
}
export async function scopeFeasibility(ctx,record,deadline,at=ctx.now()){
 const services=requiredServiceIds(record),tools=requiredToolIds(record);
 if(!services||!tools)return null;
 const today=at.toISOString().slice(0,10);
 const date=deadline||'';
 const due=date?new Date(date+'T00:00:00.000Z'):null;
 if(date&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
  !Number.isFinite(due.getTime())||due.toISOString().slice(0,10)!==date))return null;
 const days=due?Math.round((due.getTime()-Date.parse(today+'T00:00:00.000Z'))/86400000):null;
 const validDays={$and:[{$isNumber:'$turnaroundDays'},{$gte:['$turnaroundDays',1]},
  {$lte:['$turnaroundDays',60]}]};
 const rows=await ctx.db.accounts.aggregate([...availableSpecialistStages(services,tools),
  {$group:{_id:null,availableCount:{$sum:1},
   declaredTurnaroundCount:{$sum:{$cond:[validDays,1,0]}},
   normalTurnaroundFits:{$sum:{$cond:[{$and:[validDays,
    {$lte:['$turnaroundDays',days??0]}]},1,0]}},
   earliestNormalDays:{$min:{$cond:[validDays,'$turnaroundDays',61]}}}}
 ]).toArray();
 const row=rows[0]||{};
 return {serviceIds:services,requiredTools:tools,deadline:date,calendarDaysRemaining:days,
  availableCount:row.availableCount||0,
  normalTurnaroundFits:date?(row.normalTurnaroundFits||0):null,
  unknownTurnaroundCount:(row.availableCount||0)-(row.declaredTurnaroundCount||0),
  earliestNormalDays:row.earliestNormalDays&&row.earliestNormalDays<=60?row.earliestNormalDays:null,
  checkedAt:at};
}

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
  {$in:['$serviceId',{$cond:[{$isArray:'$$s.expertise'},'$$s.expertise',[]]}]},
  {$setIsSubset:[{$cond:[{$isArray:'$serviceIds'},'$serviceIds',['$serviceId']]},
   {$cond:[{$isArray:'$$s.expertise'},'$$s.expertise',[]]}]},
  {$or:[{$eq:[{$type:'$requiredTools'},'missing']},{$isArray:'$requiredTools'}]},
  {$setIsSubset:[{$cond:[{$isArray:'$requiredTools'},'$requiredTools',[]]},{$cond:[{$isArray:'$$s.approvedTools'},'$$s.approvedTools',[]]}]}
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
