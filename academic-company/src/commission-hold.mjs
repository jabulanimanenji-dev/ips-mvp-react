// An operational hold is not a new contract, cancellation, refund or payment.
// Preserve the exact stage and responsibility; only an authorized review can resume.
import {exactField} from './case-lifecycle.mjs';
import {caseStaffScope} from './case-access.mjs';
export const holdableStates=['awaiting_payment_integration','ready_for_assignment',
 'specialist_assigned','root_in_progress','qa_pending','client_delivery',
 'correction_requested','student_revision_requested'];
export const visibleHoldStage=p=>p?.status==='on_hold'?p.operationalHold?.previousStatus:p?.status;
export function holdAuthority(actor,p){
 return actor?.role==='root'||actor?.role==='manager'&&
 ['client_relations','academic_delivery','quality_assurance'].includes(actor.department)&&caseStaffScope(actor,p);
}
export function holdTransition(p,actor,decision,reason,at,holdId,expectedState,expectedHoldId){
 if(!p||!holdAuthority(actor,p)||p.status!==expectedState||typeof reason!=='string'||
  reason.trim().length<15||reason.length>1200)return null;
 const filter={id:p.id,status:p.status,paymentStatus:exactField(p,'paymentStatus'),
  specialistId:exactField(p,'specialistId'),revisionCount:exactField(p,'revisionCount'),
  pendingFileId:exactField(p,'pendingFileId'),releasedFileId:exactField(p,'releasedFileId'),
  coordinatorId:exactField(p,'coordinatorId'),deliveryOwnerId:exactField(p,'deliveryOwnerId'),
  qaOwnerId:exactField(p,'qaOwnerId')};
 if(decision==='pause'){
  if(!holdableStates.includes(p.status)||p.operationalHold||expectedHoldId||!holdId)return null;
  const hold={id:holdId,previousStatus:p.status,previousPaymentStatus:p.paymentStatus,
   by:actor.id,at,reason};
  return {filter:{...filter,operationalHold:{$exists:false}},update:{$set:{status:'on_hold',operationalHold:hold,updatedAt:at},
   $push:{holdHistory:{...hold,action:'pause'}}}};
 }
 const h=p.operationalHold;
 if(decision!=='resume'||p.status!=='on_hold'||!h||h.id!==expectedHoldId||
  !holdableStates.includes(h.previousStatus)||h.previousPaymentStatus!==p.paymentStatus||
  h.previousStatus!=='awaiting_payment_integration'&&p.paymentStatus==='not_collected')return null;
 return {filter:{...filter,'operationalHold.id':h.id,'operationalHold.previousStatus':h.previousStatus},
  update:{$set:{status:h.previousStatus,updatedAt:at},$unset:{operationalHold:''},
   $push:{holdHistory:{action:'resume',holdId:h.id,restoredStatus:h.previousStatus,reason,by:actor.id,at}}}};
}
