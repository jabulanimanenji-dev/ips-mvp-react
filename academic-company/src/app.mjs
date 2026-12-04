// IPS Academic Services — new company runtime.
// Does not import any historical IPS application or rejected generic-project modules.
import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SERVICES,CATEGORIES,DEPARTMENTS,ACADEMIC_LEVELS,academicIntegrityNotice} from './catalogue.mjs';
import {SPECIALIST_AGREEMENT} from './specialist-agreement.mjs';
import {email,validEmail,hashPassword,publicAccount,ensureRuntime,createSecurity,Throttle,now,uid,strongToken} from './security.mjs';
import {registerIdentityRoutes} from './routes-identity.mjs';
import {registerPrivacyReviewRoutes} from './routes-privacy-review.mjs';
import {registerAccountClosureRoutes} from './routes-account-closure.mjs';
import {registerSpecialistApplicationRoutes} from './routes-specialist-application.mjs';
import {registerExpertiseReviewRoutes} from './routes-expertise-review.mjs';
import {registerAcademicRoutes} from './routes-academic.mjs';
import {registerAssignmentOfferRoutes} from './routes-assignment-offers.mjs';
import {registerPublicContactRoutes} from './routes-public-contact.mjs';
import {registerSupportRoutes,beginCompanyAutomation} from './routes-support.mjs';
import {registerCompanyPolicyRoutes} from './routes-company-policy.mjs';
import {registerOperationsRoutes} from './routes-operations.mjs';
import {registerTelegramRoutes,telegramConfigured} from './routes-telegram.mjs';
import {registerFinanceRoutes} from './routes-finance.mjs';
import {isPublicFictionalReview,DEMO_ROLES} from './review-access-gate.mjs';
import {registerPeopleGovernanceRoutes} from './routes-people-governance.mjs';
import {registerTourMailbox} from './review-tour-mailbox.mjs';
import {assertProductionAdmission} from './release-admission.mjs';
import {inspectAcademicFile,scanConfiguration} from './document-scan.mjs';
import {assertTelegramUniquenessPreflight} from './migration-preflight.mjs';
import {guestOfferDeliveryGeneration} from './communication-consent.mjs';
import {verifyResendSignature,recordResendEvent} from './routes-resend-webhook.mjs';

const env=process.env;
const config=ensureRuntime(env);
const security=createSecurity(env,config);
const throttle=new Throttle();
const app=express();
app.disable('x-powered-by');
if(config.prod)app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{
 "default-src":["'self'"],"script-src":["'self'"],"style-src":["'self'"],
 "img-src":["'self'","data:","https://images.unsplash.com"],"connect-src":["'self'"],
 "font-src":["'self'"],"frame-ancestors":["'none'"]
}}}));
// Preserve signed raw body before JSON parsing for Resend delivery webhooks.
app.post('/api/integrations/resend/webhook',
 express.raw({type:'application/json',limit:'256kb'}),async(req,res)=>{
  if(!env.RESEND_WEBHOOK_SECRET)return res.status(503).json({error:'IPS email delivery verification is unavailable.'});
  if(!verifyResendSignature(req.body,req.headers,env.RESEND_WEBHOOK_SECRET))
   return res.status(401).json({error:'Resend webhook signature or timestamp is invalid.'});
  try{
   const payload=JSON.parse(req.body.toString('utf8'));
   const eventId=String(req.get('svix-id')||req.get('webhook-id')||'');
   const result=await recordResendEvent({db,rootEmail,now,uid},payload,eventId);
   return res.json({ok:true,duplicate:result.duplicate});
  }catch(err){
   console.error('IPS Resend webhook could not be processed',err?.name||'Error');
   return res.status(503).json({error:'IPS could not record this signed delivery event.'});
  }
 });
app.use(express.json({limit:'8mb'}));
app.use((req,res,next)=>{
 res.setHeader('X-IPS-Product','IPS Academic Services');
 if(config.staging||config.sandbox)res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
 res.setHeader('Cache-Control','no-store');
 if(!['GET','HEAD','OPTIONS'].includes(req.method)){
  const supplied=req.get('origin');
  if(supplied&&supplied!==config.origin)return res.status(403).json({error:'Submit academic requests from the official IPS site.'});
 }
 next();
});
// A reachable socket that has stopped answering is not a ready database.
await mongoose.connect(env.MONGODB_URI,{dbName:config.dbName,serverSelectionTimeoutMS:12000,
 socketTimeoutMS:12000,waitQueueTimeoutMS:8000});
