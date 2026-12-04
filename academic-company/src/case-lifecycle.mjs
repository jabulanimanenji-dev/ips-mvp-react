// Pure transition plans: approval, release pointer and milestone state
// must be committed in one compare-and-set on the actual commission.
export const exactField=(row,key)=>Object.hasOwn(row,key)?row[key]:{$exists:false};
// All asynchronous document writers must fence the exact assignment and
// current artifact. A Specialist may leave and subsequently accept the same
// case again: actor, state and revision alone are not a sufficient CAS.
export const assignmentWorkFence=row=>({
 assignmentVersion:exactField(row,'assignmentVersion'),
 specialistId:exactField(row,'specialistId'),fulfilmentMode:exactField(row,'fulfilmentMode'),
 revisionCount:exactField(row,'revisionCount'),paymentStatus:exactField(row,'paymentStatus'),
 pendingFileId:exactField(row,'pendingFileId')
});
export const documentAssignment=row=>Number.isSafeInteger(row.assignmentVersion)?
 {assignmentVersion:row.assignmentVersion}:{};
export function updatedMilestones(row,changes,at){
 return Array.isArray(row.milestones)?row.milestones.map(m=>
  Object.hasOwn(changes,m.name)?{...m,status:changes[m.name],at}:m):[];
}
export function studentDocumentVisible(row,file){
 return !!row&&!!file&&file.commissionId===row.id&&
  (file.purpose==='reference'||file.kind==='client_reference'||
   [row.releasedFileId,...(row.releasedFileHistory||[])].filter(Boolean).includes(file.id));
}
// A newly assigned Specialist receives client references, prior approved
// releases and their own submissions, not an earlier professional's private drafts.
export function specialistDocumentVisible(row,file,specialistId){
 if(!row||!file||row.specialistId!==specialistId||file.commissionId!==row.id)return false;
 return !row.assignmentReplacementHistory?.length||studentDocumentVisible(row,file)||
  file.specialistId===specialistId||file.uploadedBy===specialistId;
}
// A decision must name the actual immutable document presented to the reviewer.
export const reviewedArtifactMatches=(requested,current)=>typeof requested==='string'&&requested.length>0&&requested===current;
export function deliverableMatches(row,file,sandbox){
 return !!row&&!!file&&typeof row.pendingFileId==='string'&&row.pendingFileId.length>0&&
  file.id===row.pendingFileId&&file.commissionId===row.id&&
  (!Object.hasOwn(file,'assignmentVersion')||file.assignmentVersion===row.assignmentVersion)&&
  (file.purpose==='deliverable'||['academic_submission','specialist_submission'].includes(file.kind))&&
  (file.scanStatus==='clean'||sandbox&&file.scanStatus==='synthetic_not_scanned');
}
// These are human review findings, not automated declarations of wrongdoing.
export const qaFindingKinds=Object.freeze(['referencing_style','unverifiable_reference','suspected_fabricated_findings','plagiarism_concern','outside_agreed_scope','document_formatting']);
export function qaFindingPlan(row,decision,input){
 const requested=input?.findings??[];
 if(!Array.isArray(requested)||requested.length>qaFindingKinds.length||
  requested.some(k=>typeof k!=='string'||!qaFindingKinds.includes(k))||
  new Set(requested).size!==requested.length)return null;
 const open=row.qaOpenFindings||null;
 if(decision==='approve'){
  if(requested.length)return null;
  if(open&&(!Array.isArray(open.kinds)||!open.kinds.length||input?.findingsResolved!==true||
   input?.priorReviewFileId!==open.lastReviewFileId))return null;
 }else if(input?.findingsResolved===true)return null;
 return {findings:[...requested],priorOpen:open};
}
export function qualityTransition(row,file,actor,decision,note,at,sandbox,reviewInput={}){
 if(row?.status!=='qa_pending'||row.paymentStatus==='not_collected'||
  !['approve','return_for_correction'].includes(decision)||
  !deliverableMatches(row,file,sandbox))return null;
 const findings=qaFindingPlan(row,decision,reviewInput);
 if(!findings)return null;
 const approved=decision==='approve';
 const qaMode=row.fulfilmentMode==='root'&&actor.role==='root'?
  'root_supervised_exception':'independent_ips_review';
 const filter={id:row.id,status:'qa_pending',...assignmentWorkFence(row),
  pendingFileId:file.id,qaOwnerId:exactField(row,'qaOwnerId'),qaOpenFindings:exactField(row,'qaOpenFindings')};
 const set={status:approved?'client_delivery':'correction_requested',
  qaReviewer:actor.id,qaDecision:decision,qaNote:note,qaMode,updatedAt:at,
  milestones:updatedMilestones(row,{'Academic quality assurance':approved?'complete':'pending',
   ...(!approved?{'Secure final delivery':'pending'}:{})},at)};
 const reviewed={fileId:file.id,sha256:file.sha256||'',assignmentVersion:row.assignmentVersion??null,
  specialistId:row.specialistId||'',revisionCount:row.revisionCount??0,decision,note,qaMode,reviewerId:actor.id,at,findings:findings.findings,
  ...(approved&&findings.priorOpen?{resolvedFindings:[...findings.priorOpen.kinds],priorReviewFileId:findings.priorOpen.lastReviewFileId}: {})};
 const unresolved=[...new Set([...(findings.priorOpen?.kinds||[]),...findings.findings])];
 if(approved){set.releasedFileId=file.id;set.deliveryReleasedAt=at}
 else if(unresolved.length)set.qaOpenFindings={kinds:unresolved,lastReviewFileId:file.id};
 return {filter,update:{$set:set,$push:{qaReviewHistory:reviewed},
  ...(approved?{$addToSet:{releasedFileHistory:file.id},$unset:{qaOpenFindings:''}}:{})},qaMode,reviewed};
}
// A submitting actor can withdraw its own current draft before QA. Retain all
// earlier approved deliveries and keep existing open QA findings actionable.
export function withdrawDraftTransition(row,file,actor,note,at){
 if(row?.status!=='qa_pending'||!file||file.id!==row.pendingFileId||
  file.commissionId!==row.id||file.id===row.releasedFileId||
  !deliverableMatches(row,file,true)||!row.paymentStatus||row.paymentStatus==='not_collected')return null;
 const ownRoot=actor?.role==='root'&&row.fulfilmentMode==='root'&&file.rootSubmission===true;
 const ownSpecialist=actor?.role==='specialist'&&row.specialistId===actor.id&&file.uploadedBy===actor.id;
 if(!ownRoot&&!ownSpecialist)return null;
 return {filter:{id:row.id,status:'qa_pending',...assignmentWorkFence(row),
  qaOwnerId:exactField(row,'qaOwnerId'),qaOpenFindings:exactField(row,'qaOpenFindings')},
  update:{$set:{status:'correction_requested',updatedAt:at,
   milestones:updatedMilestones(row,{'Academic quality assurance':'pending'},at)},
  $unset:{pendingFileId:'',qaSubmittedAt:''},
  $push:{draftWithdrawalHistory:{fileId:file.id,sha256:file.sha256||'',actorId:actor.id,note,at}}}};
}
// A mistaken active release is distinct from a client's included revisions.
// Retain the immutable artifact and prior QA decision; revoke client access
// and require an independently reviewed replacement in the same case.
export function recallDeliveryTransition(row,file,actor,note,at){
 if(row?.status!=='client_delivery'||actor?.role!=='root'||!file||
  file.id!==row.releasedFileId||file.commissionId!==row.id||
  !row.paymentStatus||row.paymentStatus==='not_collected')return null;
 return {filter:{id:row.id,status:'client_delivery',...assignmentWorkFence(row),
  releasedFileId:file.id,deliveryReleasedAt:exactField(row,'deliveryReleasedAt')},
  update:{$set:{status:'correction_requested',lastDeliveryRecallAt:at,updatedAt:at,
   milestones:updatedMilestones(row,{'Academic quality assurance':'pending','Secure final delivery':'pending'},at)},
  $unset:{pendingFileId:'',releasedFileId:'',deliveryReleasedAt:'',qaDecision:'',qaNote:'',qaReviewer:'',qaMode:''},
  $pull:{releasedFileHistory:file.id},
  $push:{deliveryRecallHistory:{fileId:file.id,sha256:file.sha256||'',actorId:actor.id,note,at}}}};
}
export function clientDecisionTransition(row,file,actor,decision,note,at,rootOperatorId){
 if(row?.status!=='client_delivery'||row.studentId!==actor.id||
  row.paymentStatus==='not_collected'||!file||file.id!==row.releasedFileId||
  file.commissionId!==row.id||!['accept','request_revision'].includes(decision))return null;
 const revision=decision==='request_revision',used=row.revisionCount??0,allowance=row.revisionAllowance??1;
 if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(allowance)||allowance<0||
  revision&&used>=allowance)return null;
 return {filter:{id:row.id,studentId:actor.id,status:'client_delivery',releasedFileId:file.id,
  revisionCount:exactField(row,'revisionCount'),revisionAllowance:exactField(row,'revisionAllowance'),
  paymentStatus:exactField(row,'paymentStatus')},
  update:{$set:{status:revision?'student_revision_requested':'completed',
   studentDecisionNote:note,updatedAt:at,revisionCount:used+(revision?1:0),
   milestones:updatedMilestones(row,{'Secure final delivery':revision?'pending':'complete',
    ...(revision?{'Academic quality assurance':'pending'}:{})},at),
   ...(rootOperatorId?{rootEvaluationDecision:true,decisionActorId:rootOperatorId}:{})}}};
}
