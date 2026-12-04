// Disposable-demo account closure. The switch is supplied only by the
// existing loopback/no-provider runtime gate. It cannot close shared-preview,
// staging, or production accounts and never deletes a record.
import {checkPassword} from './security.mjs';

export function registerAccountClosureRoutes(ctx,localTourTest){
 const {app,db,authorize,wrap,throttle,notify,rootEmail,audit,now,uid}=ctx;
 const eligible={synthetic:true,closureRehearsal:true,verified:true,role:{$in:['student','specialist']}};
 const denyUnavailable=res=>res.status(404).json({error:'Account closure rehearsal is not available in this environment.'});
 const noCache=res=>res.set('Cache-Control','private,no-store');
 const terminal=['completed','cancelled','closed'];
 const counts=async a=>{
  const [jobs,quotes,support,billing]=await Promise.all([
   db.projects.countDocuments({status:{$nin:terminal},...(a.role==='student'?{studentId:a.id}:{$or:[
    {specialistId:a.id},{'assignmentOffer.specialistId':a.id,status:'awaiting_specialist_acceptance'}
   ]})}),
   a.role==='student'?db.quotes.countDocuments({studentId:a.id,status:{$in:['received','clarify','scoped','offered','offer_delivery_failed']}}):0,
   db.support.countDocuments({ownerId:a.id,status:{$nin:['resolved','closed']}}),
   a.role==='student'?db.billingDisputes.countDocuments({studentId:a.id,status:{$in:['open','reviewing']}}):
    db.compensation.countDocuments({specialistId:a.id,status:{$nin:['void','cancelled','paid']}})
  ]);
  return {jobs,quotes,support,billing};
 };
 app.post('/api/profile/closure-rehearsal',wrap(async(req,res)=>{
  noCache(res);
  if(!localTourTest)return denyUnavailable(res);
  if(!authorize(req,res,['student','specialist']))return;
  if(req.rootOperatorId)return res.status(403).json({error:'Only the account holder may request closure.'});
  if(await throttle.limited(req,'academic-fictional-account-closure-request',5))
   return res.status(429).json({error:'Please wait before requesting another account closure review.'});
  const body=req.body||{},password=typeof body.password==='string'?body.password:'';
  const requestId=String(body.requestId||''),reason=String(body.reason||'').trim();
  if(body.retained!==true||!password||password.length>128||reason.length<15||reason.length>1200||
   !/^PRIV-[A-Za-z0-9_-]{12,90}$/.test(requestId))
   return res.status(400).json({error:'Confirm your password, explain the request and acknowledge that records will be retained.'});
  const a=await db.accounts.findOne({id:req.actor.id,status:'active',...eligible});
  if(!a||!checkPassword(password,a.passwordHash))return res.status(403).json({error:'Confirm the password for the verified fictional account.'});
  const at=now(),item={id:uid('IPS-CONT'),category:'privacy_request',sourceAccountId:a.id,requestId,
   rightType:'closure',subject:'Verified fictional account closure request',email:a.email,message:reason,
   status:'open',contactVerified:true,assignedTo:'',reviewRequired:true,automaticErasure:false,
   verificationMethod:'authenticated_account_session',closureConsent:{at,confirmedRetention:true,sessionVersion:a.sessionVersion},
   createdAt:at,receivedAt:at,updatedAt:at,replies:[]};
  try{await db.publicContacts.insertOne(item)}
  catch(e){
   if(e?.code!==11000)throw e;
   const prior=await db.publicContacts.findOne({sourceAccountId:a.id,requestId,category:'privacy_request'});
   if(!prior||prior.rightType!=='closure'||prior.message!==reason)return res.status(409).json({error:'This request reference already belongs to a different decision.'});
   return res.json({reference:prior.id,status:prior.status,automaticErasure:false});
  }
  await audit(req.actor,'academic_account_closure_requested',item.id,{retained:true,fictional:true});
  await notify(rootEmail,'A verified fictional account closure requires Root review.','privacy_request');
  res.status(201).json({reference:item.id,status:'open',automaticErasure:false});
 }));
 app.post('/api/administration/public-contacts/:id/close-retaining-records',wrap(async(req,res)=>{
  noCache(res);
  if(!localTourTest)return denyUnavailable(res);
  if(!authorize(req,res,['root']))return;
  const body=req.body||{},reason=String(body.reason||'').trim(),evidence=String(body.evidence||'').trim();
  if(body.reviewed!==true||reason.length<25||reason.length>1200||evidence.length<8||evidence.length>300)
   return res.status(400).json({error:'Review the consent and obligations and provide the written decision and evidence reference.'});
  const item=await db.publicContacts.findOne({id:req.params.id,category:'privacy_request',rightType:'closure',
   contactVerified:true,'closureConsent.confirmedRetention':true}, {projection:{id:1,status:1,sourceAccountId:1,closureConsent:1}});
  if(!item||!item.sourceAccountId)return res.status(404).json({error:'Verified fictional closure request not found.'});
  const finalize=async closure=>{
   // The account row is the authority for revocation. A repeated request can
   // reconcile case and audit without changing status or incrementing twice.
   await db.audit.updateOne({_id:'IPS-CLOSURE-'+item.id},{$setOnInsert:{
    id:'AUD-CLOSURE-'+item.id,at:closure.at,actorId:closure.by,actorRole:'root',
    action:'academic_account_closed_retaining_records',ref:item.id,
    details:{accountId:item.sourceAccountId,reason:closure.reason,evidence:closure.evidence,fictional:true,recordsRetained:true}
   }},{upsert:true});
   await db.publicContacts.updateOne({id:item.id,category:'privacy_request',rightType:'closure',
    sourceAccountId:item.sourceAccountId},{$set:{status:'closed',updatedAt:closure.at,
    closureOutcome:{at:closure.at,recordsRetained:true,accountClosed:true,automaticErasure:false}}});
   res.json({success:true,accountClosed:true,recordsRetained:true,sessionsRevoked:true,automaticErasure:false,
    dataRightsChannel:'Contact IPS · Privacy and data rights'});
  };
  const existing=await db.accounts.findOne({id:item.sourceAccountId,status:'closed_retained',...eligible,
   'retainedClosure.caseId':item.id},{projection:{retainedClosure:1}});
  if(existing)return finalize(existing.retainedClosure);
  if(item.status!=='open')return res.status(409).json({error:'The closure request is no longer open.'});
  const at=now(),lease={id:uid('CLOSURE'),expiresAt:new Date(at.getTime()+60000)};
  const a=await db.accounts.findOneAndUpdate({id:item.sourceAccountId,status:'active',...eligible,
   sessionVersion:item.closureConsent.sessionVersion,$or:[{'closureLease.expiresAt':{$lte:at}},{closureLease:{$exists:false}}]},
   {$set:{closureLease:lease}},{returnDocument:'after'});
  if(!a)return res.status(409).json({error:'Account or authorization changed. A fresh request may be needed.'});
  try{
   const outstanding=await counts(a);
   if(Object.values(outstanding).some(Boolean))
    return res.status(409).json({error:'Resolve all open academic, written, and billing obligations before closure.',outstanding});
   const checked=await db.publicContacts.findOne({id:item.id,category:'privacy_request',rightType:'closure',
    contactVerified:true,sourceAccountId:a.id,status:'open','closureConsent.sessionVersion':a.sessionVersion});
   if(!checked)return res.status(409).json({error:'The account holder’s closure authorization changed.'});
   const closure={caseId:item.id,at:now(),by:req.actor.id,reason,evidence,recordsRetained:true,fictional:true};
   const closed=await db.accounts.updateOne({id:a.id,status:'active',...eligible,sessionVersion:a.sessionVersion,
    'closureLease.id':lease.id,'closureLease.expiresAt':{$gt:now()}},
    {$set:{status:'closed_retained',retainedClosure:closure},$unset:{closureLease:''},$inc:{sessionVersion:1}});
   if(!closed.modifiedCount)return res.status(409).json({error:'Account or review changed while closing. Refresh and retry.'});
   await finalize(closure);
  }finally{
   await db.accounts.updateOne({id:a.id,status:'active','closureLease.id':lease.id},{$unset:{closureLease:''}});
  }
 }));
}