const raw=mongoose.connection.db;
if(config.production){
 const controls=await raw.collection('academic_release_controls')
  .find({}).limit(2).toArray();
 if(controls.length!==1)throw Error('IPS production admission denied: exactly one authoritative release control is required.');
 assertProductionAdmission(controls[0],env.RENDER_GIT_COMMIT||env.IPS_ACADEMIC_SOURCE_COMMIT);
}
// The native MongoDB GridFS bucket supports private academic files beyond the 16 MB document limit.
const documentBucket=new mongoose.mongo.GridFSBucket(raw,{bucketName:'academic_document_blobs'});
const db={
 accounts:raw.collection('academic_accounts'),
 rootCredentials:raw.collection('academic_root_credentials'),
 quotes:raw.collection('academic_quotations'),
 documentInventory:raw.collection('academic_document_blobs.files'),
 companyPolicies:raw.collection('academic_company_policies'),
 projects:raw.collection('academic_commissions'),
 files:raw.collection('academic_private_files'),
 messages:raw.collection('academic_case_messages'),
 support:raw.collection('academic_support_cases'),
 notifications:raw.collection('academic_notifications'),
 notificationDeliveries:raw.collection('academic_notification_deliveries'),
 audit:raw.collection('academic_audit_events'),
 publicContacts:raw.collection('academic_public_contacts'),
 outbox:raw.collection('academic_evaluation_mail'),
 quoteMessages:raw.collection('academic_quote_messages'),
 quoteFiles:raw.collection('academic_quote_files'),
 directMessages:raw.collection('academic_direct_messages'),
 directFiles:raw.collection('academic_direct_files'),
 rootOperations:raw.collection('academic_root_operations'),
 rootExternalFiles:raw.collection('academic_root_external_files'),
 providerEvents:raw.collection('academic_provider_delivery_events'),
 telegramMessages:raw.collection('academic_telegram_messages'),
 billing:raw.collection('academic_billing_records'),
 workLogs:raw.collection('academic_specialist_work_logs'),
 compensation:raw.collection('academic_specialist_compensation'),
 replacementCompensation:raw.collection('academic_specialist_replacement_compensation'),
 billingDisputes:raw.collection('academic_billing_disputes'),
 researchReferences:raw.collection('academic_research_references'),
 rateLimits:raw.collection('academic_abuse_rate_windows')
};
await assertTelegramUniquenessPreflight(db.accounts);
await Promise.all([
 db.accounts.createIndex({email:1},{unique:true}),
 db.accounts.createIndex({'verificationDelivery.status':1,'verificationDelivery.nextAttemptAt':1}),
 db.accounts.createIndex({'recoveryDelivery.status':1,'recoveryDelivery.nextAttemptAt':1}),
 db.accounts.createIndex({'invitationDelivery.status':1,'invitationDelivery.nextAttemptAt':1}),
 db.publicContacts.createIndex({'verificationDelivery.status':1,'verificationDelivery.nextAttemptAt':1}),
 db.accounts.createIndex({managerId:1,department:1,role:1}),
 db.rootCredentials.createIndex({id:1},{unique:true}),
 db.accounts.createIndex({usernameKey:1},{unique:true,partialFilterExpression:{usernameKey:{$type:'string'}}}),
 db.quotes.createIndex({studentId:1,createdAt:-1}),
 db.quotes.createIndex({createdAt:1}),
 db.quotes.createIndex({contactEmail:1}),
  db.quotes.createIndex({'guestVerificationDelivery.status':1,'guestVerificationDelivery.nextAttemptAt':1}),
  db.quotes.createIndex({'guestReferenceDelivery.status':1,'guestReferenceDelivery.nextAttemptAt':1}),
 db.quotes.createIndex({status:1,commissionProjectionPending:1,clientDecisionAt:1}),
 db.quotes.createIndex({status:1,scopeReviewRequestedAt:1}),
 db.quotes.createIndex({status:1,scopeReviewedAt:1}),
 db.projects.createIndex({status:1,withdrawalProjectionPending:1,cancelledAt:1}),
 db.projects.createIndex({status:1,qaSubmittedAt:1}),
 db.projects.createIndex({status:1,deliveryReleasedAt:1}),
 db.projects.createIndex({status:1,deadline:1}),
 db.projects.createIndex({status:1,updatedAt:1}),
 db.projects.createIndex({status:1,'assignmentOffer.specialistId':1}),
 db.projects.createIndex({assignmentFeeProjectionPending:1,updatedAt:1}),
 db.accounts.createIndex({role:1,id:1}),
 db.accounts.createIndex({status:1,role:1,id:1}),
 db.accounts.createIndex({id:1}),
 db.quotes.createIndex({intakeRetryKey:1},{unique:true,partialFilterExpression:{intakeRetryKey:{$type:'string'}}}),
 db.projects.createIndex({studentId:1,createdAt:-1}),
 db.projects.createIndex({specialistId:1}),
 db.projects.createIndex({quoteId:1},{unique:true}),
 db.files.createIndex({commissionId:1,createdAt:-1}),
 db.messages.createIndex({commissionId:1,createdAt:1}),
 db.support.createIndex({id:1}),
 db.support.createIndex({ownerId:1,updatedAt:-1}),
 db.support.createIndex({status:1,updatedAt:1}),
 db.audit.createIndex({at:-1}),
 db.publicContacts.createIndex({id:1},{unique:true}),
 db.publicContacts.createIndex({sourceAccountId:1,requestId:1},{unique:true,
  partialFilterExpression:{requestId:{$type:'string'}}}),
 db.publicContacts.createIndex({verificationUntil:1},{expireAfterSeconds:0}),
 db.publicContacts.createIndex({contactVerified:1,category:1,receivedAt:-1}),
 db.notifications.createIndex({accountId:1,createdAt:-1}),
 db.notifications.createIndex({accountId:1,kind:1,ref:1},{unique:true,
  partialFilterExpression:{ref:{$type:'string'}}}),
 db.notificationDeliveries.createIndex({status:1,nextAttemptAt:1,createdAt:1}),
 db.notificationDeliveries.createIndex({to:1,status:1}),
 db.notificationDeliveries.createIndex({projectionKey:1},{unique:true,partialFilterExpression:{projectionKey:{$type:'string'}}}),
 db.notificationDeliveries.createIndex({outcomeProjectionPending:1,status:1,createdAt:1}),
 db.notifications.createIndex({deliveryProjectionPending:1,createdAt:1}),
 db.publicContacts.createIndex({replyProjectionPending:1,updatedAt:1}),
 db.providerEvents.createIndex({provider:1,emailId:1,status:1,receivedAt:-1}),
 db.outbox.createIndex({idempotencyKey:1},{unique:true,sparse:true}),
 db.outbox.createIndex({to:1,subject:1,createdAt:-1}),
 db.quoteMessages.createIndex({quoteId:1,createdAt:1}),
 db.quoteFiles.createIndex({quoteId:1,createdAt:-1}),
 db.directMessages.createIndex({toId:1,createdAt:-1}),
 db.rootOperations.createIndex({commissionId:1},{unique:true}),
 db.rootExternalFiles.createIndex({commissionId:1,createdAt:-1}),
 db.telegramMessages.createIndex({providerUpdateId:1},{unique:true,
  partialFilterExpression:{providerUpdateId:{$type:'number'}}}),
 db.telegramMessages.createIndex({accountId:1,createdAt:-1}),
 db.telegramMessages.createIndex({accountId:1,actorId:1,requestId:1},{unique:true,
  partialFilterExpression:{requestId:{$type:'string'}}}),
 db.telegramMessages.createIndex({deliveryProjectionPending:1,createdAt:1}),
 db.accounts.createIndex({telegramChatId:1},{unique:true,partialFilterExpression:{telegramChatId:{$type:'number'}}}),
 db.providerEvents.createIndex({id:1},{unique:true}),
 db.providerEvents.createIndex({emailId:1,receivedAt:-1}),
 db.billing.createIndex({commissionId:1},{unique:true}),
 db.billing.createIndex({studentId:1,createdAt:-1}),
 db.workLogs.createIndex({specialistId:1,requestId:1},{unique:true}),
 db.workLogs.createIndex({commissionId:1,createdAt:-1}),
 db.compensation.createIndex({commissionId:1},{unique:true}),
 db.replacementCompensation.createIndex({commissionId:1,assignmentVersion:1},{unique:true}),
 db.replacementCompensation.createIndex({specialistId:1,updatedAt:-1}),
 db.projects.createIndex({'specialistCoverageRequest.noticePending':1}),
 db.billingDisputes.createIndex({studentId:1,openedAt:-1}),
 db.researchReferences.createIndex({id:1},{unique:true}),
 db.researchReferences.createIndex({commissionId:1,createdAt:-1}),
 db.rateLimits.createIndex({expiresAt:1},{expireAfterSeconds:0})
]);
// Preserve existing confirmed unique chat links. Old queued deliveries without
// a generation are deliberately not retroactively authorized to transmit.
await db.accounts.updateMany({telegramChatId:{$type:'number'},telegramVerifiedAt:{$type:'date'},
 telegramConnectionStatus:'confirmed',verified:true,telegramGeneration:{$exists:false}},[
 {$set:{telegramGeneration:{$concat:['LEGACY-',{$toString:'$_id'},'-',{$toString:'$telegramVerifiedAt'}]}}}
]);
// Resume historical genuine decisions from the older non-atomic route once.
// Fictional seeded examples without a client decision timestamp are excluded.
await db.quotes.updateMany({status:'accepted',scopeDecision:'approved',
 clientDecisionAt:{$type:'date'},commissionProjectionPending:{$exists:false}},
 {$set:{commissionProjectionPending:true}});
