// Reviewed privacy decisions and bounded, account-owned data copies.
// A review is not an executed erasure, legal conclusion, or complete subject-access disclosure.
import {createHash} from 'node:crypto';
import {checkPassword} from './security.mjs';
import {exactField} from './case-lifecycle.mjs';
export const privacyCopyScope='account_profile_and_current_submitted_briefs_v1';
export const privacyRecordScope='one_reviewed_account_authored_record_v1';
export const privacyReceivedScope='one_reviewed_ips_record_addressed_to_account_v1';
const recordSources=Object.freeze({
 workroom_message:{collection:'messages',owner:'actorId',authorRole:'actorRole',prefix:'AM'},
 enquiry_message:{collection:'quoteMessages',owner:'actorId',authorRole:'actorRole',prefix:'QM'},
 direct_reply:{collection:'directMessages',owner:'fromId',authorRole:'fromRole',prefix:'DM'},
 enquiry_file:{collection:'quoteFiles',owner:'uploadedBy',authorRole:'uploadedRole',prefix:'QF',file:true},
 workroom_file:{collection:'files',owner:'uploadedBy',prefix:'AF',file:true},
 received_direct_message:{collection:'directMessages',owner:'toId',prefix:'DM',received:true},
 received_text_document:{collection:'directFiles',owner:'toId',prefix:'DMF',received:true,textDocument:true}
});
const canReviewRecord=item=>!!item?.sourceAccountId&&item.rightType==='access';
async function previewSource(db,item,kind,id,rootEmail,sandbox){
 const source=Object.hasOwn(recordSources,kind)?recordSources[kind]:null;
 if(!source||typeof id!=='string'||!new RegExp('^'+source.prefix+'-[A-Z0-9-]{4,90}$').test(id))return null;
 const person=await db.accounts.findOne({id:item.sourceAccountId,role:{$in:['student','specialist']}},
  {projection:{_id:0,id:1,role:1}});
 if(!person)return null;
 const data=await db[source.collection].findOne({id,[source.owner]:person.id,
  ...(source.authorRole?{[source.authorRole]:person.role}:{}),
  ...(source.received?{fromId:rootEmail,...(source.textDocument?{}:{fromRole:'root'})}:{}),rootAssisted:{$ne:true}},
  {projection:{_id:0,id:1,createdAt:1,...(source.textDocument?{fileData:1,mime:1,sha256:1,scanStatus:1}:
   source.file?{mime:1,filename:1,byteLength:1,sha256:1}:{body:1})}});
 if(!data)return null;
 if(source.textDocument){
  if(data.mime!=='text/plain'||!(data.scanStatus==='clean'||sandbox&&data.scanStatus==='synthetic_not_scanned'))return null;
  const stored=data.fileData;
  const bytes=Buffer.isBuffer(stored)?stored:typeof stored?.value==='function'?Buffer.from(stored.value()):null;
  if(!bytes||!bytes.length||bytes.length>32000||createHash('sha256').update(bytes).digest('hex')!==data.sha256)return null;
  let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return null;}
  if(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(body))return null;
  const preview={kind,reference:data.id,recordedAt:data.createdAt||null,body,
   sourceKind:'ips-addressed-text-document',digest:data.sha256};
  return {...preview,version:createHash('sha256').update(JSON.stringify(preview)).digest('hex')};
 }
 if(source.file&&!data.mime||!source.file&&typeof data.body!=='string')return null;
 const preview={kind,reference:data.id,recordedAt:data.createdAt||null,
  ...(source.file?{fileMetadataOnly:true,mime:data.mime,
   filename:data.filename||'',bytes:Number.isSafeInteger(data.byteLength)?data.byteLength:null,
   fingerprint:data.sha256||''}:{body:data.body})};
 return {...preview,version:createHash('sha256').update(JSON.stringify(preview)).digest('hex')};
}
function narrowedRecord(source,message){
 const approved={kind:source.kind,reference:source.reference,recordedAt:source.recordedAt};
 if(source.fileMetadataOnly)return {...approved,fileMetadataOnly:true,mime:source.mime,bytes:source.bytes};
 // A reviewer may disclose one exact excerpt, but cannot create or edit the original.
 if(typeof message!=='string'||!message.trim()||message.length>3500||!source.body.includes(message))return null;
 return {...approved,excerpt:message};
}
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
 const {app,db,authorize,wrap,audit,now,uid,throttle,notify,rootEmail,config}=ctx;
 app.post('/api/administration/public-contacts/:id/privacy-record-preview',wrap(async(req,res)=>{
  res.set('Cache-Control','private,no-store');
  if(!authorize(req,res,['root','manager']))return;
  if(await throttle.limited(req,'academic-personal-record-preview',20))return res.status(429).json({error:'Please wait before reviewing more private records.'});
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',contactVerified:true});
  if(!privacyReviewAllowed(req.actor,item)||!canReviewRecord(item))return res.status(403).json({error:'This access review is outside your assigned authority.'});
  const record=await previewSource(db,item,req.body?.kind,req.body?.reference,rootEmail,config.sandbox);
  if(!record)return res.status(404).json({error:'No eligible account-authored record matches that reference.'});
  const current=await db.publicContacts.findOne({id:item.id,category:'privacy_request',contactVerified:true,
   assignedTo:exactField(item,'assignedTo'),sourceAccountId:item.sourceAccountId,privacyReview:exactField(item,'privacyReview')},
   {projection:{_id:0,id:1}});
  if(!current)return res.status(409).json({error:'The privacy case changed during preview. Refresh before reviewing.'});
  await audit(req.actor,'academic_privacy_record_previewed',item.id,{kind:record.kind,reference:record.reference});
  res.json({record,reviewVersion:item.privacyReview?.version||0});
 }));
 app.post('/api/administration/public-contacts/:id/privacy-review',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',contactVerified:true});
  if(!privacyReviewAllowed(req.actor,item))return res.status(403).json({error:'This privacy review is outside your assigned authority.'});
  const summary=String(req.body?.summary||'').trim(),evidence=String(req.body?.evidence||'').trim();
  const decision=String(req.body?.decision||'');
  let outcome=reviewOutcome(item,decision,summary,evidence);
  if(decision==='authored_record_ready'){
   if(!canReviewRecord(item)||req.body?.checked!==true||summary.length<25||summary.length>2000||
    evidence.length<8||evidence.length>300)return res.status(400).json({error:'Confirm you reviewed the exact record and redactions, and provide a reason and evidence reference.'});
   const original=await previewSource(db,item,req.body?.kind,req.body?.reference,rootEmail,config.sandbox);
   if(!original||original.version!==req.body?.sourceVersion)
    return res.status(409).json({error:'The source record changed or is no longer eligible. Preview it again before deciding.'});
   const approved=narrowedRecord(original,req.body?.excerpt);
   if(!approved)return res.status(400).json({error:'Approve only an exact excerpt from the eligible source shown.'});
   const scope=recordSources[original.kind].received?privacyReceivedScope:privacyRecordScope;
   outcome={decision:scope===privacyReceivedScope?'received_record_ready':decision,summary,evidence,copyScope:scope,approvedRecord:approved,
    sourceVersion:original.version,automaticErasure:false};
  }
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
  await audit(req.actor,'academic_privacy_review_recorded',item.id,{decision:review.decision,version:review.version,automaticErasure:false,...(review.approvedRecord?{recordReference:review.approvedRecord.reference,copyScope:review.copyScope}:{})});
  if(item.sourceAccountId)await notify(item.sourceAccountId,'IPS recorded a privacy review. Open your private account privacy requests for the outcome.','privacy_request');
  res.json({success:true,decision:review.decision,version:review.version,noAutomaticDeletion:true});
 }));
 // This is a review schedule, never a queue that performs deletion or closes accounts.
 app.post('/api/administration/public-contacts/:id/retention-plan',wrap(async(req,res)=>{
  res.set('Cache-Control','private,no-store');
  if(!authorize(req,res,['root','manager']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',contactVerified:true});
  if(!privacyReviewAllowed(req.actor,item)||item.rightType!=='erasure'||!item.sourceAccountId)
   return res.status(403).json({error:'This retention plan is outside your assigned authority.'});
  const body=req.body||{},prior=item.privacyRetention||null,version=Number(body.version),action=String(body.action||'');
  if(item.privacyReview?.decision!=='retention_assessment'||version!==(prior?.version||0))
   return res.status(409).json({error:'Complete the retention assessment and refresh this plan before acting.'});
  const reason=String(body.reason||'').trim(),evidence=String(body.evidence||'').trim();
  if(!['place_hold','release_hold','schedule_review'].includes(action)||reason.length<25||reason.length>1200||
   evidence.length<8||evidence.length>300)
   return res.status(400).json({error:'Choose a plan action and provide the written reasons and policy or hold evidence.'});
  if(action!=='place_hold'&&req.actor.role!=='root')
   return res.status(403).json({error:'Only Nyoro may release a hold or set an eligibility review date.'});
  const at=now(),date=String(body.reviewDate||'');
  let state,reviewDate=null;
  if(action==='place_hold'){
   if(prior?.state==='hold_active')return res.status(409).json({error:'The hold is already active.'});
   state='hold_active';
  }else if(action==='release_hold'){
   if(prior?.state!=='hold_active')return res.status(409).json({error:'There is no active hold to release.'});
   state='retained';
  }else{
   if(prior?.state==='hold_active')return res.status(409).json({error:'An active hold blocks scheduling an eligibility review.'});
   const parsed=new Date(date+'T00:00:00.000Z');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||
    parsed.toISOString().slice(0,10)!==date||date<=at.toISOString().slice(0,10))
    return res.status(400).json({error:'Choose a valid future UTC date from the approved retention policy. IPS does not assign a default period.'});
   if(body.policyChecked!==true)return res.status(400).json({error:'Confirm the date comes from approved policy evidence.'});
   state='review_scheduled';reviewDate=date;
  }
  const plan={version:version+1,state,reviewDate,action,reason,evidence,updatedAt:at,by:req.actor.id,
   deletionAuthorized:false,accountClosed:false};
  const changed=await db.publicContacts.findOneAndUpdate({id:item.id,category:'privacy_request',contactVerified:true,
   assignedTo:exactField(item,'assignedTo'),sourceAccountId:item.sourceAccountId,
   privacyReview:exactField(item,'privacyReview'),privacyRetention:exactField(item,'privacyRetention')},
   {$set:{privacyRetention:plan,updatedAt:at},$push:{privacyRetentionHistory:plan}},{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The review or retention plan changed. Refresh before acting.'});
  await audit(req.actor,'academic_privacy_retention_plan_recorded',item.id,
   {version:plan.version,state,action,reviewDate,deletionAuthorized:false});
  await notify(item.sourceAccountId,'IPS updated your private retention review plan. No records have been deleted.','privacy_request');
  res.json({success:true,state,reviewDate,version:plan.version,deletionAuthorized:false,accountClosed:false});
 }));
 app.post('/api/profile/privacy-requests/:id/copy',wrap(async(req,res)=>{
  res.set('Cache-Control','private,no-store');
  if(!authorize(req,res,['student','specialist']))return;
  if(req.rootOperatorId)return res.status(403).json({error:'Only the account holder may retrieve this personal data copy.'});
  if(await throttle.limited(req,'academic-personal-copy',5))return res.status(429).json({error:'Please wait before requesting another private copy.'});
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',contactVerified:true,
   sourceAccountId:req.actor.id,$or:[
    {'privacyReview.decision':'copy_ready','privacyReview.copyScope':privacyCopyScope},
    {rightType:'access','privacyReview.decision':'authored_record_ready','privacyReview.copyScope':privacyRecordScope},
    {rightType:'access','privacyReview.decision':'received_record_ready','privacyReview.copyScope':privacyReceivedScope}
   ]});
  if(!item)return res.status(403).json({error:'A reviewed personal data copy is not available for this account.'});
  const password=String(req.body?.password||'');
  if(!password||password.length>128)return res.status(400).json({error:'Confirm your current account password.'});
  const a=await db.accounts.findOne({id:req.actor.id,role:req.actor.role,status:'active',verified:true});
  if(!a||!checkPassword(password,a.passwordHash))return res.status(403).json({error:'Confirm your current account password.'});
  if([privacyRecordScope,privacyReceivedScope].includes(item.privacyReview.copyScope)){
   const {approvedRecord:approved,sourceVersion}=item.privacyReview;
   const source=approved&&await previewSource(db,item,approved.kind,approved.reference,rootEmail,config.sandbox);
   if(!source||source.version!==sourceVersion)
    return res.status(409).json({error:'The approved record changed. Ask Governance to review this item again.'});
   const current=await db.publicContacts.findOne({id:item.id,sourceAccountId:a.id,'privacyReview.id':item.privacyReview.id},
    {projection:{_id:0,id:1}});
   if(!current)return res.status(409).json({error:'Privacy review changed. Refresh your request.'});
   await audit(req.actor,'academic_personal_data_copy_authorized',item.id,
    {scope:item.privacyReview.copyScope,reviewId:item.privacyReview.id,recordReference:approved.reference});
   return res.json({format:'IPS reviewed personal record v1',scope:item.privacyReview.copyScope,reference:item.id,page:1,hasNext:false,
    scopeNotice:'Only the approved exact excerpt or metadata is included. Raw files, unrelated correspondence and records outside this decision are excluded.',
    approvedRecord:approved});
  }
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
