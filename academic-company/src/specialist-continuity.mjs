// A pending offer is not an accepted obligation. Pausing allocations or
// losing eligibility may withdraw ONLY the still-unaccepted version.
export const activeAssignmentFilter=id=>({specialistId:id,status:{$nin:['completed','cancelled','closed']}});
export const pendingOfferFilter=id=>({status:'awaiting_specialist_acceptance','assignmentOffer.specialistId':id});
export const allocationEligible=account=>!!account&&account.role==='specialist'&&account.verified===true&&
 account.approved===true&&account.status==='active'&&['available','limited'].includes(account.availabilityStatus)&&
 Number.isSafeInteger(account.maxConcurrentCases)&&account.maxConcurrentCases>0;
export async function withdrawPendingOffer(ctx,job,actor,reason,decision='withdrawn_for_coverage'){
 const offer=job?.assignmentOffer;
 if(job?.status!=='awaiting_specialist_acceptance'||!offer?.specialistId||!Number.isSafeInteger(offer.version))return null;
 const at=ctx.now?ctx.now():new Date();
 const changed=await ctx.db.projects.findOneAndUpdate({id:job.id,
  status:'awaiting_specialist_acceptance',assignmentVersion:offer.version,
  'assignmentOffer.specialistId':offer.specialistId},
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
