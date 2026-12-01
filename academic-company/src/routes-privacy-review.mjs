// Reviewed privacy decisions and bounded, account-owned data copies.
// A review is not an executed erasure, legal conclusion, or complete subject-access disclosure.
import {checkPassword} from './security.mjs';
import {exactField} from './case-lifecycle.mjs';
export const privacyCopyScope='account_profile_and_current_submitted_briefs_v1';
export function privacyReviewAllowed(actor,item){
 return !!item?.contactVerified&&item.category==='privacy_request'&&
  (actor?.role==='root'||actor?.role==='manager'&&actor.department==='governance'&&item.assignedTo===actor.id);
}
export function reviewOutcome(item,decision,summary,evidence){
 if(typeof summary!=='string'||summary.length<25||summary.length>2000||
    typeof evidence!=='string'||evidence.length>300)return null;
 if(decision==='copy_ready'&&item.sourceAccountId&&['access','portability'].includes(item.rightType))
  return {decision,summary,evidence,copyScope:privacyCopyScope,automaticErasure:false};
 if(decision==='retention_assessment'&&item.rightType==='erasure'&&evidence.length>=8)
  return {decision,summary,evidence,automaticErasure:false,disposalAuthorized:false};
 if(decision==='further_review')
  return {decision,summary,evidence,automaticErasure:false};
 return null;
}
export function portableProfile(a){
 // Explicit field allowlist, not a shallow copy of the account database row.
 return {accountId:a.id,role:a.role,username:a.username||'',name:a.name||'',email:a.email,
  institution:a.role==='student'?(a.institution||''):undefined,
  qualification:a.role==='specialist'?(a.qualification||''):undefined,
  experience:a.role==='specialist'?(a.experience||''):undefined,
  disciplines:a.role==='specialist'?(a.disciplines||''):undefined,
  languages:a.role==='specialist'?(a.languages||''):undefined,
  expertise:a.role==='specialist'?(a.expertise||[]).filter(x=>typeof x==='string'):undefined,
  contactPreference:a.contactPreference||'workspace',createdAt:a.createdAt,
  privacyConsentAt:a.privacyConsentAt,privacyNoticeVersion:a.privacyNoticeVersion,
  specialistAgreementVersion:a.specialistAgreementVersion||undefined,
  specialistAgreementAcceptedAt:a.specialistAgreementAcceptedAt};
}
export function portableBrief(q){
 return {reference:q.id,serviceId:q.serviceId,academicLevel:q.academicLevel,subject:q.subject,
  requirements:q.requirements,institutionGuidance:q.institutionGuidance,deadline:q.deadline,
  contactChannel:q.contactChannel,createdAt:q.createdAt,status:q.status,
  academicIntegrityVersion:q.academicIntegrityVersion,privacyNoticeVersion:q.privacyNoticeVersion};
}
export function registerPrivacyReviewRoutes(ctx){
 const {app,db,authorize,wrap,audit,now,uid,throttle,notify}=ctx;
 app.post('/api/administration/public-contacts/:id/privacy-review',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',contactVerified:true});
  if(!privacyReviewAllowed(req.actor,item))return res.status(403).json({error:'This privacy review is outside your assigned authority.'});
  const summary=String(req.body?.summary||'').trim(),evidence=String(req.body?.evidence||'').trim();
  const outcome=reviewOutcome(item,String(req.body?.decision||''),summary,evidence);
  if(!outcome)return res.status(400).json({error:'Choose an applicable review outcome and record the reason. Retention assessment requires an evidence reference; no disposal is authorized.'});
  const version=Number(req.body?.reviewVersion);
  if(!Number.isSafeInteger(version)||version!==(item.privacyReview?.version||0))
   return res.status(409).json({error:'Privacy review changed. Refresh before deciding.'});
  const review={id:uid('PRIV-REVIEW'),version:version+1,...outcome,at:now(),by:req.actor.id};
  const changed=await db.publicContacts.findOneAndUpdate({id:item.id,category:'privacy_request',contactVerified:true,
   assignedTo:exactField(item,'assignedTo'),privacyReview:exactField(item,'privacyReview')},
   {$set:{privacyReview:review,updatedAt:review.at},$push:{privacyReviewHistory:review}},
   {returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Privacy case changed during review.'});
  await audit(req.actor,'academic_privacy_review_recorded',item.id,{decision:review.decision,version:review.version,automaticErasure:false});
  if(item.sourceAccountId)await notify(item.sourceAccountId,'IPS recorded a privacy review. Open your private account privacy requests for the outcome.','privacy_request');
  res.json({success:true,decision:review.decision,version:review.version,noAutomaticDeletion:true});
 }));
 app.post('/api/profile/privacy-requests/:id/copy',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist']))return;
  if(req.rootOperatorId)return res.status(403).json({error:'Only the account holder may retrieve this personal data copy.'});
  if(await throttle.limited(req,'academic-personal-copy',5))return res.status(429).json({error:'Please wait before requesting another private copy.'});
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',contactVerified:true,
   sourceAccountId:req.actor.id,'privacyReview.decision':'copy_ready','privacyReview.copyScope':privacyCopyScope});
  if(!item)return res.status(403).json({error:'A reviewed personal data copy is not available for this account.'});
  const password=String(req.body?.password||'');
  if(!password||password.length>128)return res.status(400).json({error:'Confirm your current account password.'});
  const a=await db.accounts.findOne({id:req.actor.id,role:req.actor.role,status:'active',verified:true});
  if(!a||!checkPassword(password,a.passwordHash))return res.status(403).json({error:'Confirm your current account password.'});
  const page=Number(req.body?.page||1);
  if(!Number.isSafeInteger(page)||page<1||page>10000)return res.status(400).json({error:'Choose a valid copy page.'});
  const briefs=a.role==='student'?await db.quotes.find({studentId:a.id}).sort({createdAt:1,id:1}).skip((page-1)*25).limit(26).toArray():[];
  // A concurrent review change revokes access to the prior approved scope.
  const current=await db.publicContacts.findOne({id:item.id,sourceAccountId:a.id,'privacyReview.id':item.privacyReview.id});
  if(!current)return res.status(409).json({error:'Privacy review changed. Refresh your request.'});
  await audit(req.actor,'academic_personal_data_copy_authorized',item.id,{scope:privacyCopyScope,page,reviewId:item.privacyReview.id});
  res.set('Cache-Control','private,no-store');
  res.json({format:'IPS personal data copy v1',scope:privacyCopyScope,reference:item.id,
   scopeNotice:'This copy includes your current profile and, for Students, your own submitted academic briefs. Additional records, correspondence and file copies are handled through the separate Governance review.',
   page,hasNext:briefs.length>25,profile:portableProfile(a),submittedBriefs:briefs.slice(0,25).map(portableBrief)});
 }));
}
