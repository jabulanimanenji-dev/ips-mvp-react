// Durable account-side reservation journal. All allocation routes share this
// protocol, including the sandbox-only legacy assignment. Ambiguous writes
// retain their reservation until a worker fences the exact old job transition.
import {exactField} from './case-lifecycle.mjs';
import {activeAssignmentFilter} from './specialist-continuity.mjs';
import {expertiseQuery} from './catalogue.mjs';
import {SPECIALIST_AGREEMENT_VERSION} from './specialist-agreement.mjs';
export const noReservations={'allocationReservations.0':{$exists:false}};
export function reservationFilter(job,r){
 return r.mode==='offer'?{id:job.id,status:'awaiting_specialist_acceptance',
  assignmentVersion:r.version,'assignmentOffer.specialistId':r.specialistId}:
  {id:job.id,status:'ready_for_assignment',specialistId:'',
   allocationFence:r.fencePresent?r.fence:{$exists:false},
   assignmentVersion:r.assignmentVersionPresent?r.assignmentVersion:{$exists:false}};
}
export function reservationFor(ctx,job,specialistId,mode){
 const at=ctx.now();
 return {id:ctx.uid('RES'),commissionId:job.id,specialistId,mode,
  ...(mode==='offer'?{version:job.assignmentVersion}:{
   fencePresent:Object.hasOwn(job,'allocationFence'),fence:job.allocationFence??null,
   assignmentVersionPresent:Object.hasOwn(job,'assignmentVersion'),assignmentVersion:job.assignmentVersion??null}),
  createdAt:at,expiresAt:new Date(at.getTime()+120000)};
}
// Never lower a counter while a reservation is in flight. A revision CAS
// prevents a concurrent allocation from being erased by a stale count.
export async function syncSpecialistCapacity(ctx,id){
 for(let attempt=0;attempt<5;attempt++){
  const a=await ctx.db.accounts.findOne({id,role:'specialist'});
  if(!a||a.allocationReservations?.length)return a;
  const count=await ctx.db.projects.countDocuments(activeAssignmentFilter(id));
  if(a.activeAssignments===count)return a;
  const changed=await ctx.db.accounts.findOneAndUpdate({id,role:'specialist',
   ...noReservations,capacityRevision:exactField(a,'capacityRevision'),
   activeAssignments:exactField(a,'activeAssignments')},
   {$set:{activeAssignments:count},$inc:{capacityRevision:1}},{returnDocument:'after'});
  if(changed)return changed;
 }
 return ctx.db.accounts.findOne({id,role:'specialist'});
}
export async function reserveSpecialistCapacity(ctx,job,id,mode){
 const eligibility=expertiseQuery(job);
 if(!eligibility)return null;
 await syncSpecialistCapacity(ctx,id);
 const r=reservationFor(ctx,job,id,mode);
 const a=await ctx.db.accounts.findOneAndUpdate({
  id,role:'specialist',status:'active',verified:true,approved:true,
  specialistAgreementVersion:SPECIALIST_AGREEMENT_VERSION,...eligibility,
  availabilityStatus:{$in:['available','limited']},
  'allocationReservations.commissionId':{$ne:job.id},
  $expr:{$lt:[{$ifNull:['$activeAssignments',0]},'$maxConcurrentCases']}
 },{$inc:{activeAssignments:1,capacityRevision:1},$push:{allocationReservations:r}},
 {returnDocument:'after'});
 return a?r:null;
}
export async function releaseReservation(ctx,r){
 await ctx.db.accounts.updateOne({id:r.specialistId,'allocationReservations.id':r.id},
  {$pull:{allocationReservations:{id:r.id}},$inc:{capacityRevision:1}});
 return syncSpecialistCapacity(ctx,r.specialistId);
}
export function acceptedAgreement(job,offer,at){
 return {specialistId:offer.specialistId,version:offer.version,
  feeMinor:offer.feeMinor,currency:job.currency||'PLN',terms:offer.terms,
  offeredBy:offer.createdBy,acceptedAt:at};
}
export function preservedAssignmentFeeTotal(job){
 let total=0,last=0;
 for(const row of job.assignmentReplacementHistory||[]){
  const a=row.feeAgreement;
  if(!a||!Number.isSafeInteger(a.version)||a.version<=last||!Number.isSafeInteger(a.feeMinor)||a.feeMinor<1||!row.compensationRecordId)return null;
  total+=a.feeMinor;last=a.version;
  if(!Number.isSafeInteger(total))return null;
 }
 return total;
}
export async function ensureAcceptedFee(ctx,job){
 const a=job.acceptedAssignment,prior=preservedAssignmentFeeTotal(job);
 if(!a?.specialistId||!Number.isSafeInteger(a.version)||a.version<1||
  !Number.isSafeInteger(a.feeMinor)||a.feeMinor<1||prior===null||a.feeMinor+prior>job.priceMinor||
  a.currency!=='PLN'||typeof a.terms!=='string'||a.terms.length<20||!a.acceptedAt)
  throw Error('Authentic accepted Specialist fee evidence is required.');
 const {db,uid,now}=ctx;
 // A replacement is a distinct fee obligation. Never rewrite the first
 // commission-level record or relax its original unique index.
 const replaced=job.assignmentReplacementHistory||[];
 if(replaced.length&&a.version<=replaced.at(-1).feeAgreement.version)throw Error('Replacement agreement version is not newer.');
 // Historical accepted obligations must still correspond to the exact durable
 // records, not only to a copied history snapshot.
 for(const [i,h] of replaced.entries()){
  const prior=h.feeAgreement,ledger=i===0?db.compensation:db.replacementCompensation;
  const record=await ledger.findOne({id:h.compensationRecordId,commissionId:job.id,specialistId:prior.specialistId,
   assignmentVersion:prior.version,status:'accepted',proposedFeeMinor:prior.feeMinor,currency:prior.currency});
  if(!record||record.reason!==prior.terms)throw Error('Preserved Specialist fee record is absent or inconsistent.');
 }
 const ledger=replaced.length?db.replacementCompensation:db.compensation;
 const key=replaced.length?{commissionId:job.id,assignmentVersion:a.version}:{commissionId:job.id};
 try{await ledger.updateOne(key,{$setOnInsert:{
  id:uid('IPS-COMP'),commissionId:job.id,specialistId:a.specialistId,
  proposedFeeMinor:a.feeMinor,currency:a.currency,status:'accepted',reason:a.terms,
  proposedBy:a.offeredBy,acceptedAt:a.acceptedAt,respondedAt:a.acceptedAt,
  assignmentVersion:a.version,createdAt:a.acceptedAt,updatedAt:now()
 }},{upsert:true})}catch(err){if(err?.code!==11000)throw err}
 const record=await ledger.findOne(key);
 if(!record||record.specialistId!==a.specialistId||record.proposedFeeMinor!==a.feeMinor||
  record.currency!==a.currency||record.status!=='accepted'||record.reason!==a.terms||
  record.assignmentVersion!==undefined&&record.assignmentVersion!==a.version)
  throw Error('Existing Specialist agreement differs from the accepted assignment; preserve it for governance review.');
 await db.projects.updateOne({id:job.id,'acceptedAssignment.version':a.version,
  'acceptedAssignment.specialistId':a.specialistId},{$set:{assignmentFeeProjectionPending:false}});
 return record;
}
// Only the exact old transition is fenced. If it already won, its durable
// accepted assignment is retained; no accepted work is cancelled by recovery.
export async function recoverExpiredReservation(ctx,r){
 if(!r?.id||!r.commissionId||!r.specialistId||!['offer','legacy_sandbox'].includes(r.mode)||
  r.mode==='offer'&&(!Number.isSafeInteger(r.version)||r.version<1)||
  r.mode==='legacy_sandbox'&&(typeof r.fencePresent!=='boolean'||typeof r.assignmentVersionPresent!=='boolean')||
  !(r.expiresAt instanceof Date))throw Error('Malformed Specialist reservation; preserve for governance review.');
 if(r.expiresAt>ctx.now())return false;
 const filter=reservationFilter({id:r.commissionId},r),at=ctx.now();
 const update=r.mode==='offer'?
  {$set:{status:'ready_for_assignment',updatedAt:at},$unset:{assignmentOffer:''},
   $push:{assignmentHistory:{specialistId:r.specialistId,version:r.version,
    decision:'withdrawn_after_interrupted_acceptance',reason:'Expired unconfirmed allocation reservation',at}}}:
  {$set:{allocationFence:r.id,updatedAt:at}};
 // A write error is ambiguous; leave the journal intact for another attempt.
 const fenced=await ctx.db.projects.findOneAndUpdate(filter,update,{returnDocument:'after'});
 if(fenced&&r.mode==='offer'){
  await ctx.audit({id:'system',role:'system'},'academic_interrupted_allocation_recovered',r.commissionId,{reservationId:r.id});
  await ctx.notify(ctx.rootEmail,'An interrupted Specialist offer for '+r.commissionId+' requires fresh allocation.','assignment');
 }
 await releaseReservation(ctx,r);
 return true;
}
export async function recoverSpecialistCapacityBatch(ctx,after='',onIncident=async()=>{}){
 const query={role:'specialist',...(after?{id:{$gt:after}}:{})};
 const rows=await ctx.db.accounts.find(query).sort({id:1}).limit(50).toArray();
 for(const a of rows){
  try{
   for(const r of a.allocationReservations||[])await recoverExpiredReservation(ctx,r);
   await syncSpecialistCapacity(ctx,a.id);
  }catch{await onIncident('capacity_recovery_error',a.id,'Specialist reservation reconciliation requires IPS Governance review: '+a.id);}
 }
 return rows.length===50?rows.at(-1).id:'';
}
