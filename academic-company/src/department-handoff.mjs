// Departmental responsibility is separate from fulfilment and payment.
import {exactField} from './case-lifecycle.mjs';
import {caseStaffScope} from './case-access.mjs';
import {visibleHoldStage} from './commission-hold.mjs';
const terminal=new Set(['completed','cancelled','closed']);
const deliveryStates=new Set(['ready_for_assignment','awaiting_specialist_acceptance',
 'specialist_assigned','root_in_progress','qa_pending','client_delivery',
 'correction_requested','student_revision_requested']);
const qualityStates=new Set(['qa_pending','client_delivery','correction_requested','student_revision_requested']);
export const departments=Object.freeze({
 client_relations:{field:'coordinatorId',managerField:'coordinatorManagerId'},
 academic_delivery:{field:'deliveryOwnerId',managerField:'deliveryManagerId'},
 quality_assurance:{field:'qaOwnerId',managerField:'qaManagerId'}
});
export function caseCoveragePolicy(job,department){
 if(!job||!Object.hasOwn(departments,department)||terminal.has(job.status))return null;
 const stage=visibleHoldStage(job);
 if(department==='academic_delivery'&&(!deliveryStates.has(stage)||job.paymentStatus==='not_collected'))return null;
 if(department==='quality_assurance'&&(!qualityStates.has(stage)||job.paymentStatus==='not_collected'))return null;
 return departments[department];
}
export function managerMayTransfer(actor,job,department){
 return actor?.role==='root'||actor?.role==='manager'&&actor.department===department&&caseStaffScope(actor,job);
}
export function replacementFilter(actor,department){
 const filter={role:{$in:['manager','staff']},department,verified:true,status:'active'};
 if(actor.role!=='root')filter.$or=[{id:actor.id},{role:'staff',managerId:actor.id}];
 return filter;
}
export function caseTransferPlan(job,department,target,actor,reason,at){
 const policy=caseCoveragePolicy(job,department);
 if(!policy||!managerMayTransfer(actor,job,department)||!target?.id||
  target.department!==department||!['manager','staff'].includes(target.role)||
  target.status!=='active'||target.verified!==true||job[policy.field]===target.id||
  actor.role!=='root'&&target.id!==actor.id&&(target.role!=='staff'||target.managerId!==actor.id))return null;
 return {filter:{id:job.id,status:job.status,paymentStatus:exactField(job,'paymentStatus'),
  [policy.field]:exactField(job,policy.field),[policy.managerField]:exactField(job,policy.managerField)},
  update:{$set:{[policy.field]:target.id,[policy.managerField]:target.role==='manager'?target.id:target.managerId||'',updatedAt:at},
   $push:{caseOwnershipHistory:{department,from:job[policy.field]||'',to:target.id,
    by:actor.id,reason,action:'department_handoff',at}}}};
}
export function financeVersion(item){
 return Number.isSafeInteger(item?.proposalVersion)&&item.proposalVersion>0?item.proposalVersion:1;
}
export function financeResponseFilter(item,actor,version){
 if(!item||item.status!=='proposed'||item.specialistId!==actor.id||
  !Number.isSafeInteger(version)||version!==financeVersion(item))return null;
 return {commissionId:item.commissionId,specialistId:actor.id,status:'proposed',
  proposalVersion:exactField(item,'proposalVersion')};
}