await db.projects.updateMany({status:'cancelled',paymentStatus:'not_collected',
 cancelledAt:{$type:'date'},withdrawalProjectionPending:{$exists:false}},
 {$set:{withdrawalProjectionPending:true}});
// Preserve the authentic legacy accepted-offer snapshot before any Root
// takeover clears assignmentOffer. No fee is reconstructed without consent.
await db.projects.updateMany({assignmentTermsAcceptedAt:{$type:'date'},
 acceptedAssignment:{$exists:false},'assignmentOffer.version':{$gt:0},
 'assignmentOffer.specialistId':{$type:'string'}},[
 {$set:{acceptedAssignment:{specialistId:'$assignmentOffer.specialistId',
  version:'$assignmentOffer.version',feeMinor:'$assignmentOffer.feeMinor',
  currency:'$currency',terms:'$assignmentOffer.terms',offeredBy:'$assignmentOffer.createdBy',
  acceptedAt:'$assignmentTermsAcceptedAt'},assignmentFeeProjectionPending:true}}
]);
throttle.attach(db.rateLimits,{production:config.prod,secret:env.SESSION_SECRET});
const rootEmail=email(env.ROOT_EMAIL);
// The immutable Root identity is intentionally not a user-directory account.
// Its credential is durable so email recovery survives deployments and restores.
await db.rootCredentials.updateOne({id:rootEmail},{$setOnInsert:{
 id:rootEmail,passwordHash:hashPassword(env.ROOT_PASSWORD),sessionVersion:1,
 createdAt:now(),updatedAt:now()
}},{upsert:true});
async function sendEmail(to,subject,text,deliveryKey=''){
 // Queued notices and keyed guest intake retries use stable provider identities.
 // All verification and password-recovery challenges still carry single-use tokens.
 const idempotencyKey=String(deliveryKey||'');
 if(idempotencyKey&&!/^[A-Za-z0-9_-]{1,128}$/.test(idempotencyKey))
  throw Error('Invalid outgoing delivery identity.');
 if(config.sandbox){
  const row={id:uid('MAIL'),to:email(to),subject,text,createdAt:now(),synthetic:true,
   ...(idempotencyKey?{idempotencyKey}:{})};
  if(idempotencyKey){
   await db.outbox.updateOne({idempotencyKey},{$setOnInsert:row},{upsert:true});
   const saved=await db.outbox.findOne({idempotencyKey});
   return {provider:'sandbox',id:saved.id,synthetic:true};
  }
  await db.outbox.insertOne(row);
  return {provider:'sandbox',id:row.id,synthetic:true};
 }
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetch('https://api.resend.com/emails',{method:'POST',
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json',
    ...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{})},
   body:JSON.stringify({from:env.FROM_EMAIL,to:[to],subject,text}),signal:controller.signal});
  if(!r.ok)throw Error('Academic email provider returned '+r.status);
  const response=await r.json().catch(()=>null);
  if(typeof response?.id!=='string'||!response.id)
   throw Error('Academic email provider did not confirm acceptance identity.');
  return {provider:'resend',id:response.id,providerAccepted:true};
 }finally{clearTimeout(timeout)}
}
// A Telegram API response confirms provider acceptance, never human receipt.
async function sendTelegram(chatId,message,deliveryKey=''){
 if(!Number.isSafeInteger(Number(chatId))||Number(chatId)<=0)throw Error('Telegram chat is not verified.');
 const text=String(message||'');
 if(!text||text.length>4000)throw Error('Telegram notice invalid.');
 if(config.sandbox){
  const item={id:uid('TG'),to:'telegram:'+chatId,subject:'IPS Telegram notification',
   text,provider:'telegram-sandbox',synthetic:true,createdAt:now(),
   ...(deliveryKey?{idempotencyKey:deliveryKey}:{})};
  if(deliveryKey){
   await db.outbox.updateOne({idempotencyKey:deliveryKey},{$setOnInsert:item},{upsert:true});
   const original=await db.outbox.findOne({idempotencyKey:deliveryKey});
   return {provider:'telegram-sandbox',id:original.id,synthetic:true};
  }
  await db.outbox.insertOne(item);
  return {provider:'telegram-sandbox',id:item.id,synthetic:true};
 }
 if(!telegramConfigured(env))throw Error('Telegram provider is not configured.');
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({chat_id:Number(chatId),text,disable_web_page_preview:true}),
   signal:controller.signal});
  if(!r.ok)throw Error('Telegram provider rejected outgoing message.');
  const answer=await r.json().catch(()=>null);
  if(answer?.ok!==true||!Number.isSafeInteger(answer?.result?.message_id))
   throw Error('Telegram provider did not confirm accepting the message.');
  return {provider:'telegram',id:String(answer.result.message_id),providerAccepted:true};
 }finally{clearTimeout(timeout)}
}
async function audit(actor,action,ref='',details={}){
 const assisted=actor?.rootAssistedBy===rootEmail;
 await db.audit.insertOne({id:uid('AUD'),at:now(),
  actorId:assisted?rootEmail:actor?.id||'system',
  actorRole:assisted?'root':actor?.role||'system',
  action,ref:String(ref),details:assisted?{...details,rootAssisted:true,selectedAccountId:actor.id,selectedRole:actor.role}:details});
}
// Every non-transactional notice uses the same durable delivery queue. Provider acceptance
// is not a read receipt; no academic subject, name, price, file or message is emailed.
async function queuePrivateNotice(to,kind,notificationId,accountId='',actionText='',consent={}){
 const recipient=email(to);
 if(!validEmail(recipient))throw Error('A verified email address is required for private notices.');
 await db.notificationDeliveries.insertOne({
  id:uid('OUT'),notificationId,accountId,to:recipient,channel:'email',...consent,
  subject:'IPS Academic Services — new private update',
  text:(accountId?'A private IPS Academic Services update is ready in your secure workspace.\n':
   'Your verified IPS Academic Services enquiry has a private update.\n')+
       (actionText||'Sign in: '+config.origin)+'\n\nFor security, this email contains no academic case details.',
  kind,status:'pending',attempts:0,nextAttemptAt:now(),createdAt:now()
 });
}
async function queueTelegramNotice(accountId,chatId,kind,notificationId,generation,consent={}){
 await db.notificationDeliveries.insertOne({id:uid('OUT'),notificationId,
  accountId,channel:'telegram',chatId:Number(chatId),telegramGeneration:generation,...consent,
  text:'A private IPS Academic Services update is ready in your secure workspace.\\n'+
       'Sign in: '+config.origin+'\\nNo academic case details are sent in Telegram.',
  kind,status:'pending',attempts:0,nextAttemptAt:now(),createdAt:now()});
}
async function notify(accountId,message,kind='academic_work',options={}){
 if(!accountId)return;
 const item={id:uid('NT'),accountId,message,kind,read:false,createdAt:now()};
 await db.notifications.insertOne(item);
 if(options.workspaceOnly===true)return;
 if(accountId===rootEmail){
  // Root is not an ordinary account but urgent operating exceptions must
  // reach an independent, secured on-call mailbox.
  if(['intake_escalation','qa_escalation','communication_failure',
    'privacy_request','security_incident'].includes(kind))
   await queuePrivateNotice(rootEmail,kind,item.id,rootEmail);
  return;
 }
 const owner=await db.accounts.findOne({id:accountId,verified:true,status:'active'},
  {projection:{email:1,contactPreference:1,telegramChatId:1,telegramVerifiedAt:1,telegramGeneration:1,telegramConnectionStatus:1}});
 // Quote-specific consent overrides account-level notification defaults, but only for
 // that verified quote owner. All unrelated messages keep the chosen profile preference.
 const channel=options.channel||owner?.contactPreference;
 if(owner?.email&&channel==='email')
  await queuePrivateNotice(owner.email,kind,item.id,accountId,'',options.quoteId?{quoteId:options.quoteId}:{});
 else if(channel==='telegram'&&owner?.telegramChatId&&owner?.telegramVerifiedAt&&
  owner?.telegramConnectionStatus==='confirmed'&&owner.telegramGeneration)
  await queueTelegramNotice(accountId,owner.telegramChatId,kind,item.id,owner.telegramGeneration,options.quoteId?{quoteId:options.quoteId}:{});
 else if(channel==='telegram')
  await db.notifications.updateOne({accountId:rootEmail,kind:'communication_failure',ref:item.id},
   {$setOnInsert:{id:uid('NT'),accountId:rootEmail,kind:'communication_failure',
    ref:item.id,message:'IPS account '+accountId+
     ' selected Telegram without a confirmed private bot destination; secure workspace update retained.',
    read:false,createdAt:now()}},{upsert:true});
}
async function notifyQuotation(q,message,kind='quotation'){
 // A quote's explicit written contact selection is authoritative for quote updates.
 // Claimed quotes notify their verified owner; verified guests receive only generic
 // email notices, and never academic detail, price, terms or private correspondence.
 if(q.studentId){
  await notify(q.studentId,message,kind,{channel:q.contactChannel||'workspace',quoteId:q.id});
 }else if(q.contactVerified&&q.contactChannel==='email'){
  if(q.status==='offered'){
   // Read the current verified offer and fence concurrent link rotations.
   const at=now(),offerFilter={id:q.id,studentId:'',contactVerified:true,
    contactChannel:'email',status:'offered',scopeDecision:'approved',
    expires:{$gte:at.toISOString().slice(0,10)}};
   let current=await db.quotes.findOne(offerFilter);
   if(current){
    if(current.guestOfferVersion!==current.offerVersion||
       !(current.guestOfferUntil instanceof Date)||!(current.guestOfferUntil>at)||
       !guestOfferDeliveryGeneration(current,security)){
     const nonce=strongToken(),until=new Date(Math.min(
      at.getTime()+7*86400000,new Date(current.expires+'T23:59:59.999Z').getTime()));
     const exactOffer={...offerFilter,offerVersion:current.offerVersion,contactEmail:current.contactEmail};
     current=await db.quotes.findOneAndUpdate({...exactOffer,
      guestOfferNonce:current.guestOfferNonce??null,guestOfferVersion:current.guestOfferVersion??null,
      guestOfferUntil:current.guestOfferUntil??null},
      {$set:{guestOfferNonce:nonce,guestOfferVersion:current.offerVersion,
       guestOfferUntil:until,updatedAt:at}},{returnDocument:'after'})||
      await db.quotes.findOne(exactOffer);
    }
    const generation=guestOfferDeliveryGeneration(current,security);
    if(generation&&current.guestOfferVersion===current.offerVersion&&
       current.guestOfferUntil instanceof Date&&current.guestOfferUntil>now()){
     const token=Buffer.from(security.digest('ips-guest-offer-link:'+
      current.id+':'+current.offerVersion+':'+current.guestOfferNonce),'hex').toString('base64url');
     const link=config.origin+'/#guestoffer='+token+'&ref='+encodeURIComponent(current.id);
     await queuePrivateNotice(current.contactEmail,kind,uid('GUEST-NOTICE'),'',
      'Read your written quotation securely, without creating an account (link expires on '+
       current.guestOfferUntil.toISOString().slice(0,10)+'): '+link,{quoteId:current.id,
       guestNoticeType:'offer_link',guestOfferVersion:current.offerVersion,guestOfferGeneration:generation});
     return;
    }
   }
  }
  await queuePrivateNotice(q.contactEmail,kind,uid('GUEST-NOTICE'),'',
   'IPS has updated your verified enquiry. If you need a new private quotation link, request one through IPS: '+config.origin,
    {quoteId:q.id,guestNoticeType:'enquiry_update'});
 }
 if(q.contactChannel==='telegram'&&!q.studentId){
  // A Telegram username alone is not a verified bot chat destination. Do not
  // misrepresent this as delivered, nor silently substitute unsolicited email.
  await db.quotes.updateOne({id:q.id},{$set:{outboundStatus:'telegram_not_connected',updatedAt:now()}});
  await db.notifications.updateOne({accountId:rootEmail,kind:'communication_failure',ref:q.id},
   {$setOnInsert:{id:uid('NT'),accountId:rootEmail,kind:'communication_failure',
    ref:q.id,message:'Telegram delivery not connected for academic enquiry '+q.id+
     '. Use the authenticated IPS workspace until the approved channel is available.',
    read:false,createdAt:now()}},{upsert:true});
 }
}
async function resolveActor(req,signal){
 const token=security.read(req);
 if(!token)return null;
 if(token.role==='root'){
  if(token.id!==rootEmail)return null;
  const root=await db.rootCredentials.findOne({id:rootEmail,sessionVersion:token.version},
   {projection:{id:1},signal});
  return root?{id:rootEmail,email:rootEmail,name:'Nyoro',role:'root',status:'active',
   verified:true,department:'',approved:true}:null;
 }
 const row=await db.accounts.findOne({id:token.id,status:'active',verified:true,sessionVersion:token.version},{signal});
 if(!row||row.closureLease?.expiresAt>now()||row.reviewWorkforceOnly===true||token.role!==row.role||!['student','specialist','manager','staff'].includes(row.role))return null;
 if(row.role==='specialist'&&row.approved!==true)return null;
 // A permanently departed or missing reporting manager cannot authorize a
 // late staff relationship. Temporary suspension remains a Root coverage issue.
 if(row.role==='staff'&&!await db.accounts.findOne({id:row.managerId,role:'manager',
   department:row.department,verified:true,status:{$in:['active','suspended']}},{projection:{id:1},signal}))return null;
 const actor=publicAccount(row);
 // Resolve team authority afresh on every authenticated request. The scope
 // is server-only and non-enumerable so it never leaks into /api/session.
 if(row.role==='manager'){
  const team=await db.accounts.find({role:'staff',managerId:row.id,department:row.department},
   {projection:{id:1,_id:0},signal}).toArray();
  Object.defineProperty(actor,'managedStaffIds',{value:team.map(x=>x.id),enumerable:false});
 }
 return actor;
}
function authorize(req,res,roles){
 if(!req.actor){res.status(401).json({error:'Please sign in to your private IPS Academic Services workspace.'});return false}
 if(roles&&!roles.includes(req.actor.role)){res.status(403).json({error:'This academic company action is outside your assigned authority.'});return false}
 return true;
}
function department(req,res,allowed){
 if(!authorize(req,res,['root','manager','staff']))return false;
 if(req.actor.role==='root')return true;
 if(!allowed.includes(req.actor.department)){res.status(403).json({error:'Another IPS department is responsible for this action.'});return false}
 return true;
}
const databaseUnavailable=e=>new Set(['TimeoutError','AbortError','MongoNetworkError','MongoNetworkTimeoutError',
 'MongoServerSelectionError','MongoServerClosedError','MongoNotConnectedError','WaitQueueTimeoutError',
 'MongoPoolClearedError','MongoOperationTimeoutError']).has(e?.name);
