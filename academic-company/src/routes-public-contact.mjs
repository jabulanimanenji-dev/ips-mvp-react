import {replyResolutionFilter,unresolvedReplyStates} from './communication-identity.mjs';
// IPS Academic Services: accessible written contact, privacy-rights requests
// and rejected Specialist appeals without an authenticated account.
// Contact is activated only after verified ownership of the reply email.
import {PRIVACY_NOTICE_VERSION,email,validEmail,strongToken,validToken,publicDocument} from './security.mjs';
import {exactField} from './case-lifecycle.mjs';
import {replacementFilter} from './department-handoff.mjs';
import {ensureDeliveryProjection,publicReplyJob,projectDeliveryOutcome} from './communication-recovery.mjs';

export function registerPublicContactRoutes(ctx){
 const {app,db,config,security,throttle,sendEmail,notify,audit,authorize,
  wrap,now,uid,rootEmail}=ctx;
 const kinds={general:'client_relations',specialist_appeal:'specialist_network',
  privacy_request:'governance'};
 const nameFor={general:'General written enquiry',specialist_appeal:'Specialist application appeal',
  privacy_request:'Privacy and data rights request'};
 const permitted=(a,kind)=>!!a&&(a.role==='root'||
  ['manager','staff'].includes(a.role)&&kinds[kind]===a.department);
 const canRead=(a,item)=>permitted(a,item.category)&&
  (a.role!=='staff'||!item.assignedTo||item.assignedTo===a.id);
 const publicView=d=>({id:d.id,category:d.category,subject:d.subject,
  message:d.message,email:d.email,status:d.status,assignedTo:d.assignedTo||'',
  receivedAt:d.receivedAt||null,createdAt:d.createdAt,updatedAt:d.updatedAt,replyPending:!!d.activeReplyId,
  replyNeedsResolution:!!d.replies?.length&&!d.replies.at(-1).resolvedAt&&unresolvedReplyStates.includes(d.replies.at(-1).status),
  ...(d.replies?.length?{replies:d.replies}: {})});
 async function sendContactVerification(d,token){
  await sendEmail(d.email,'Confirm your written IPS Academic Services request',
   'IPS received a written '+nameFor[d.category].toLowerCase()+
   '. Verify ownership of this email within 20 minutes before IPS staff can review it.\n'+
   'Verification: '+config.origin+'/#contactverify='+token+
   '&email='+encodeURIComponent(d.email)+'&ref='+encodeURIComponent(d.id)+
   '\nReference: '+d.id+'\nDo not forward the verification link. IPS does not telephone customers.',
   'CONTACT-'+security.digest('public-contact-delivery:'+d.id+':'+token));
 }
 app.post('/api/public/contact',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-public-contact',4))
   return res.status(429).json({error:'Too many requests. Try again after the current verification window.'});
  const mail=email(req.body?.email),category=String(req.body?.category||''),
   subject=String(req.body?.subject||'').trim(),message=String(req.body?.message||'').trim();
  if(!Object.hasOwn(kinds,category)||!validEmail(mail)||subject.length<8||subject.length>150||
   message.length<25||message.length>4500||req.body?.privacyConsent!==true)
   return res.status(400).json({error:'Provide a verifiable reply email, clear written subject, explanation and privacy consent.'});
  if(config.staging&&!config.allowedStagingEmails.includes(mail))
   return res.status(403).json({error:'Provider staging is limited to approved test email identities.'});
  const at=now(),token=strongToken();
  const d={id:uid('IPS-CONT'),category,email:mail,subject,message,
   status:'awaiting_verification',contactVerified:false,assignedTo:'',
   verificationHash:security.digest('public-contact:'+token),
   verificationUntil:new Date(Date.now()+20*60000),privacyConsentAt:at,
   privacyNoticeVersion:PRIVACY_NOTICE_VERSION,
   createdAt:at,updatedAt:at,replies:[]};
  await db.publicContacts.insertOne(d);
  let providerAccepted=true;
  try{await sendContactVerification(d,token)}
  catch{providerAccepted=false}
  res.status(202).json({reference:d.id,verificationRequired:true,verificationDispatched:providerAccepted,
   message:providerAccepted?'Check your email for a one-use confirmation link. IPS can review and reply only after verification.':
    'Email delivery could not be confirmed. Your unverified request is retained temporarily. Use the reference to request another verification link within 20 minutes.'});
 }));
 app.post('/api/public/contact/resend-verification',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-public-contact-resend',4))
   return res.status(429).json({error:'Please wait before requesting another verification link.'});
  const mail=email(req.body?.email),reference=String(req.body?.reference||'').trim();
  if(!validEmail(mail)||!/^IPS-CONT-[A-F0-9]{18}$/.test(reference))
   return res.status(400).json({error:'Enter your original reply email and written request reference.'});
  if(config.staging&&!config.allowedStagingEmails.includes(mail))
   return res.status(403).json({error:'Provider staging is limited to approved testing identities.'});
  const token=strongToken(),at=now(),hash=security.digest('public-contact:'+token);
  const d=await db.publicContacts.findOneAndUpdate({id:reference,email:mail,
   status:'awaiting_verification',contactVerified:false,verificationUntil:{$gt:at}},
   {$set:{verificationHash:hash,verificationUntil:new Date(at.getTime()+20*60000),updatedAt:at}},
   {returnDocument:'after'});
  if(d){try{await sendContactVerification(d,token)}
   catch{return res.status(503).json({error:'Email delivery could not be confirmed. Retry verification while the request remains valid.'})}}
  // No disclosure of whether another person's email/reference exists.
  res.status(202).json({accepted:true,message:'If the written request is still awaiting verification, IPS issued a replacement one-use link. Check your email.'});
 }));
 app.post('/api/public/contact/verify',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-public-contact-verify',15))
   return res.status(429).json({error:'Too many email verification attempts.'});
  const mail=email(req.body?.email),token=String(req.body?.token||''),
   reference=String(req.body?.reference||'');
  if(!validEmail(mail)||!validToken(token))
   return res.status(400).json({error:'Written contact verification link invalid or expired.'});
  const item=await db.publicContacts.findOneAndUpdate({
   id:reference,email:mail,status:'awaiting_verification',
   verificationHash:security.digest('public-contact:'+token),
   verificationUntil:{$gt:now()}},
   {$set:{contactVerified:true,status:'open',receivedAt:now(),updatedAt:now()},
    $unset:{verificationHash:'',verificationUntil:''}},{returnDocument:'after'});
  if(!item)return res.status(400).json({error:'This IPS contact link was already used or is no longer valid.'});
  const alert='Verified '+nameFor[item.category]+' '+item.id+' requires written IPS review.';
  await notify(rootEmail,alert,item.category==='privacy_request'?'privacy_request':'intake');
  const staff=await db.accounts.find({role:{$in:['manager','staff']},
   department:kinds[item.category],status:'active',verified:true},
   {projection:{id:1}}).toArray();
  for(const person of staff)await notify(person.id,alert,'written_contact');
  await audit({id:'verified_guest',role:'guest'},'academic_public_contact_verified',item.id,
   {category:item.category});
  res.json({verified:true,reference:item.id,
   message:'Your email is verified. IPS will review your written request and respond to the address you provided. No account or phone call is required.'});
 }));
 app.get('/api/administration/public-contacts',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const a=req.actor;
  if(a.role!=='root'&&!Object.values(kinds).includes(a.department))
   return res.status(403).json({error:'This department cannot inspect public written requests.'});
  const category=String(req.query.category||'');
  if(category&&!Object.hasOwn(kinds,category))
   return res.status(400).json({error:'Unknown contact category.'});
  const page=Number(req.query.page||1);
  if(!Number.isSafeInteger(page)||page<1||page>100000)
   return res.status(400).json({error:'Choose an existing page.'});
  const allowed=a.role==='root'?Object.keys(kinds):
   Object.keys(kinds).filter(k=>kinds[k]===a.department);
  if(category&&!allowed.includes(category))
   return res.status(403).json({error:'The requested written case belongs to another IPS department.'});
  const filter={category:{$in:category?[category]:allowed},contactVerified:true,
   ...(a.role==='staff'?{$or:[{assignedTo:a.id},{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]}:{})};
  const [rows,total]=await Promise.all([
   db.publicContacts.find(filter).sort({receivedAt:-1,id:1})
    .skip((page-1)*50).limit(50).toArray(),
   db.publicContacts.countDocuments(filter)]);
  res.json({cases:rows.map(publicView),total,page,pageSize:50,
   hasNext:page*50<total,hasPrevious:page>1});
 }));
 app.get('/api/administration/public-contacts/:id',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,contactVerified:true});
  if(!item)return res.status(404).json({error:'No verified public correspondence matches this reference.'});
  if(!canRead(req.actor,item))
   return res.status(403).json({error:'This private written request is outside your assigned responsibility.'});
  res.json({case:publicView(item)});
 }));
 app.get('/api/administration/public-contacts/:id/coverage',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,contactVerified:true});
  if(!item||!permitted(req.actor,item.category))return res.status(403).json({error:'Written contact is outside your departmental authority.'});
  const employees=item.status==='open'&&!item.activeReplyId?await db.accounts.find(replacementFilter(req.actor,kinds[item.category]),
   {projection:{id:1,name:1,role:1,_id:0}}).sort({name:1,id:1}).toArray():[];
  res.json({employees:employees.filter(x=>x.id!==item.assignedTo)});
 }));
 app.post('/api/administration/public-contacts/:id/handoff',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const a=req.actor,item=await db.publicContacts.findOne({id:req.params.id,contactVerified:true});
  if(!item||!permitted(a,item.category))return res.status(403).json({error:'Written contact is outside your departmental authority.'});
  const reason=String(req.body?.reason||'').trim();
  if(reason.length<15||reason.length>900)return res.status(400).json({error:'Document the responsibility transfer.'});
  if(item.status!=='open'||item.activeReplyId)return res.status(409).json({error:'Only open verified written contacts without a pending reply may be transferred.'});
  const target=await db.accounts.findOne({id:String(req.body?.assigneeId||''),...replacementFilter(a,kinds[item.category])});
  if(!target||target.id===item.assignedTo)return res.status(409).json({error:'Select a different active verified employee in the responsible department.'});
  const at=now(),changed=await db.publicContacts.findOneAndUpdate({id:item.id,status:'open',contactVerified:true,
   assignedTo:exactField(item,'assignedTo'),activeReplyId:{$exists:false}},{$set:{assignedTo:target.id,assignedAt:at,updatedAt:at},
   $push:{history:{action:'department_handoff',from:item.assignedTo||'',to:target.id,by:a.id,reason,at}}},{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The written contact changed during transfer. Refresh and retry.'});
  await audit(a,'academic_public_contact_handoff',item.id,{from:item.assignedTo||'',to:target.id,reason});
  await notify(target.id,'IPS assigned verified written contact '+item.id,'written_contact');
  res.json({success:true,case:publicView(changed)});
 }));
 app.post('/api/administration/public-contacts/:id/claim',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,contactVerified:true,status:'open'});
  if(!item)return res.status(404).json({error:'Open verified written contact not found.'});
  if(!permitted(req.actor,item.category))
   return res.status(403).json({error:'You cannot claim another IPS department’s correspondence.'});
  const at=now();
  const claimed=await db.publicContacts.findOneAndUpdate({id:item.id,status:'open',
   $or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]},
   {$set:{assignedTo:req.actor.id,assignedAt:at,updatedAt:at},
    $push:{history:{action:'claimed',by:req.actor.id,at}}},{returnDocument:'after'});
  if(!claimed)return res.status(409).json({error:'Another IPS employee already claimed this request.'});
  await audit(req.actor,'academic_public_contact_claimed',item.id,{category:item.category});
  res.json({case:publicView(claimed)});
 }));
 app.post('/api/administration/public-contacts/:id/resolve-delivery',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,contactVerified:true});
  if(!item)return res.status(404).json({error:'Verified written correspondence not found.'});
  const reason=String(req.body?.reason||'').trim();
  if(reason.length<25||reason.length>1200)return res.status(400).json({error:'Record the provider/destination investigation and safe next action in writing.'});
  const latest=item.replies?.at(-1),job=latest?await db.notificationDeliveries.findOne({publicContactId:item.id,publicReplyId:latest.id}):null;
  const filter=replyResolutionFilter(item,job);
  if(!filter)return res.status(409).json({error:'Only the latest unresolved terminal delivery exception may be reviewed.'});
  // Permanently fence the old outgoing job before reopening correspondence.
  const fenced=await db.notificationDeliveries.updateOne({id:job.id,status:job.status},
   {$set:{retryProhibited:true,exceptionReviewedAt:now(),exceptionReviewedBy:req.actor.id}});
  if(fenced.matchedCount!==1)return res.status(409).json({error:'Delivery state changed; review its current outcome.'});
  const at=now(),changed=await db.publicContacts.findOneAndUpdate(filter,{$set:{status:'open',updatedAt:at,replyProjectionPending:false,
   'replies.$.resolvedAt':at,'replies.$.resolutionReason':reason,'replies.$.resolvedBy':req.actor.id},
   $unset:{activeReplyId:''},$push:{history:{action:'delivery_exception_reviewed',replyId:latest.id,by:req.actor.id,at,reason}}},
   {returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Correspondence changed; review its current state.'});
  await audit(req.actor,'academic_public_reply_exception_reviewed',item.id,{replyId:latest.id,providerStatus:job.status,reason});
  res.json({success:true,case:publicView(changed),recipientRead:false,noAutomaticResend:true});
 }));
 app.post('/api/administration/public-contacts/:id/reply',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const item=await db.publicContacts.findOne({id:req.params.id,
   contactVerified:true,status:{$in:['open','replied']}});
  if(!item)return res.status(404).json({error:'Verified public correspondence is not available for reply.'});
  if(!permitted(req.actor,item.category))
   return res.status(403).json({error:'This written request belongs to another IPS department.'});
  if(req.actor.role!=='root'&&item.assignedTo!==req.actor.id)
   return res.status(409).json({error:'Claim this correspondence before replying in the name of IPS.'});
  const answer=String(req.body?.message||'').trim();
  if(answer.length<25||answer.length>2500)
   return res.status(400).json({error:'Write a substantive, respectful written reply between 25 and 2,500 characters.'});
  const requestId=String(req.body?.requestId||'');
  if(!/^[A-Za-z0-9_-]{12,100}$/.test(requestId))
   return res.status(400).json({error:'A stable written reply request identity is required.'});
  const prior=item.replies?.find(r=>r.requestId===requestId);
  if(prior){
   if(prior.by!==req.actor.id||prior.message!==answer)return res.status(409).json({error:'This reply identifier already refers to different correspondence.'});
   const job=await ensureDeliveryProjection(db,publicReplyJob(item,prior));
   await projectDeliveryOutcome(db,job);
   return res.status(202).json({success:true,queued:job.status==='pending'||job.status==='sending',duplicate:true,replyId:prior.id,status:job.status,recipientRead:false});
  }
  if(item.activeReplyId)return res.status(409).json({error:'A recorded reply still needs delivery reconciliation. Do not send a duplicate response.'});
  const at=now(),reply={id:uid('IPS-REPLY'),requestId,by:req.actor.id,message:answer,status:'queued',at};
  const recorded=await db.publicContacts.findOneAndUpdate({id:item.id,contactVerified:true,
   status:item.status,assignedTo:exactField(item,'assignedTo'),activeReplyId:{$exists:false},
   'replies.requestId':{$ne:requestId}},{$set:{activeReplyId:reply.id,replyProjectionPending:true,updatedAt:at,status:'open'},
   $push:{replies:reply}},{returnDocument:'after'});
  if(!recorded)return res.status(409).json({error:'The correspondence changed. Refresh before sending another reply.'});
  // The worker can recover this projection even if the request dies here.
  const job=await ensureDeliveryProjection(db,publicReplyJob(recorded,reply));
  await db.publicContacts.updateOne({id:item.id,activeReplyId:reply.id},{$set:{replyProjectionPending:false}});
  await projectDeliveryOutcome(db,job);
  await audit(req.actor,'academic_public_contact_reply_queued',item.id,{category:item.category,replyId:reply.id});
  res.status(202).json({success:true,queued:true,replyId:reply.id,status:job.status,recipientRead:false});
 }));
}
