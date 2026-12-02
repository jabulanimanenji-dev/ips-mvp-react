// Quote decisions bind consent to the displayed written version. Projection of
// the accepted quote to a commission and billing preparation is idempotent and
// resumable after a worker crash. Neither operation constitutes payment.
import {ensureBillingRecord} from './routes-finance.mjs';
import {exactField} from './case-lifecycle.mjs';
import {requiredServiceIds,requiredToolIds} from './catalogue.mjs';
export const reviewedVersion=q=>Number.isSafeInteger(q?.offerVersion)&&q.offerVersion>0?q.offerVersion:
 q&&(!Object.hasOwn(q,'offerVersion')||q.offerVersion===null)?1:0;
export function quoteDecisionPlan(q,actor,decision,version,at,rootOperatorId){
 if(q?.status!=='offered'||q.studentId!==actor.id||q.scopeDecision!=='approved'||
  !['accept','decline'].includes(decision)||!Number.isSafeInteger(version)||version<1||
  reviewedVersion(q)!==version||
  q.expires&&q.expires<at.toISOString().slice(0,10)||
  (q.deliveryDeadline??q.deadline)&&(q.deliveryDeadline??q.deadline)<at.toISOString().slice(0,10))return null;
 const accepted=decision==='accept';
 return {filter:{id:q.id,studentId:actor.id,status:'offered',scopeDecision:'approved',
  offerVersion:exactField(q,'offerVersion'),expires:exactField(q,'expires'),
  deliveryDeadline:exactField(q,'deliveryDeadline'),deadline:exactField(q,'deadline'),
  serviceId:exactField(q,'serviceId'),serviceIds:exactField(q,'serviceIds'),requiredTools:exactField(q,'requiredTools')},
  update:{$set:{status:accepted?'accepted':'declined',clientDecisionAt:at,
   clientDecisionOfferVersion:version,decisionActorId:rootOperatorId||actor.id,updatedAt:at,
   ...(accepted?{acceptedOfferVersion:version,commissionProjectionPending:true}:{}),
   ...(rootOperatorId?{rootEvaluationDecision:true}:{})}}};
}
export function sameQuoteDecision(q,actor,decision,version){
 if(!q||q.studentId!==actor.id||q.status!==(decision==='accept'?'accepted':'declined'))return false;
 const recorded=q.clientDecisionOfferVersion||(decision==='accept'?q.acceptedOfferVersion:0)||reviewedVersion(q);
 return Number.isSafeInteger(version)&&version>0&&recorded===version;
}
export async function ensureAcceptedCommission(ctx,q){
 const {db,now,uid,rootEmail}=ctx;
 const version=q?.acceptedOfferVersion||reviewedVersion(q);
 if(q?.status!=='accepted'||!q.studentId||!Number.isSafeInteger(version)||version<1||
  !q.clientDecisionAt||q.scopeDecision!=='approved'||!Number.isSafeInteger(q.priceMinor)||
  q.priceMinor<1||q.currency!=='PLN')throw Error('An authentic accepted quote snapshot is required.');
 const scope=requiredServiceIds(q),tools=requiredToolIds(q);
 if(!scope||!tools)throw Error('Accepted quotation service scope is invalid; preserve for governance review.');
 let project=await db.projects.findOne({quoteId:q.id});
 if(!project){
  const owner=await db.accounts.findOne({id:q.assignedTo||'',role:{$in:['manager','staff']},
   department:'client_relations',verified:true,status:'active'},{projection:{id:1,role:1,managerId:1}});
  const at=now();
  const proposed={id:uid('IPS-A'),quoteId:q.id,studentId:q.studentId,specialistId:'',
   acceptedOfferVersion:version,acceptedTerms:q.terms||'',acceptedQuoteAt:q.clientDecisionAt,
   serviceId:q.serviceId,serviceName:q.serviceName,academicLevel:q.academicLevel,
   ...(scope.length>1?{serviceIds:scope}:{}),...(tools.length?{requiredTools:tools}:{}),
   ...(q.priorCommissionId?{priorCommissionId:q.priorCommissionId,engagementType:q.engagementType}:{}),
   subject:q.subject,requirements:q.requirements,deliverables:q.deliverables,
   deadline:q.deliveryDeadline??q.deadline,requestedDeadline:q.deadline||'',priceMinor:q.priceMinor,currency:q.currency,
   status:'awaiting_payment_integration',paymentStatus:'not_collected',
   milestones:[{name:'Academic scope and quotation',status:'complete',at:q.clientDecisionAt},
    {name:'Commission/payment verification',status:'blocked',at},
    {name:'Specialist assignment',status:'pending',at},
    {name:'Academic quality assurance',status:'pending',at},
    {name:'Secure final delivery',status:'pending',at}],
   revisionCount:0,revisionAllowance:q.revisionAllowance??1,
   coordinatorId:owner?.id||rootEmail,coordinatorManagerId:owner?.role==='staff'?owner.managerId||'':owner?.id||'',
   deliveryOwnerId:'',deliveryManagerId:'',qaOwnerId:'',qaManagerId:'',
   assignedBy:'',qaReviewer:'',createdAt:at,updatedAt:at};
  try{await db.projects.updateOne({quoteId:q.id},{$setOnInsert:proposed},{upsert:true})}
  catch(err){if(err?.code!==11000)throw err}
  project=await db.projects.findOne({quoteId:q.id});
 }
 if(!project||project.studentId!==q.studentId||project.priceMinor!==q.priceMinor||
  project.currency!==q.currency||String(project.priorCommissionId||'')!==String(q.priorCommissionId||'')||
  (q.priorCommissionId&&project.engagementType!==q.engagementType)||JSON.stringify(requiredServiceIds(project))!==JSON.stringify(scope)||
  JSON.stringify(requiredToolIds(project))!==JSON.stringify(tools)||
  project.acceptedOfferVersion&&project.acceptedOfferVersion!==version)
  throw Error('Accepted quotation and preserved commission disagree; governance review required.');
 await ensureBillingRecord(db,project,now,uid);
 if(project.status==='cancelled'&&project.paymentStatus==='not_collected'){
  await reconcileUnpaidWithdrawal(ctx,project);
  return project;
 }
 // Finance already has a durable queue item. Deduplicate the additional Root
 // workspace notice using the existing unique account/kind/ref index.
 const notice={id:uid('NT'),accountId:rootEmail,kind:'finance',ref:q.id,
  message:'Accepted academic quotation '+q.id+' awaits commissioned payment capability',
  read:false,createdAt:now()};
 try{await db.notifications.updateOne({accountId:rootEmail,kind:'finance',ref:q.id},
  {$setOnInsert:notice},{upsert:true})}catch(err){if(err?.code!==11000)throw err}
 await db.quotes.updateOne({id:q.id,status:'accepted',studentId:q.studentId},
  {$set:{acceptedOfferVersion:version,commissionProjectionPending:false,commissionReference:project.id}});
 return project;
}
export async function reconcileUnpaidWithdrawal(ctx,p){
 const {db,now,uid}=ctx;
 if(p?.status!=='cancelled'||p.paymentStatus!=='not_collected'||!p.cancelledAt)
  throw Error('Only a recorded unpaid withdrawal may be reconciled.');
 await ensureBillingRecord(db,p,now,uid);
 await db.quotes.updateOne({id:p.quoteId,studentId:p.studentId,status:'accepted'},
  {$set:{status:'withdrawn',withdrawalAt:p.cancelledAt,withdrawalReason:p.cancelReason||'',
   updatedAt:p.cancelledAt,commissionProjectionPending:false}});
 await db.projects.updateOne({id:p.id,status:'cancelled',paymentStatus:'not_collected'},
  {$set:{withdrawalProjectionPending:false}});
}