const retryAfterDatabase=res=>res.set('Retry-After','5').status(503).json({
 error:'IPS could not confirm database access. Check the current record before retrying.'
});
function wrap(handler){return async(req,res)=>{try{await handler(req,res)}catch(e){
 console.error('IPS Academic Services operation failed',e?.name||'Error');
 if(!res.headersSent){
  if(databaseUnavailable(e))return retryAfterDatabase(res);
  res.status(500).json({error:'IPS could not confirm the operation. Reload the current record before retrying.'});
 }
}}}
const inspectAcademicUpload=buffer=>inspectAcademicFile(buffer,{env,sandbox:config.sandbox});
const ctx={app,db,documentBucket,inspectAcademicUpload,env,config,security,throttle,sendEmail,sendTelegram,rootEmail,notify,notifyQuotation,audit,authorize,department,wrap,now,uid};
// The actual IPS workspaces are publicly inspectable ONLY on the dedicated,
// fictional-data Render/Atlas review deployment. These endpoints cannot turn
// on in staging, production, local developer databases or paid environments.
// The users are deliberately fictional; ordinary authorization still applies.
// Dedicated localhost-only runner gate for the actual in-product company tour.
// No public service, production database or real provider may enable this path.
const localTourTest=config.sandbox===true&&config.prod===false&&
 env.NODE_ENV==='test'&&env.IPS_ACADEMIC_MODE==='evaluation'&&
 env.IPS_ACADEMIC_LOCAL_TOUR_TEST==='true'&&
 env.IPS_ACADEMIC_TEST_SETTLEMENT!=='true'&&
 env.PUBLIC_APP_URL==='http://127.0.0.1:18122'&&
 env.MONGODB_URI==='mongodb://127.0.0.1:27017/ips_academic_sandbox'&&
 !env.RESEND_API_KEY&&!env.TELEGRAM_BOT_TOKEN&&!env.STRIPE_SECRET_KEY;
