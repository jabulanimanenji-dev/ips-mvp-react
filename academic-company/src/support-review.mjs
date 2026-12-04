import {incidentChoices} from './security-incident.mjs';
// Confidential escalation uses the existing support case and conversation.
// Governance managers receive only cases explicitly assigned after conflict review.
export const reviewCategories=['employee_conduct','specialist_conduct','confidentiality','suspected_fraud','serious_complaint','higher_level_review','quality_dispute','authorship_dispute',...Object.keys(incidentChoices)];
export const artifactReview=category=>['quality_dispute','authorship_dispute'].includes(category);
export const ordinarySupport={independentReview:{$exists:false}};
export const independentSupport={independentReview:{$exists:true}};
export const assignedOrUnowned=a=>({$or:[{assignedTo:a.id},{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]});
export const excluded=(t,id)=>(t.independentReview?.excludedActorIds||[]).includes(id);
export const reviewDepartment=t=>t.independentReview?.category==='quality_dispute'?'quality_assurance':'governance';
export const reviewActor=(a,t)=>!!a&&!!t.independentReview&&a.id!==t.ownerId&&t.assignedTo===a.id&&!excluded(t,a.id)&&
 (a.role==='root'||a.role==='manager'&&a.department===reviewDepartment(t));
export function supportFilter(a){
 if(a.role==='root')return {};
 const owner={ownerId:a.id};
 if(a.role==='manager'&&a.department==='client_relations')return {$or:[owner,ordinarySupport]};
 if(a.role==='staff'&&a.department==='client_relations')return {$or:[owner,{...ordinarySupport,...assignedOrUnowned(a)}]};
 if(a.role==='manager'&&['governance','quality_assurance'].includes(a.department))return {$or:[owner,{...independentSupport,assignedTo:a.id,
  'independentReview.category':a.department==='quality_assurance'?'quality_dispute':{$ne:'quality_dispute'},
  'independentReview.excludedActorIds':{$ne:a.id}}]};
 return owner;
}
export function canSeeSupport(a,t){
 return !!a&&(a.role==='root'||a.id===t.ownerId||(t.independentReview?reviewActor(a,t):
  ['manager','staff'].includes(a.role)&&a.department==='client_relations'));
}
export const reviewFence=t=>t.independentReview?{...independentSupport,assignedTo:t.assignedTo||''}:ordinarySupport;
export const priorParticipants=t=>[...new Set([t.assignedTo,...(t.replies||[]).filter(r=>['root','manager','staff'].includes(r.role)).map(r=>r.actorId)].filter(Boolean))];
export function supportView(t,a){
 if(!t.independentReview||a.role==='root'&&(!t.securityIncident||!excluded(t,a.id))||reviewActor(a,t))return t;
 const {excludedActorIds,assignmentReason,...safe}=t.independentReview;
 // The same private conflict assessment is also recorded in ownership history.
 // Do not leak it through that adjacent projection to the reporting account.
 const ownershipHistory=(t.ownershipHistory||[]).map(({reason,...entry})=>({...entry,reason:'Responsibility change recorded by IPS.'}));
 const {fraudPreservation,supportContext,financeReferral,securityIncident,...visible}=t;
 const {filedQaReviewer,...safeContext}=supportContext||{};
 return {...visible,...(securityIncident?{securityIncident:{status:securityIncident.status}}:{}),...(financeReferral?{financeReferral:{disputeId:financeReferral.disputeId}}:{}),...(supportContext?{supportContext:safeContext}:{}),independentReview:safe,ownershipHistory,...(fraudPreservation?{evidencePreserved:{id:fraudPreservation.id,at:fraudPreservation.at,sha256:fraudPreservation.sha256}}:{})};
}