const fictionalReviewEntry=isPublicFictionalReview(env,config)||localTourTest;
app.get('/api/review/roles',(_req,res)=>{
 if(!fictionalReviewEntry)return res.status(404).json({error:'Review-only entry is unavailable.'});
 res.json({available:true,fictionalOnly:true,paymentsDisabled:true,
  roles:DEMO_ROLES.map(({role,key,label,department,id})=>({role,key:key||role,label,department:department||null,id}))});
});
app.post('/api/review/enter',wrap(async(req,res)=>{
 if(!fictionalReviewEntry)return res.status(404).json({error:'Review-only entry is unavailable.'});
 // The public review gate only admits fixed synthetic identities. Reserve
 // enough guarded entries for a full one-start review plus a standalone
 // chapter in the same 15-minute window. Never change real sign-in limits.
 if(await throttle.limited(req,'academic-review-workspace-entry',150))
  return res.status(429).json({error:'Too many review entry attempts. Please retry.'});
 const chosen=DEMO_ROLES.find(x=>(x.key||x.role)===req.body?.role);
 if(!chosen)return res.status(400).json({error:'Choose an authorized fictional IPS review workspace.'});
 if(chosen.role==='root'){
  const root=await db.rootCredentials.findOne({id:rootEmail},{projection:{sessionVersion:1}});
  if(!root)return res.status(503).json({error:'Fictional Root review identity is unavailable.'});
  security.set(res,{id:rootEmail,role:'root',version:root.sessionVersion});
  await audit({id:rootEmail,role:'root'},'academic_public_fictional_review_entry','root');
  return res.json({fictionalOnly:true,account:{id:rootEmail,email:rootEmail,name:'Nyoro',
   role:'root',status:'active',verified:true,approved:true}});
 }
 const a=await db.accounts.findOne({id:chosen.id,role:chosen.role,
  ...(chosen.department?{department:chosen.department}:{}),
  synthetic:true,verified:true,status:'active'});
 if(!a||(chosen.role==='specialist'&&!a.approved))
  return res.status(503).json({error:'The selected fictional review identity is unavailable.'});
 security.set(res,{id:a.id,role:a.role,version:a.sessionVersion});
 await audit(a,'academic_public_fictional_review_entry',a.id,{role:a.role});
 return res.json({fictionalOnly:true,account:publicAccount(a)});
}));
app.get('/api/health',wrap(async(_req,res)=>{
  let databaseReady=false;
 if(mongoose.connection.readyState===1){
  try{const health=await raw.command({ping:1},{signal:AbortSignal.timeout(3500)});databaseReady=health.ok===1}
  catch{databaseReady=false}
 }
 return res.status(databaseReady?200:503).json({
 ready:databaseReady,
 product:'IPS Academic Services',identity:'academic-services-only',release:'academic-company-2026-v1',
 // Source-bound proof only. No secret values or production feature flags.
 sourceCommit:config.sandbox?String(env.RENDER_GIT_COMMIT||''):undefined,
 environment:config.sandbox?'ISOLATED_ACADEMIC_REVIEW':config.staging?'STAGING_REAL_PROVIDER_VALIDATION':'PRODUCTION',
 payments:'integration-pending',
 documentScreening:scanConfiguration(env).host?'configured_not_proven':
  (config.sandbox?'synthetic_not_scanned':'unavailable'),
 resendWebhook:env.RESEND_WEBHOOK_SECRET?'configured_not_proven':'unavailable',
 database:databaseReady?'connected':'unavailable'
 });
}));
app.get('/api/catalogue',(_req,res)=>res.json({
 company:'IPS Academic Services',categories:CATEGORIES,services:SERVICES,
 levels:ACADEMIC_LEVELS,departments:Object.entries(DEPARTMENTS).map(([id,name])=>({id,name})),
 academicIntegrityNotice,noPhoneCalls:true,specialistAgreement:SPECIALIST_AGREEMENT,
 accountClosureRehearsal:localTourTest,
 telegramBotUsername:telegramConfigured(env)?env.IPS_TELEGRAM_BOT_USERNAME:''
}));
// Root's assisted workspaces reuse the genuine Student and Specialist APIs without changing
// the Root session. Every delegated mutation is attributed to Nyoro, never the client.
app.use('/api',async(req,res,next)=>{
 if(req.path==='/health'||req.path==='/catalogue')return next();
 try{
  const signal=AbortSignal.timeout(6500);
  req.actor=await resolveActor(req,signal);
  const targetId=String(req.get('X-IPS-Root-Workspace-Target')||'');
  if(!targetId)return next();
  if(req.actor?.role!=='root')return res.status(403).json({error:'Only Nyoro Root Admin can open assisted academic workspaces.'});
  if(!/^(?:STU|SPC)-[A-Z0-9-]{4,55}$/.test(targetId))
   return res.status(400).json({error:'Choose a real Student or Specialist workspace from the IPS directory.'});
  if(!(/^(?:\/academic\/|\/support(?:\/|$)|\/notifications(?:\/|$))/.test(req.path)||
   (['GET','HEAD'].includes(req.method)&&(/^\/finance\/(?:my-billing|work-logs|disputes|my-compensation)$/.test(req.path)||
    /^\/finance\/compensation\/[^/]+$/.test(req.path)))||
   /^\/operations\/inbox$/.test(req.path)||/^\/operations\/[^/]+\/(?:files|upload|upload-reference-binary)$/.test(req.path)||
   (['GET','HEAD'].includes(req.method)&&(/^\/operations\/direct-message$/.test(req.path)||
    /^\/operations\/direct-message\/[^/]+\/thread$/.test(req.path)))))
   return res.status(403).json({error:'Root assisted workspaces cannot change identity, authentication or administration.'});
  const permittedRead=['GET','HEAD'].includes(req.method);
  const rootOfficialMessage=req.method==='POST'&&(
   /^\/academic\/commissions\/[^/]+\/messages$/.test(req.path)||
   /^\/academic\/quotes\/[^/]+\/messages$/.test(req.path));
  const evaluationAction=req.method==='POST'&&config.sandbox&&
   (/^\/academic\/quotes$/.test(req.path)||
    /^\/academic\/quotes\/[^/]+\/files-binary$/.test(req.path)||/^\/support$/.test(req.path)||
    /^\/support\/[^/]+\/reply$/.test(req.path)||
    /^\/academic\/quotes\/[^/]+\/decision$/.test(req.path)||
    /^\/academic\/commissions\/[^/]+\/(?:submission|submission-binary|student-decision)$/.test(req.path)||
    /^\/operations\/[^/]+\/(?:upload|upload-reference-binary)$/.test(req.path));
  if(!permittedRead&&!rootOfficialMessage&&!evaluationAction)
   return res.status(403).json({error:'Root can inspect and coordinate here. Identity, consent, personal settings and client acceptance cannot be forged.'});
  const target=await db.accounts.findOne({id:targetId,role:{$in:['student','specialist']},
   verified:true,status:'active',...(targetId.startsWith('SPC')?{approved:true}:{})},{signal});
  if(!target)return res.status(404).json({error:'Selected academic workspace is inactive or unavailable.'});
  if(evaluationAction&&target.synthetic!==true)return res.status(403).json({error:'Assisted Student/Specialist simulations require fictional review identities.'});
  req.rootOperatorId=rootEmail;
  req.actor={...publicAccount(target),rootAssistedBy:rootEmail,rootEvaluation:config.sandbox&&target.synthetic===true};
  if(rootOfficialMessage)req.rootOfficialMessage=true;
  next();
 }catch(e){
  if(databaseUnavailable(e))return retryAfterDatabase(res);
  res.status(503).json({error:'This workspace authorization could not be verified.'});
 }
});
// The fictional commissioning route must be AFTER the real /api authentication
// middleware. Mounting it earlier leaves req.actor unset and always returns 401.
// Evaluation-only exception: proves the other academic operating workflows
// without charging, issuing a receipt or weakening the actual payment gate.
app.post('/api/review/tour/fictional-commission',wrap(async(req,res)=>{
 if(!fictionalReviewEntry)return res.status(404).json({error:'Fictional tour unavailable.'});
 if(!authorize(req,res,['root']))return;
 if(await throttle.limited(req,'academic-review-tour-commission',8))
  return res.status(429).json({error:'Too many fictional commissioning attempts.'});
 const id=String(req.body?.commissionId||'');
 if(!/^IPS-A-[A-F0-9]{18}$/.test(id))
  return res.status(400).json({error:'A real test commission reference is required.'});
 const p=await db.projects.findOne({id,studentId:'STU-DEMO-2026',
  status:'awaiting_payment_integration',paymentStatus:'not_collected'});
 if(!p||!String(p.subject||'').startsWith('[IPS-TOUR] '))
  return res.status(409).json({error:'Only a fresh, accepted fictional tour enquiry may be advanced.'});
 const q=await db.quotes.findOne({id:p.quoteId,studentId:'STU-DEMO-2026',
  status:'accepted',subject:p.subject,scopeDecision:'approved'});
 if(!q||Date.now()-new Date(q.createdAt).getTime()>120*60000||
  !Number.isInteger(q.priceMinor)||q.priceMinor<1)
  return res.status(409).json({error:'A recently accepted, actually reviewed tour quotation is required.'});
 const updated=await db.projects.findOneAndUpdate({id:p.id,
  status:'awaiting_payment_integration',paymentStatus:'not_collected'},
  {$set:{status:'ready_for_assignment',paymentStatus:'synthetic_test_only',
   evaluationPayment:true,fictionalTourOnly:true,updatedAt:now()}},
  {returnDocument:'after'});
 if(!updated)return res.status(409).json({error:'The tour commissioning boundary changed concurrently.'});
 await db.projects.updateOne({id:p.id,'milestones.name':'Commission/payment verification'},
  {$set:{'milestones.$.status':'synthetic_test_only','milestones.$.at':now()}});
 await audit(req.actor,'academic_review_tour_fictional_commission',p.id,
  {fictionalOnly:true,realPayment:false});
 res.json({success:true,fictionalOnly:true,realPayment:false,commissionId:p.id,
  status:'ready_for_assignment'});
}));
app.get('/api/session',wrap(async(req,res)=>{
 if(!req.actor)return res.status(401).json({error:'Not signed in.'});
 res.json({account:req.actor});
}));
registerIdentityRoutes(ctx);
registerPrivacyReviewRoutes(ctx);
registerAccountClosureRoutes(ctx,localTourTest);
registerSpecialistApplicationRoutes(ctx);
registerExpertiseReviewRoutes(ctx);
registerAcademicRoutes(ctx);
registerAssignmentOfferRoutes(ctx);
registerPublicContactRoutes(ctx);
registerSupportRoutes(ctx);
registerCompanyPolicyRoutes(ctx);
registerOperationsRoutes(ctx);
registerTelegramRoutes(ctx);
registerFinanceRoutes(ctx);
registerPeopleGovernanceRoutes(ctx);
registerTourMailbox(ctx,fictionalReviewEntry);
// Open a fresh, non-login personnel record for the owner-started tour. The
// tour then performs each decision through the ordinary governed workspace.
app.post('/api/review/workforce-run',wrap(async(req,res)=>{
 if(!fictionalReviewEntry)return res.status(404).json({error:'Fictional review operation unavailable.'});
 if(!authorize(req,res,['root']))return;
 if(req.get('origin')!==config.origin)return res.status(403).json({error:'Start the rehearsal inside the IPS review workspace.'});
 if(await throttle.limited(req,'academic-fictional-workforce-run',6))
  return res.status(429).json({error:'Too many workforce rehearsals in this review window.'});
 const manager=await db.accounts.findOne({id:'EMP-MANAGER-2026',role:'manager',
  department:'client_relations',verified:true,status:'active',synthetic:true},{projection:{id:1}});
 if(!manager)return res.status(503).json({error:'Fictional Client Relations coverage is unavailable.'});
 const id=uid('EMP-TOUR-WORKFORCE'),at=now();
 await db.accounts.insertOne({id,name:'Fictional workforce rehearsal '+id.slice(-8),
  email:id.toLowerCase()+'@example.invalid',role:'staff',department:'client_relations',managerId:manager.id,
  status:'active',verified:true,approved:false,synthetic:true,reviewWorkforceOnly:true,sessionVersion:1,
  createdAt:at,updatedAt:at,lastLoginAt:at,contactPreference:'workspace'});
 await audit(req.actor,'academic_fictional_workforce_rehearsal_opened',id);
 res.status(201).json({id,fictionalOnly:true,loginAvailable:false});
}));
// Only a fresh ordinary demo ticket may be aged. The actual escalation
// worker then runs unchanged and no live clock, source record, or provider is touched.
app.post('/api/review/support-clock',wrap(async(req,res)=>{
 if(!fictionalReviewEntry)return res.status(404).json({error:'Fictional review operation unavailable.'});
 if(!authorize(req,res,['root']))return;
 if(req.get('origin')!==config.origin)return res.status(403).json({error:'Start the rehearsal inside the IPS review workspace.'});
 const id=typeof req.body?.ticketId==='string'?req.body.ticketId:'';
 if(req.body?.confirmFictionalWait!==true||!/^IPS-S-[A-F0-9]{18}$/.test(id))
  return res.status(400).json({error:'Identify a fresh fictional tour support ticket and confirm simulated elapsed time.'});
 const at=now(),before=new Date(at.getTime()-7*86400000);
 const doc=await db.support.findOneAndUpdate({id,ownerId:'STU-DEMO-2026',ownerRole:'student',category:'academic_service',
  status:'open',assignedTo:'',subject:/^\[IPS TOUR\] Written assistance [a-f0-9-]{12}$/,
  createdAt:{$gte:new Date(at.getTime()-20*60000)},independentReview:{$exists:false},reviewAgingSimulation:{$exists:false},
  replies:{$size:1}},{$set:{updatedAt:before,reviewAgingSimulation:{by:req.actor.id,at,fictional:true}}},{returnDocument:'after'});
 if(!doc)return res.status(409).json({error:'This ticket is not a fresh, unassigned fictional tour fixture.'});
 await audit(req.actor,'academic_review_support_wait_simulated',id,{fictionalOnly:true});
 res.json({ticketId:id,fictionalOnly:true,simulatedWaiting:true});
}));
beginCompanyAutomation(ctx);
const dist=path.join(path.dirname(fileURLToPath(import.meta.url)),'../public');
app.use(express.static(dist,{index:false,maxAge:0}));
app.get('*',(req,res)=>res.sendFile(path.join(dist,'index.html')));
const port=Number(env.PORT||8080);
app.listen(port,'0.0.0.0',()=>console.log('IPS ACADEMIC SERVICES runtime',config.sandbox?'ISOLATED ACADEMIC REVIEW':config.staging?'STAGING PROVIDER VALIDATION':'production',port));
