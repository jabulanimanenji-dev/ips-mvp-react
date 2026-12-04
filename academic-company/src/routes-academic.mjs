// IPS Academic Services: genuine scoped academic enquiries, cases, commissions and QA.
import crypto from 'node:crypto';
import express from 'express';
import {PRIVACY_NOTICE_VERSION,ACADEMIC_INTEGRITY_VERSION,email,validEmail,validUsername,publicDocument,normalizeFilename,validToken,strongToken} from './security.mjs';
import {guestReferenceEligibility,guestReferenceAccess,guestReferenceSummary} from './guest-reference.mjs';
import {SERVICES,SERVICE_MAP,ACADEMIC_LEVELS,requestedServices,serviceScopeName,hasRequiredExpertise,normalizeTools} from './catalogue.mjs';
import {prepareChallenge,dispatchChallenge,eligibilityFilter} from './challenge-delivery.mjs';
import {SPECIALIST_AGREEMENT_VERSION} from './specialist-agreement.mjs';
import {reviewedVersion,quoteDecisionPlan,sameQuoteDecision,ensureAcceptedCommission,reconcileUnpaidWithdrawal} from './quote-commission.mjs';
import {caseStaffScope,caseFilter} from './case-access.mjs';
import {persistNewDocument,uncertainDocumentIncident} from './document-persistence.mjs';
import {qaFindingPlan,qualityTransition,withdrawDraftTransition,recallDeliveryTransition,clientDecisionTransition,studentDocumentVisible,specialistDocumentVisible,exactField,reviewedArtifactMatches,updatedMilestones,assignmentWorkFence,documentAssignment} from './case-lifecycle.mjs';
import {reserveSpecialistCapacity,releaseReservation,reservationFilter,syncSpecialistCapacity} from './assignment-recovery.mjs';
import {scopeFeasibility} from './specialist-continuity.mjs';
import {validAcademicReference} from './support-context.mjs';

export function registerAcademicRoutes(ctx){
 const {app,db,documentBucket,inspectAcademicUpload,config,env,security,throttle,rootEmail,notify,notifyQuotation,audit,authorize,department,wrap,now,uid}=ctx;
 const allowedChannels=['workspace','email','telegram'];
 const quoteView=q=>{
  const x=publicDocument(q);delete x.verifyHash;delete x.verifyUntil;delete x.internalEvaluation;
  delete x.ownershipHistory;delete x.assignedBy;delete x.ownerAssignedAt;
  delete x.intakeRetryKey;delete x.intakeRetryPayload;delete x.intakeEmailAccepted;
  delete x.intakeEmailLease;delete x.intakeEmailLeaseUntil;
  delete x.guestVerificationDelivery;delete x.guestVerificationResentAt;
  delete x.scopeFeasibility;delete x.offerFeasibility;
  if(['offered','expired'].includes(x.status))x.offerVersion=reviewedVersion(q);
  x.scopeRevision=q.scopeRevision??0;
  return x;
 };
 const commissionView=(p,a)=>{
  const x=publicDocument(p);
  if(a?.role!=='root'){delete x.assignmentReplacementHistory;delete x.deliveryRecallHistory;}
  if(a?.role!=='root'&&a?.department!=='academic_delivery')delete x.specialistCoverageHistory;
  if(a?.role!=='root'&&a?.department!=='academic_delivery'&&!(a?.role==='specialist'&&x.specialistCoverageRequest?.specialistId===a.id))delete x.specialistCoverageRequest;
  if(['student','specialist'].includes(a?.role)){
   delete x.draftWithdrawalHistory;
   delete x.holdHistory;
   if(x.operationalHold)x.operationalHold={previousStatus:x.operationalHold.previousStatus,at:x.operationalHold.at};
  }
  if(a?.role==='student'){
   delete x.assignmentOffer;delete x.assignmentHistory;delete x.specialistFeeMinor;
   if(x.pendingFileId!==x.releasedFileId)delete x.pendingFileId;
   delete x.caseOwnershipHistory;delete x.acceptedAssignment;
   delete x.assignmentFeeProjectionPending;delete x.allocationReservationId;delete x.allocationFence;
   // Internal QA findings and rejected artifacts are not a Student delivery.
   delete x.qaOpenFindings;delete x.qaReviewHistory;
   if(p.pendingFileId!==p.releasedFileId||p.qaDecision!=='approve'){delete x.qaNote;delete x.qaReviewer;delete x.qaDecision;delete x.qaMode;}
  }else if(a?.role==='specialist'){
   delete x.studentId;delete x.priceMinor;delete x.coordinatorId;
   if(Array.isArray(x.assignmentHistory))x.assignmentHistory=x.assignmentHistory.filter(h=>h.specialistId===a.id);
   if(x.acceptedAssignment?.specialistId!==a.id)delete x.acceptedAssignment;
   if(x.assignmentOffer)delete x.assignmentOffer.createdBy;
   if(Array.isArray(x.qaReviewHistory))x.qaReviewHistory=x.qaReviewHistory.filter(r=>r.specialistId===a.id).map(({reviewerId,...r})=>r);
   // Pending findings from another assignment are internal until reviewed by IPS.
   if(p.assignmentReplacementHistory?.length&&p.qaOpenFindings&&!x.qaReviewHistory?.some(r=>r.fileId===p.qaOpenFindings.lastReviewFileId)){delete x.qaOpenFindings;delete x.qaNote;delete x.qaReviewer;}
  }
  return x;
 };
 const studentOwner=(a,p)=>a?.role==='student'&&a.id===p.studentId;
 const specialistOwner=(a,p)=>a?.role==='specialist'&&a.id===p.specialistId;
 // Department membership is not authority to read every academic case or file.
 const adminOf=(a,p)=>!!a&&(a.role==='root'||caseStaffScope(a,p));

 // Confidential academic enquiries belong to Client Relations until commissioned.
 // Academic Delivery and QA operate on case-scoped jobs, not the intake directory.
 const intakeQuoteFilter=a=>a.role==='root'||
  a.role==='manager'&&a.department==='client_relations'?{status:{$ne:'awaiting_contact_verification'}}:
  a.role==='student'?{studentId:a.id}:
  a.role==='staff'&&a.department==='client_relations'?
   {status:{$ne:'awaiting_contact_verification'},$or:[{assignedTo:a.id},{assignedTo:''},{assignedTo:null},
    {assignedTo:{$exists:false}}]}:null;
 const canSee=(a,p)=>!!a&&(studentOwner(a,p)||specialistOwner(a,p)||adminOf(a,p));
 const denial=(res)=>res.status(403).json({error:'You do not have access to this private academic record.'});
 const validateBrief=input=>{
  const serviceId=String(input?.serviceId||''),service=SERVICE_MAP.get(serviceId);
  const level=String(input?.academicLevel||''),subject=String(input?.subject||'').trim();
  const brief=String(input?.requirements||'').trim(),deadline=String(input?.deadline||'').trim();
  const instructions=String(input?.institutionGuidance||'').trim();
  const serviceIds=requestedServices(serviceId,input?.additionalServiceIds),requiredTools=normalizeTools(input?.requiredTools);
  if(!requiredTools)return {error:'Enter up to 16 required software or tool names, separated by commas.'};
  if(!service||!serviceIds)return {error:'Select only supported IPS academic services for this request.'};
  if(!ACADEMIC_LEVELS.includes(level))return {error:'Choose the correct academic level.'};
  if(subject.length<3||subject.length>140)return {error:'Enter an academic subject or research discipline.'};
  if(brief.length<25||brief.length>6000)return {error:'Describe the academic assistance needed in at least 25 characters.'};
  if(instructions.length>3000||deadline.length>60)return {error:'Instructions or deadline are too long.'};
  if(deadline){
   const actual=new Date(deadline+'T00:00:00.000Z');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||
      !Number.isFinite(actual.getTime())||actual.toISOString().slice(0,10)!==deadline)
    return {error:'Choose a real calendar date for the requested academic deadline.'};
   if(deadline<new Date().toISOString().slice(0,10))
    return {error:'The requested academic deadline cannot be in the past.'};
  }
  if(input?.integrityAcknowledged!==true)return {error:'Confirm that your request complies with academic integrity requirements.'};
  return {service,serviceId,serviceIds,requiredTools,level,subject,brief,deadline,instructions};
 };
 const utcDate=()=>new Date().toISOString().slice(0,10);
 const guestOffer=async input=>{
  const ref=String(input?.reference||''),token=String(input?.token||'');
  if(!/^IPS-Q-[A-F0-9]{18}$/.test(ref)||!validToken(token))return null;
  const q=await db.quotes.findOne({id:ref,studentId:'',contactVerified:true,
   contactChannel:'email',status:'offered',scopeDecision:'approved',
   expires:{$gte:utcDate()},guestOfferUntil:{$gt:now()}});
  if(!q||!validToken(q.guestOfferNonce)||q.guestOfferVersion!==q.offerVersion||
   ((q.deliveryDeadline??q.deadline)&&(q.deliveryDeadline??q.deadline)<utcDate()))return null;
  const expected=Buffer.from(security.digest('ips-guest-offer-link:'+
   q.id+':'+q.offerVersion+':'+q.guestOfferNonce),'hex').toString('base64url');
  if(expected.length!==token.length||
     !crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(token)))return null;
  return q;
 };

 // A review/offer must refer to the same brief the manager actually inspected.
 const scopeVersion=input=>{
  const v=input?.scopeRevision??0;
  return Number.isSafeInteger(v)&&v>=0?v:null;
 };
 const sameScope=(q,v)=>!!q&&v!==null&&(q.scopeRevision??0)===v;
 const calendarDate=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
 };
 const reviewedOffer=(input,current)=>{
  const total=Number(input?.priceMinor),terms=String(input?.terms||'').trim(),
   deliverables=String(input?.deliverables||'').trim();
  const raw=input?.revisionAllowance;
  const revisions=raw===undefined||raw===''?(current?.revisionAllowance??1):
   (typeof raw==='number'||typeof raw==='string'?Number(raw):NaN);
  if(!Number.isSafeInteger(revisions)||revisions<0||revisions>5)
   return {error:'State the included revision allowance as 0–5 review rounds.'};
  const deliveryDeadline=input?.deliveryDeadline===undefined?
   (current?.deliveryDeadline??current?.deadline??''):input.deliveryDeadline;
  if(typeof deliveryDeadline!=='string'||deliveryDeadline&&
   (!calendarDate(deliveryDeadline)||deliveryDeadline<utcDate()))
   return {error:'Choose a real agreed delivery date that is not in the past.'};
  const requested=String(input?.expires||'').trim();
  let expires=requested||(current?.expires>=utcDate()?current.expires:
   new Date(Date.now()+14*86400000).toISOString().slice(0,10));
  if(!requested&&deliveryDeadline&&expires>deliveryDeadline)expires=deliveryDeadline;
  if(deliveryDeadline&&expires>deliveryDeadline)
   return {error:'A quotation cannot remain open beyond its agreed delivery date.'};
  if(!Number.isSafeInteger(total)||total<=0||total>100000000||
   terms.length<20||terms.length>2500||deliverables.length<15||deliverables.length>2000)
   return {error:'Provide a positive PLN price, complete academic deliverables and written terms.'};
  const expiryDate=new Date(expires+'T23:59:59.999Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(expires)||!Number.isFinite(expiryDate.getTime())||
   expiryDate.toISOString().slice(0,10)!==expires||
   expires<utcDate()||expiryDate.getTime()>Date.now()+366*86400000)
   return {error:'Choose a real quotation expiry date from today up to one year ahead (UTC date).'};
  return {priceMinor:total,currency:'PLN',terms,deliverables,expires,deliveryDeadline,revisionAllowance:revisions};
 };
 const quoteBase=(input,valid,owner)=>({
  id:uid('IPS-Q'),studentId:owner?.id||'',username:owner?.username||String(input?.username||''),
  contactEmail:owner?.email||email(input?.email),
  serviceId:valid.serviceId,serviceName:serviceScopeName(valid.serviceIds),academicLevel:valid.level,
  ...(valid.serviceIds.length>1?{serviceIds:valid.serviceIds}:{}),...(valid.requiredTools.length?{requiredTools:valid.requiredTools}:{}),
  subject:valid.subject,requirements:valid.brief,institutionGuidance:valid.instructions,deadline:valid.deadline,
  contactChannel:String(input?.contactChannel||'email'),telegramUsername:String(input?.telegramUsername||'').replace(/^@/,'').slice(0,40),
  integrityAcknowledged:true,academicIntegrityVersion:ACADEMIC_INTEGRITY_VERSION,
  privacyNoticeVersion:PRIVACY_NOTICE_VERSION,
  status:owner?'received':'awaiting_contact_verification',
  createdAt:now(),updatedAt:now(),...(owner?{scopeReviewRequestedAt:now()}:{}),priceMinor:null,currency:'PLN',
  assignedDepartment:'client_relations',assignedTo:'',assignedBy:'',ownerAssignedAt:null,
  ownershipHistory:[],reviewedBy:'',scopeDecision:'pending',
  scopeRevision:0,offerVersion:0,offerHistory:[],clarificationHistory:[],
  autoAcknowledged:!!owner
 });
 // A browser-generated request identity protects retries, not separate intentional
 // enquiries. The database unique index is authoritative across concurrent workers.
 // Scope guest identities to the email and signed-in identities to the actual owner.
 const intakeRetry=(input,q,scope)=>{
  if(input.requestId===undefined)return null; // compatibility with earlier API clients
  const id=String(input.requestId);
  if(!/^[A-Za-z0-9_-]{20,100}$/.test(id))return {error:'Invalid enquiry request identity.'};
  const key=security.digest('academic-intake:'+JSON.stringify([scope,id]));
  const payload=security.digest('academic-intake-payload:'+JSON.stringify([
   q.username,q.contactEmail,q.serviceId,q.academicLevel,q.subject,q.requirements,
   q.institutionGuidance,q.deadline,q.contactChannel,q.telegramUsername,...(q.priorCommissionId?[q.priorCommissionId]:[]),
   ...(q.serviceIds?[q.serviceIds]:[]),...(q.requiredTools?.length?[{requiredTools:q.requiredTools}]:[])]));
  return {key,payload};
 };
 const insertIntake=async(q,retry)=>{
  if(retry){q.intakeRetryKey=retry.key;q.intakeRetryPayload=retry.payload}
  try{await db.quotes.insertOne(q);return {created:true,quote:q}}
  catch(err){
   if(!retry||err?.code!==11000)throw err;
   const existing=await db.quotes.findOne({intakeRetryKey:retry.key});
   if(!existing)throw err;
   return {created:false,quote:existing,conflict:existing.intakeRetryPayload!==retry.payload};
  }
 };
 app.post('/api/academic/guest-quote',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-intake',5))return res.status(429).json({error:'Too many academic requests.'});
  const input=req.body||{},contactEmail=email(input.email),uname=String(input.username||'').trim();
  if(config.staging&&!config.allowedStagingEmails.includes(contactEmail))
   return res.status(403).json({error:'The IPS staging enquiry environment is limited to approved test identities.'});
  const valid=validateBrief(input);if(valid.error)return res.status(400).json({error:valid.error});
  if(!validEmail(contactEmail)||!validUsername(uname)||input.privacyConsent!==true)
   return res.status(400).json({error:'Provide a private username, verifiable email and consent.'});
  const channel=String(input.contactChannel||'email');
  if(!allowedChannels.includes(channel)||channel==='workspace')
   return res.status(400).json({error:'Guest quotations require an email or verified Telegram reply destination.'});
  if(channel==='telegram')
   return res.status(409).json({error:'A Telegram username alone is not a verified reply destination. Create and verify your private IPS account to connect your Telegram bot chat.'});
  const item=quoteBase(input,valid,null);
  const retry=intakeRetry(input,item,['guest',contactEmail]);
  if(retry?.error)return res.status(400).json({error:retry.error});
  // A durable challenge belongs to the exact enquiry. The same request
  // identity retrieves the existing row without replacing its challenge.
  item.contactVerified=false;
  const prepared=prepareChallenge(ctx,'guest_quote',item.id,item.contactEmail);
  Object.assign(item,prepared.fields);
  const result=await insertIntake(item,retry);
  if(result.conflict)return res.status(409).json({error:'This enquiry request identity was used for different instructions.'});
  const prior=result.quote;
  if(prior.contactVerified)return res.status(202).json({success:true,reference:prior.id,confirmationRequired:false});
  if(result.created)await audit({id:'guest',role:'guest'},'academic_guest_enquiry',item.id,{serviceId:valid.serviceId,...(item.serviceIds?{serviceIds:item.serviceIds}:{})});
  if(prior.guestVerificationDelivery&&prior.verifyUntil instanceof Date&&prior.verifyUntil>now())
   await dispatchChallenge(ctx,'guest_quote',prior.id,prior.guestVerificationDelivery.id);
  const current=await db.quotes.findOne({id:prior.id});
  if(current?.contactVerified)return res.status(202).json({success:true,reference:prior.id,confirmationRequired:false});
  const expired=!(current?.verifyUntil instanceof Date)||current.verifyUntil<=now();
  const accepted=!expired&&(['synthetic_dispatched','provider_accepted'].includes(current.guestVerificationDelivery?.status)||
   (!current.guestVerificationDelivery&&current.intakeEmailAccepted===true));
  res.status(202).json({success:true,reference:prior.id,confirmationRequired:true,
   verificationDispatched:accepted,verificationExpired:expired,
   message:accepted?'IPS issued a one-use verification link.':
    expired?'Your previous link expired. Request a replacement for the same reference.':
     'Your enquiry is recorded. IPS is processing email verification; request a replacement if needed.'});
 }));
 app.post('/api/academic/guest-confirm/resend',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-verify-resend',7))return res.status(429).json({error:'Too many verification requests. Please retry later.'});
  const reference=String(req.body?.reference||'').trim(),mail=email(req.body?.email);
  if(!/^IPS-Q-[A-F0-9]{18}$/.test(reference)||!validEmail(mail))
   return res.status(400).json({error:'Enter the original quotation reference and reply email.'});
  if(config.staging&&!config.allowedStagingEmails.includes(mail))
   return res.status(403).json({error:'Provider staging admits only approved test identities.'});
  // Explicit resend alone may rotate the challenge, even for an expired
  // legacy guest. Per-case CAS protects concurrent resends and verified cases.
  const at=now(),prepared=prepareChallenge(ctx,'guest_quote',reference,mail);
  const current=await db.quotes.findOneAndUpdate({id:reference,contactEmail:mail,
   ...eligibilityFilter('guest_quote'),
   $or:[{guestVerificationResentAt:{$exists:false}},
    {guestVerificationResentAt:{$lte:new Date(at.getTime()-60000)}}]},
   {$set:{...prepared.fields,guestVerificationResentAt:at,updatedAt:at},
    $unset:{intakeEmailAccepted:'',intakeEmailLease:'',intakeEmailLeaseUntil:''}},
   {returnDocument:'after'});
  if(current){
   await audit({id:'guest',role:'guest'},'academic_guest_verification_reissued',reference);
   await dispatchChallenge(ctx,'guest_quote',reference,prepared.id);
  }
  res.status(202).json({accepted:true,message:'If this enquiry is still awaiting verification, IPS is processing a replacement one-use link for your original reference.'});
 }));
 app.post('/api/academic/guest-confirm',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-confirm',12))return res.status(429).json({error:'Too many confirmation attempts.'});
  const token=String(req.body?.token||''),mail=email(req.body?.email),ref=String(req.body?.reference||'');
  if(!validToken(token)||!validEmail(mail))return res.status(400).json({error:'Invalid confirmation.'});
  const uploadToken=strongToken(),uploadUntil=new Date(now().getTime()+20*60000);
  const quote=await db.quotes.findOneAndUpdate({id:ref,contactEmail:mail,status:'awaiting_contact_verification',
   verifyHash:security.digest('academic-quote:'+token),verifyUntil:{$gt:now()}},
   {$set:{status:'received',contactVerified:true,scopeReviewRequestedAt:now(),updatedAt:now(),
     guestReferenceHash:security.digest('academic-guest-reference:'+uploadToken),guestReferenceUntil:uploadUntil},
    $unset:{verifyHash:'',verifyUntil:'',guestVerificationDelivery:'',guestVerificationResentAt:'',
     intakeEmailAccepted:'',intakeEmailLease:'',intakeEmailLeaseUntil:''}},{returnDocument:'after'});
  if(!quote)return res.status(400).json({error:'The private enquiry confirmation expired or was already used.'});
  // A guest who already owns a verified Student account must not have to
  // hunt for a reference and manually attach the same verified email twice.
  const account=await db.accounts.findOne({email:mail,role:'student',
   verified:true,status:'active'},{projection:{id:1,username:1}});
  if(account)await db.quotes.updateOne({id:quote.id,studentId:''},
   {$set:{studentId:account.id,username:account.username,updatedAt:now()},
    $unset:{guestReferenceHash:'',guestReferenceUntil:'',guestReferenceDelivery:'',guestReferenceResentAt:''}});
  await notify(rootEmail,'Verified guest academic enquiry '+quote.id+' awaits review','intake');
  await audit({id:'guest',role:'guest'},'academic_guest_enquiry_verified',quote.id);
  res.json({success:true,reference:quote.id,linkedToAccount:!!account,
   ...(!account?{guestReference:{reference:quote.id,token:uploadToken,expiresAt:uploadUntil}}:{}),
   message:account?'Your enquiry is verified and appears in your private Student workspace.':
    'Your enquiry is verified. IPS will email a private review link when your written quotation is ready; no account is required to see it.'});
 }));
 // A replacement upload credential goes only to the original verified mailbox.
 // Existing registered Student accounts use their own private file tray.
 app.post('/api/academic/guest-reference/request',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-reference-request',7))
   return res.status(429).json({error:'Please wait before requesting another private document link.'});
  const reference=String(req.body?.reference||'').trim(),mail=email(req.body?.email);
  if(!/^IPS-Q-[A-F0-9]{18}$/.test(reference)||!validEmail(mail))
   return res.status(400).json({error:'Enter the original quotation reference and verified reply email.'});
  if(config.staging&&!config.allowedStagingEmails.includes(mail))
   return res.status(403).json({error:'Provider staging admits only approved test identities.'});
  const at=now(),prepared=prepareChallenge(ctx,'guest_reference',reference,mail);
  const current=await db.quotes.findOneAndUpdate({id:reference,contactEmail:mail,...guestReferenceEligibility(),
   $or:[{guestReferenceResentAt:{$exists:false}},{guestReferenceResentAt:{$lte:new Date(at.getTime()-60000)}}]},
   {$set:{...prepared.fields,guestReferenceResentAt:at}},{returnDocument:'after'});
  if(current){
   await audit({id:'guest',role:'guest'},'academic_guest_reference_link_reissued',reference);
   await dispatchChallenge(ctx,'guest_reference',reference,prepared.id);
  }
  res.status(202).json({accepted:true,message:'If the original verified enquiry is still open for supporting documents, IPS will email a new private link. No new quotation was created.'});
 }));
 app.post('/api/academic/guest-reference/view',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-reference-view',30))
   return res.status(429).json({error:'Too many private document requests.'});
  const filter=guestReferenceAccess(ctx,String(req.body?.reference||''),String(req.body?.token||''));
  const q=filter?await db.quotes.findOne(filter):null;
  if(!q)return res.status(404).json({error:'This private document link is invalid, expired or no longer available. Request another link if your enquiry is still open.'});
  res.json({upload:guestReferenceSummary(q)});
 }));
 // Verified guests may inspect a written offer without compulsory registration.
 // The URL fragment remains client-side; only an expiring HMAC bearer credential
 // reaches this API via POST. No unverified email address can view private data.
 app.post('/api/academic/guest-offer/view',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-offer-view',30))
   return res.status(429).json({error:'Too many private quotation requests.'});
  const q=await guestOffer(req.body);
  if(!q)return res.status(404).json({error:'This private quotation link is invalid or expired. Request a new link from IPS.'});
  res.set('Cache-Control','no-store');
  res.json({offer:{reference:q.id,serviceName:q.serviceName,subject:q.subject,
   ...(q.serviceIds?{serviceIds:q.serviceIds}:{}),...(q.requiredTools?.length?{requiredTools:q.requiredTools}:{}),
   deliverables:q.deliverables,terms:q.terms,priceMinor:q.priceMinor,
   currency:q.currency,expires:q.expires,revisionAllowance:q.revisionAllowance??1,
   deliveryDeadline:q.deliveryDeadline??q.deadline??'',
   version:q.offerVersion,reviewRequested:q.guestReviewVersion===q.offerVersion},
   registrationRequiredToView:false,paymentsEnabled:false});
 }));
 app.post('/api/academic/guest-offer/request-changes',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-offer-changes',12))
   return res.status(429).json({error:'Too many quotation change requests.'});
  const note=String(req.body?.note||'').trim();
  if(note.length<20||note.length>3000)
   return res.status(400).json({error:'Explain the requested clarification in 20–3,000 characters.'});
  const q=await guestOffer(req.body);
  if(!q)return res.status(404).json({error:'This private quotation link is unavailable.'});
  const updated=await db.quotes.findOneAndUpdate({id:q.id,status:'offered',
   studentId:'',contactVerified:true,contactChannel:'email',contactEmail:q.contactEmail,
   scopeDecision:'approved',expires:{$gte:utcDate()},offerVersion:q.offerVersion,
   guestOfferVersion:q.offerVersion,guestOfferNonce:q.guestOfferNonce,guestOfferUntil:{$gt:now()},
   guestReviewVersion:{$ne:q.offerVersion}},
   {$set:{guestReviewVersion:q.offerVersion,guestReviewRequestedAt:now(),
    updatedAt:now()}},{returnDocument:'after'});
  if(!updated)return res.status(409).json({error:'This quotation link changed or expired, or IPS has already received a review request for this version.'});
  await db.quoteMessages.insertOne({id:uid('QM'),quoteId:q.id,
   actorId:'verified_guest',actorRole:'guest',audience:'student',
   body:note,createdAt:now()});
  await audit({id:'verified_guest',role:'guest'},'academic_guest_offer_changes_requested',q.id,
   {offerVersion:q.offerVersion});
  await notify(q.assignedTo||rootEmail,'Verified guest requested a change to written quotation '+q.id,'quote_message');
  res.status(202).json({success:true,reference:q.id,
   message:'IPS received your written request. We will review it before revising the quotation.'});
 }));
 app.post('/api/academic/guest-offer/decline',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-offer-decline',12))
   return res.status(429).json({error:'Too many quotation responses.'});
  const q=await guestOffer(req.body);
  if(!q)return res.status(404).json({error:'This private quotation link is unavailable.'});
  const changed=await db.quotes.findOneAndUpdate({id:q.id,status:'offered',
   studentId:'',contactVerified:true,contactChannel:'email',contactEmail:q.contactEmail,
   scopeDecision:'approved',expires:{$gte:utcDate()},offerVersion:q.offerVersion,
   guestOfferVersion:q.offerVersion,guestOfferNonce:q.guestOfferNonce,guestOfferUntil:{$gt:now()}},
   {$set:{status:'declined',clientDecisionAt:now(),updatedAt:now()},
    $unset:{guestOfferNonce:'',guestOfferUntil:'',guestOfferVersion:''}},
   {returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The quotation was already changed or answered.'});
  await audit({id:'verified_guest',role:'guest'},'academic_guest_quote_declined',q.id,
   {offerVersion:q.offerVersion});
  await notify(q.assignedTo||rootEmail,'Verified guest declined written quotation '+q.id,'intake');
  res.json({success:true,reference:q.id,decision:'declined',paymentCollected:false});
 }));
 app.post('/api/academic/guest-offer/resend',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-guest-offer-resend',7))
   return res.status(429).json({error:'Too many private link requests. Please try later.'});
  const ref=String(req.body?.reference||''),mail=email(req.body?.email);
  if(!/^IPS-Q-[A-F0-9]{18}$/.test(ref)||!validEmail(mail))
   return res.status(202).json({accepted:true});
  const at=now();
  const q=await db.quotes.findOneAndUpdate({id:ref,contactEmail:mail,
   studentId:'',contactVerified:true,contactChannel:'email',
   status:'offered',expires:{$gte:utcDate()},
   $or:[{guestOfferLinkResentAt:{$exists:false}},
    {guestOfferLinkResentAt:{$lt:new Date(at.getTime()-10*60000)}}]},
   {$set:{guestOfferUntil:new Date(0),guestOfferLinkResentAt:at}},
   {returnDocument:'after'});
  if(q)await notifyQuotation(q,'A new private written-offer link was requested','quotation');
  res.status(202).json({accepted:true,
   message:'If this verified quotation is still available, IPS has queued a new private email link.'});
 }));
 app.post('/api/academic/quotes',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  // All fictional CI identities share one loopback address. Keep a finite
  // evaluation-only budget for the expanded lifecycle; production remains 12.
  if(await throttle.limited(req,'student-academic-quotes',config.sandbox?120:12))return res.status(429).json({error:'Please wait before sending another quotation.'});
  const valid=validateBrief(req.body);if(valid.error)return res.status(400).json({error:valid.error});
  const input={...req.body,username:req.actor.username,email:req.actor.email};
  const channel=String(input.contactChannel||'workspace');
  if(!allowedChannels.includes(channel))return res.status(400).json({error:'Choose an available IPS written communication channel.'});
  if(channel==='telegram'&&!req.actor.telegramLinked)
   return res.status(409).json({error:'Your Telegram chat must be verified through the IPS bot before this private reply option can be used.'});
  const q=quoteBase({...input,contactChannel:channel},valid,req.actor);
  if(input.priorCommissionId!==undefined&&input.priorCommissionId!==''){
   if(!validAcademicReference('commission',input.priorCommissionId))return res.status(400).json({error:'Enter an exact academic job reference.'});
   const prior=await db.projects.findOne({id:input.priorCommissionId,studentId:req.actor.id});
   if(!prior)return denial(res);
   q.priorCommissionId=prior.id;
   q.engagementType=['completed','cancelled','closed'].includes(prior.status)?'returning_engagement':'additional_scope';
  }
  if(req.rootOperatorId){q.rootAssistedBy=req.rootOperatorId;q.synthetic=true}
  const retry=intakeRetry(input,q,['student',req.actor.id,req.rootOperatorId||'']);
  if(retry?.error)return res.status(400).json({error:retry.error});
  const result=await insertIntake(q,retry);
  if(!result.created){
   if(result.conflict)return res.status(409).json({error:'This enquiry request identity was used for different instructions.'});
   return res.status(201).json({success:true,quote:quoteView(result.quote)});
  }
  await audit(req.actor,'academic_quote_created',q.id,{serviceId:q.serviceId,...(q.serviceIds?{serviceIds:q.serviceIds}:{})});
  await notify(rootEmail,'New academic quotation '+q.id+' requires scope review','intake');
  await notify(req.actor.id,'IPS received your '+q.serviceName+' enquiry '+q.id,'intake');
  res.status(201).json({success:true,quote:quoteView(q)});
 }));
 app.post('/api/academic/quotes/claim',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  const ref=String(req.body?.reference||'');
  const q=await db.quotes.findOneAndUpdate({id:ref,contactEmail:req.actor.email,
   studentId:'',contactVerified:true,status:{$in:['received','scoped','offered']}},
   {$set:{studentId:req.actor.id,username:req.actor.username,updatedAt:now()},
    $unset:{guestReferenceHash:'',guestReferenceUntil:'',guestReferenceDelivery:'',guestReferenceResentAt:''}},{returnDocument:'after'});
  if(!q){
   const linked=await db.quotes.findOne({id:ref,studentId:req.actor.id,contactVerified:true});
   if(linked)return res.json({success:true,quote:quoteView(linked),alreadyLinked:true});
   return res.status(404).json({error:'There is no verified academic quotation under this email and reference.'});
  }
  await audit(req.actor,'academic_guest_quotation_claimed',q.id);
  res.json({success:true,quote:quoteView(q)});
 }));
 // Atomic employee claim and controlled Root/Client Relations handoff make every
 // academic enquiry accountable without exposing it to unrelated departments.
 app.post('/api/academic/quotes/:id/claim',wrap(async(req,res)=>{
  if(!department(req,res,['client_relations']))return;
  const owner=req.actor.id,at=now();
  const q=await db.quotes.findOneAndUpdate({
   id:req.params.id,status:{$in:['received','clarify','scoped']},
   $or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]
  },{$set:{assignedTo:owner,assignedBy:owner,ownerAssignedAt:at,updatedAt:at},
     $push:{ownershipHistory:{to:owner,by:owner,at,action:'claim'}}},
    {returnDocument:'after'});
  if(!q)return res.status(409).json({error:'This enquiry is not unassigned or is no longer open for intake.'});
  await audit(req.actor,'academic_enquiry_claimed',q.id,{owner});
  if(owner!==rootEmail)await notify(rootEmail,'Client Relations claimed enquiry '+q.id,'intake');
  res.json({quote:quoteView(q)});
 }));
 app.post('/api/academic/quotes/:id/assign',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='client_relations')
   return res.status(403).json({error:'Only Client Relations management can allocate enquiries.'});
  const assigneeId=String(req.body?.assigneeId||''),customReason=String(req.body?.reason||'').trim();
  // Day-to-day assignment is ONE choice. A standard reason is created
  // automatically so audits remain complete without repetitive paperwork.
  if(customReason&&(customReason.length<10||customReason.length>900))
   return res.status(400).json({error:'An optional handoff note must contain 10–900 characters.'});
  const target=await db.accounts.findOne({id:assigneeId,verified:true,status:'active',
   role:{$in:['manager','staff']},department:'client_relations'});
  if(!target)return res.status(400).json({error:'Choose an active, verified Client Relations employee.'});
  const before=await db.quotes.findOne({id:req.params.id,
   status:{$in:['received','clarify','scoped','offered','offer_delivery_failed']}});
  if(!before)return res.status(409).json({error:'Only open academic enquiries may be assigned.'});
  const at=now(),previous=before.assignedTo||'';
  if(previous===target.id)return res.json({quote:quoteView(before),alreadyAssigned:true});
  const reason=customReason||(previous?
   'Responsibility transferred to the selected Client Relations employee.':
   'Client Relations ownership assigned by authorized management.');
  const updated=await db.quotes.findOneAndUpdate({id:before.id,
   status:before.status,
   ...(before.assignedTo?{assignedTo:before.assignedTo}:
    {$or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]})
  },{$set:{assignedTo:target.id,assignedBy:req.actor.id,ownerAssignedAt:at,updatedAt:at},
    $push:{ownershipHistory:{from:previous,to:target.id,by:req.actor.id,reason,at,action:'assignment'}}},
    {returnDocument:'after'});
  if(!updated)return res.status(409).json({error:'The enquiry changed during handoff. Refresh and try again.'});
  await audit(req.actor,'academic_enquiry_reassigned',before.id,
   {from:previous,to:target.id,reason});
  await notify(target.id,'IPS assigned academic enquiry '+before.id+' to you','intake_assignment');
  if(previous&&previous!==target.id&&previous!==rootEmail)
   await notify(previous,'Academic enquiry '+before.id+' was reassigned','intake_assignment');
  res.json({quote:quoteView(updated)});
 }));
 app.get('/api/academic/quotes/:id/ownership',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='client_relations')
   return res.status(403).json({error:'Client Relations management is required.'});
  const q=await db.quotes.findOne({id:req.params.id,status:{$ne:'awaiting_contact_verification'}},{projection:{
   id:1,assignedTo:1,assignedBy:1,ownerAssignedAt:1,ownershipHistory:1}});
  if(!q)return res.status(404).json({error:'Academic enquiry not found.'});
  res.json({reference:q.id,assignedTo:q.assignedTo||'',assignedBy:q.assignedBy||'',
   assignedAt:q.ownerAssignedAt||null,history:q.ownershipHistory||[]});
 }));
 app.get('/api/academic/quotes',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const filter=intakeQuoteFilter(req.actor);
  if(!filter)return res.status(403).json({error:'Only the Student, Nyoro or accountable Client Relations personnel may inspect private enquiries.'});
  const rows=await db.quotes.find(filter).sort({createdAt:-1}).limit(100).toArray();
  res.json({quotes:rows.map(quoteView)});
 }));
 // A retained owned enquiry may be outside the bounded recent list. Exact
 // lookup uses the identical private visibility filter, not a second access path.
 app.get('/api/academic/quotes/:id',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','root','manager','staff']))return;
  const filter=intakeQuoteFilter(req.actor);
  if(!filter)return denial(res);
  if(!validAcademicReference('quote',req.params.id))return res.status(404).json({error:'No authorized academic enquiry matches this reference.'});
  const q=await db.quotes.findOne({$and:[filter,{id:req.params.id,status:{$ne:'awaiting_contact_verification'}}]});
  if(!q)return res.status(404).json({error:'No authorized academic enquiry matches this reference.'});
  res.json({quote:quoteView(q)});
 }));
 // Client Relations sees aggregate qualified capacity, not private Specialist
 // identities, academic cases or unrelated professional records.
 app.get('/api/academic/quotes/:id/feasibility',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role!=='root'&&req.actor.department!=='client_relations')return denial(res);
  const q=await db.quotes.findOne({id:req.params.id,status:{$in:['received','scoped','offered','expired']}});
  if(!q)return res.status(404).json({error:'An eligible verified academic enquiry is required.'});
  const feasibility=await scopeFeasibility(ctx,q,q.deliveryDeadline??q.deadline??'');
  if(!feasibility)return res.status(409).json({error:'The academic scope or date requires review.'});
  res.json({feasibility,scopeRevision:q.scopeRevision??0,offerVersion:q.offerVersion||0});
 }));
 app.post('/api/academic/quotes/:id/scope',wrap(async(req,res)=>{
  if(!department(req,res,['client_relations']))return;
  if(req.actor.role==='staff')return res.status(403).json({error:'A manager must approve academic scope.'});
  const decision=String(req.body?.decision||''),note=String(req.body?.note||'').trim();
  if(!['approved','clarify','declined'].includes(decision)||note.length<10||note.length>1700)
   return res.status(400).json({error:'Document an academic eligibility decision and meaningful explanation.'});
  const version=scopeVersion(req.body);
  if(version===null)return res.status(400).json({error:'Review the exact academic brief version.'});
  const current=await db.quotes.findOne({id:req.params.id,status:'received'});
  if(!sameScope(current,version))return res.status(409).json({error:'The academic brief changed or is no longer waiting for review. Reload before reviewing.'});
  const feasibility=await scopeFeasibility(ctx,current,current.deadline||'');
  if(!feasibility)return res.status(409).json({error:'The academic scope or date requires review.'});
  const scopeFence={scopeRevision:exactField(current,'scopeRevision')};
  // No human-reviewed scope or binding offer may remain an ownerless company task.
  const claimed=await db.quotes.findOneAndUpdate({id:req.params.id,status:'received',...scopeFence,
   $or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]},
   {$set:{assignedTo:req.actor.id,assignedBy:req.actor.id,ownerAssignedAt:now(),updatedAt:now()},
    $push:{ownershipHistory:{to:req.actor.id,by:req.actor.id,at:now(),
     action:'reviewer_assumes_responsibility'}}},{returnDocument:'after'});
  if(claimed)await audit(req.actor,'academic_enquiry_scope_owner_assigned',claimed.id);
  const q=await db.quotes.findOneAndUpdate({id:req.params.id,status:'received',
   ...scopeFence,assignedTo:{$nin:['',null]}},
   {$set:{status:decision==='approved'?'scoped':decision,scopeDecision:decision,
     scopeNote:note,scopeFeasibility:feasibility,reviewedBy:req.actor.id,scopeReviewedAt:now(),updatedAt:now()}},{returnDocument:'after'});
  if(!q)return res.status(409).json({error:'This academic enquiry is not waiting for initial review.'});
  await audit(req.actor,'academic_scope_'+decision,q.id);
  await notifyQuotation(q,'IPS reviewed the academic scope of '+q.id,'quotation_scope');
  res.json({quote:quoteView(q)});
 }));
 app.post('/api/academic/quotes/:id/offer',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='client_relations')
   return res.status(403).json({error:'Only Client Relations management may issue a binding written quotation.'});
  const version=scopeVersion(req.body);
  if(version===null)return res.status(400).json({error:'Review the exact approved academic brief.'});
  const current=await db.quotes.findOne({id:req.params.id,status:'scoped',scopeDecision:'approved'});
  if(!sameScope(current,version))return res.status(409).json({error:'Academic scope approval of the current brief is required before a final quotation.'});
  const offer=reviewedOffer(req.body,current);
  if(offer.error)return res.status(400).json({error:offer.error});
  const feasibility=await scopeFeasibility(ctx,current,offer.deliveryDeadline);
  if(!feasibility)return res.status(409).json({error:'The academic scope or proposed delivery date requires review.'});
  const scopeFence={scopeRevision:exactField(current,'scopeRevision')};
  const at=now();
  const adopted=await db.quotes.findOneAndUpdate({id:req.params.id,status:'scoped',
   ...scopeFence,scopeDecision:'approved',$or:[{assignedTo:''},{assignedTo:null},{assignedTo:{$exists:false}}]},
   {$set:{assignedTo:req.actor.id,assignedBy:req.actor.id,ownerAssignedAt:at},
    $push:{ownershipHistory:{to:req.actor.id,by:req.actor.id,at,
     action:'legacy_offer_owner_adopted'}}},{returnDocument:'after'});
  if(adopted)await audit(req.actor,'academic_enquiry_offer_owner_adopted',adopted.id);
  const q=await db.quotes.findOneAndUpdate({id:req.params.id,status:'scoped',scopeDecision:'approved',
   ...scopeFence,assignedTo:{$nin:['',null]}},{
   $set:{status:'offered',...offer,offerFeasibility:feasibility,offeredBy:req.actor.id,offeredAt:at,updatedAt:at},
   $inc:{offerVersion:1},
   $push:{offerHistory:{version:1,...offer,issuedAt:at,issuedBy:req.actor.id,
     note:'Initial reviewed academic quotation'}}
  },{returnDocument:'after'});
  if(!q)return res.status(409).json({error:'Academic scope approval is required before a final quotation.'});
  await audit(req.actor,'academic_written_offer_issued',q.id,{currency:'PLN'});
  await notifyQuotation(q,'Your reviewed academic quotation '+q.id+' is ready','quotation');
  res.json({quote:quoteView(q)});
 }));
 // When IPS requests clarification the Student has a direct, tracked route back
 // to human scope review; the quotation must not remain indefinitely stuck.
 app.post('/api/academic/quotes/:id/resubmit',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  const note=String(req.body?.clarification||'').trim();
  const requirements=String(req.body?.requirements||'').trim();
  if(note.length<20||note.length>3500||(requirements&&
   (requirements.length<25||requirements.length>6000)))
   return res.status(400).json({error:'Provide an academic clarification of 20–3,500 characters and a valid revised brief.'});
  const version=scopeVersion(req.body);
  if(version===null)return res.status(400).json({error:'Review the exact clarification version.'});
  const current=await db.quotes.findOne({id:req.params.id,studentId:req.actor.id,status:'clarify'});
  if(!sameScope(current,version))return res.status(409).json({error:'This academic clarification has changed. Reload before responding.'});
  const tools=normalizeTools(req.body?.requiredTools===undefined?current.requiredTools:req.body.requiredTools);
  if(!tools)return res.status(400).json({error:'Enter valid required software or tool names.'});
  const at=now();
  const q=await db.quotes.findOneAndUpdate({
   id:req.params.id,studentId:req.actor.id,status:'clarify',scopeRevision:exactField(current,'scopeRevision')},{
   $set:{status:'received',scopeDecision:'pending',scopeNote:'',
    reviewedBy:'',scopeReviewRequestedAt:at,updatedAt:at,scopeRevision:version+1,...(requirements?{requirements}:{}),requiredTools:tools},
   $push:{clarificationHistory:{message:note,at,by:req.actor.id,priorRequiredTools:current.requiredTools||[],requiredTools:tools}}
  },{returnDocument:'after'});
  if(!q)return res.status(409).json({error:'This academic enquiry is not awaiting your clarification.'});
  await db.quoteMessages.insertOne({id:uid('QM'),quoteId:q.id,actorId:req.actor.id,
   actorRole:'student',audience:'student',body:note,createdAt:at});
  await audit(req.actor,'academic_quotation_clarification_submitted',q.id);
  await notify(q.assignedTo||rootEmail,'Student supplied requested academic clarification for '+q.id,'intake');
  res.json({quote:quoteView(q)});
 }));
 // A revised offer retains every earlier written price, scope and set of terms.
 // Optimistic version checks ensure simultaneous managers cannot overwrite a quote.
 app.post('/api/academic/quotes/:id/revise-offer',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='client_relations')
   return res.status(403).json({error:'Only Client Relations management may revise a written quotation.'});
  const reason=String(req.body?.reason||'').trim(),version=req.body?.offerVersion;
  if(!Number.isSafeInteger(version)||version<1)
   return res.status(400).json({error:'Review the exact written quotation version before revising.'});
  if(reason.length<15||reason.length>1400)
   return res.status(400).json({error:'Document why the academic price, scope or terms must change.'});
  const current=await db.quotes.findOne({id:req.params.id,
   status:{$in:['offered','expired']},scopeDecision:'approved'});
  if(!current||reviewedVersion(current)!==version)
   return res.status(409).json({error:'The quotation changed or is no longer eligible for revision. Review the current written terms.'});
  const offer=reviewedOffer(req.body,current);
  if(offer.error)return res.status(400).json({error:offer.error});
  const feasibility=await scopeFeasibility(ctx,current,offer.deliveryDeadline);
  if(!feasibility)return res.status(409).json({error:'The academic scope or proposed delivery date requires review.'});
  const next=version+1,at=now();
  const initial=current.offerHistory?.length?[]:[{version,priceMinor:current.priceMinor,
   currency:current.currency||'PLN',terms:current.terms||'',deliverables:current.deliverables||'',
   expires:current.expires||'',deliveryDeadline:current.deliveryDeadline??current.deadline??'',
   revisionAllowance:current.revisionAllowance??1,issuedAt:current.offeredAt||current.updatedAt,
   issuedBy:current.offeredBy||'',note:'Previous preserved academic offer'}];
  const q=await db.quotes.findOneAndUpdate({id:current.id,status:current.status,
   scopeDecision:'approved',scopeRevision:exactField(current,'scopeRevision'),
   offerVersion:exactField(current,'offerVersion')
  },{
   $set:{status:'offered',...offer,offerFeasibility:feasibility,offerVersion:next,offeredBy:req.actor.id,
    offeredAt:at,updatedAt:at},
   $unset:{reminderSentAt:''},
   $push:{offerHistory:{$each:[...initial,{version:next,...offer,issuedAt:at,
    issuedBy:req.actor.id,note:reason}]}}
  },{returnDocument:'after'});
  if(!q)return res.status(409).json({error:'Another manager changed this quotation. Reload before revising.'});
  await audit(req.actor,'academic_written_offer_revised',q.id,{from:version,to:next,reason});
  await notifyQuotation(q,'A revised academic quotation '+q.id+' is ready for review','quotation');
  res.json({quote:quoteView(q)});
 }));
 app.post('/api/academic/quotes/:id/decision',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  const decision=String(req.body?.decision||''),version=req.body?.offerVersion;
  if(!['accept','decline'].includes(decision)||!Number.isSafeInteger(version)||version<1)
   return res.status(400).json({error:'Open the written quotation and decide on its displayed version.'});
  const current=await db.quotes.findOne({id:req.params.id,studentId:req.actor.id});
  const plan=quoteDecisionPlan(current,req.actor,decision,version,now(),req.rootOperatorId);
  let q=plan?await db.quotes.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'}):null;
  const won=!!q;
  if(!q){
   const latest=await db.quotes.findOne({id:req.params.id,studentId:req.actor.id});
   if(!sameQuoteDecision(latest,req.actor,decision,version))
    return res.status(409).json({error:'This quotation is expired, changed or no longer available. Review its current written terms before deciding.'});
   q=latest;
  }
  if(won)await audit(req.actor,'academic_quote_'+decision,q.id,{offerVersion:version});
  if(decision==='decline')return res.json({success:true,quote:quoteView(q),duplicate:!won});
  const project=await ensureAcceptedCommission(ctx,q);
  res.json({success:true,commission:commissionView(project,req.actor),duplicate:!won,paymentsEnabled:false});
 }));

 // Students may withdraw an uncommissioned, unpaid service rather than waiting
 // indefinitely for a payment provider that IPS has not activated.
 app.post('/api/academic/commissions/:id/withdraw',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  const reason=String(req.body?.reason||'').trim();
  if(reason.length<12||reason.length>1000)
   return res.status(400).json({error:'Explain briefly why you are withdrawing this unpaid academic commission.'});
  let p=await db.projects.findOneAndUpdate({id:req.params.id,
   studentId:req.actor.id,paymentStatus:'not_collected',$or:[{status:'awaiting_payment_integration'},
    {status:'on_hold','operationalHold.previousStatus':'awaiting_payment_integration'}]},
   {$set:{status:'cancelled',cancelledAt:now(),cancelledBy:req.actor.id,
    cancelReason:reason,withdrawalProjectionPending:true,updatedAt:now()},$unset:{operationalHold:''}},{returnDocument:'after'});
  const won=!!p;
  if(!p)p=await db.projects.findOne({id:req.params.id,studentId:req.actor.id,status:'cancelled',
   paymentStatus:'not_collected',cancelledBy:req.actor.id,cancelReason:reason});
  if(!p)return res.status(409).json({error:'Only your unpaid, not-yet-started commission can be withdrawn here.'});
  await reconcileUnpaidWithdrawal(ctx,p);
  if(won){
   await audit(req.actor,'academic_unpaid_commission_withdrawn',p.id);
   await notify(rootEmail,'Student withdrew unpaid academic commission '+p.id,'intake');
  }
  res.json({success:true,commission:commissionView(p,req.actor),duplicate:!won,refundRequired:false});
 }));
 const listAllowed=a=>a.role==='root'||a.role==='student'||a.role==='specialist'
  ||(['manager','staff'].includes(a.role)&&['client_relations','academic_delivery','quality_assurance'].includes(a.department));
 app.get('/api/academic/commissions',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const a=req.actor;
  if(!listAllowed(a))return res.status(403).json({error:'No authority to inspect academic commissions.'});
  const filter=a.role==='student'?{studentId:a.id}:
   a.role==='specialist'?{specialistId:a.id}:caseFilter(a);
  const items=await db.projects.find(filter).sort({createdAt:-1}).limit(120).toArray();
  res.json({commissions:items.map(p=>commissionView(p,a))});
 }));
 app.get('/api/academic/commissions/:id',wrap(async(req,res)=>{
  const p=await db.projects.findOne({id:req.params.id});
  if(!p)return res.status(404).json({error:'Academic commission not found.'});
  if(!canSee(req.actor,p))return denial(res);
  res.json({commission:commissionView(p,req.actor)});
 }));
 if(config.sandbox&&env.IPS_ACADEMIC_TEST_SETTLEMENT==='true'){
  app.post('/api/evaluation/confirm-synthetic-payment/:id',wrap(async(req,res)=>{
   if(!authorize(req,res,['root']))return;
   const p=await db.projects.findOneAndUpdate({id:req.params.id,
    status:'awaiting_payment_integration',paymentStatus:'not_collected'},
    {$set:{status:'ready_for_assignment',paymentStatus:'synthetic_test_only',
      evaluationPayment:true,updatedAt:now()}},{returnDocument:'after'});
   if(!p)return res.status(409).json({error:'No eligible isolated test academic commission.'});
   await db.projects.updateOne({id:p.id,'milestones.name':'Commission/payment verification'},
    {$set:{'milestones.$.status':'synthetic_test_only','milestones.$.at':now()}});
   await audit(req.actor,'evaluation_synthetic_payment_witness',p.id);
   res.json({commission:commissionView(await db.projects.findOne({id:p.id})),synthetic:true});
  }));
 }
 app.post('/api/academic/commissions/:id/assign',wrap(async(req,res)=>{
  // Legacy one-step assignment exists ONLY for isolated synthetic qualification.
  // Genuine commissioning always requires the Specialist's own scoped fee consent.
  if(!config.sandbox)return res.status(409).json({error:'Offer the documented fee and assignment terms to the Specialist first.'});
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='academic_delivery')
   return res.status(403).json({error:'Only IPS Academic Delivery management assigns specialists.'});
  const specialist=await db.accounts.findOne({id:String(req.body?.specialistId||''),
   role:'specialist',verified:true,approved:true,status:'active'});
  if(!specialist)return res.status(400).json({error:'Select a verified and approved IPS academic Specialist.'});
  const p=await db.projects.findOne({id:req.params.id,status:'ready_for_assignment'});
  if(!p)return res.status(409).json({error:'The commission cannot be assigned until verified payment readiness.'});
  if(req.actor.role==='manager'&&!caseStaffScope(req.actor,p))return denial(res);
  if(p.assignmentReplacementHistory?.length)return res.status(409).json({error:'Replacement requires a new voluntary scoped Specialist offer.'});
  if(specialist.specialistAgreementVersion!==SPECIALIST_AGREEMENT_VERSION)
   return res.status(409).json({error:'This Specialist must accept the current confidentiality agreement before being assigned private academic work.'});
  if(!hasRequiredExpertise(specialist,p))
   return res.status(409).json({error:'The Specialist must be approved for every service in this academic scope.'});
  if(!['available','limited'].includes(specialist.availabilityStatus)||!specialist.maxConcurrentCases)
   return res.status(409).json({error:'This Specialist has not declared available capacity.'});
  const reservation=await reserveSpecialistCapacity(ctx,p,specialist.id,'legacy_sandbox');
  if(!reservation)return res.status(409).json({error:'Specialist capacity is full. Choose another available academic professional.'});
  const at=now();
  const updated=await db.projects.findOneAndUpdate({...reservationFilter(p,reservation),
    paymentStatus:{$ne:'not_collected'},...(req.actor.role==='manager'?caseFilter(req.actor):{})},
    {$set:{specialistId:specialist.id,status:'specialist_assigned',assignedBy:req.actor.id,
     allocationReservationId:reservation.id,updatedAt:at,
     milestones:updatedMilestones(p,{'Specialist assignment':'complete'},at)}},
    {returnDocument:'after'});
  await releaseReservation(ctx,reservation);
  if(!updated)return res.status(409).json({error:'Another manager changed this academic assignment.'});
  await notify(specialist.id,'IPS assigned an academic '+p.serviceName+' commission '+p.id,'assignment');
  await notify(p.studentId,'Your academic commission '+p.id+' was assigned to an IPS Specialist','assignment');
  await audit(req.actor,'academic_specialist_assigned',p.id,{serviceId:p.serviceId});
  res.json({commission:commissionView(updated)});
 }));
 app.post('/api/academic/commissions/:id/submission',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const p=await db.projects.findOne({id:req.params.id,specialistId:req.actor.id,
   status:{$in:['specialist_assigned','correction_requested','student_revision_requested']}});
  if(!p||!p.paymentStatus||p.paymentStatus==='not_collected')return res.status(409).json({error:'No commissioned academic work is ready for submission.'});
  const filename=normalizeFilename(req.body?.filename),mime=String(req.body?.mime||''),
   data=String(req.body?.data||'');
  const mimes=['text/plain','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  if(!/^[\w.-]{1,100}$/.test(filename)||!mimes.includes(mime)||data.length>1500000||
   !/^[A-Za-z0-9+/]+={0,2}$/.test(data))return res.status(400).json({error:'Upload a permitted academic TXT, PDF or DOCX under 1 MB.'});
  const buffer=Buffer.from(data,'base64');
  if(buffer.length<12||buffer.length>1048576)return res.status(400).json({error:'Academic file size invalid.'});
  if(mime==='application/pdf'&&buffer.subarray(0,5).toString()!=='%PDF-')
   return res.status(400).json({error:'File contents do not match PDF format.'});
  if(mime.includes('wordprocessingml')&&buffer.subarray(0,2).toString()!=='PK')
   return res.status(400).json({error:'File contents do not match DOCX format.'});
  const scan=await inspectAcademicUpload(buffer);
  if(!scan.allowed)return res.status(scan.http).json({error:scan.error});
  const file={id:uid('AF'),commissionId:p.id,studentId:p.studentId,specialistId:p.specialistId,
   filename,mime,sha256:crypto.createHash('sha256').update(buffer).digest('hex'),
   fileData:buffer,scanStatus:scan.status,createdAt:now(),kind:'specialist_submission',revision:p.revisionCount,
   ...documentAssignment(p),
   uploadedBy:req.rootOperatorId||req.actor.id,
   ...(req.rootOperatorId?{rootAssisted:true}:{} )};
  await db.files.insertOne(file);
  const changed=await db.projects.findOneAndUpdate({id:p.id,status:p.status,...assignmentWorkFence(p)},
   {$set:{status:'qa_pending',pendingFileId:file.id,qaSubmittedAt:file.createdAt,updatedAt:now()}},{returnDocument:'after'});
  if(!changed){await db.files.deleteOne({id:file.id});return res.status(409).json({error:'Commission changed during upload.'})}
  await audit(req.actor,'academic_deliverable_submitted',p.id,{fileId:file.id});
  await notify(rootEmail,'Academic QA review needed for '+p.id,'quality');
  res.status(201).json({success:true,submissionId:file.id,checksum:file.sha256});
 }));
 // New binary transport for real academic documents; legacy <=1 MB JSON
 // submissions remain readable for existing cases. File bytes are in GridFS,
 // not BSON documents, and never exposed before authorized QA release.
 app.post('/api/academic/commissions/:id/submission-binary',
  express.raw({type:'application/octet-stream',limit:'21mb'}),wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  if(await throttle.limited(req,'academic-binary-upload',20))
   return res.status(429).json({error:'Too many academic document uploads. Retry later.'});
  const p=await db.projects.findOne({id:req.params.id,specialistId:req.actor.id,
   status:{$in:['specialist_assigned','correction_requested','student_revision_requested']}});
  if(!p||!p.paymentStatus||p.paymentStatus==='not_collected')return res.status(409).json({error:'No commissioned academic work is ready for a document submission.'});
  let inputName='';
  try{inputName=decodeURIComponent(String(req.get('X-IPS-File-Name')||''))}
  catch{return res.status(400).json({error:'Academic filename encoding is invalid.'})}
  const filename=normalizeFilename(inputName),mime=String(req.get('X-IPS-File-Type')||'');
  const ext=filename.toLowerCase().match(/\.(pdf|docx|txt)$/)?.[1]||'';
  const formats={pdf:'application/pdf',
   docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   txt:'text/plain'};
  const buffer=req.body;
  if(formats[ext]!==mime||!/^[A-Za-z0-9_.-]{1,100}$/.test(filename)||
   !Buffer.isBuffer(buffer)||buffer.length<12||buffer.length>20*1024*1024)
   return res.status(400).json({error:'Select a genuine PDF, DOCX or TXT academic document, maximum 20 MB.'});
  if(mime==='application/pdf'&&buffer.subarray(0,5).toString()!=='%PDF-'||
   mime.includes('wordprocessingml')&&buffer.subarray(0,2).toString()!=='PK')
   return res.status(400).json({error:'Academic document type does not match its contents.'});
  const scan=await inspectAcademicUpload(buffer);
  if(!scan.allowed)return res.status(scan.http).json({error:scan.error});
  const sha256=crypto.createHash('sha256').update(buffer).digest('hex'),
   id=uid('AF'),date=now();
  const blobId=await new Promise((resolve,reject)=>{
   const upload=documentBucket.openUploadStream(filename,{metadata:{
    academicFileId:id,commissionId:p.id,sha256,mime,uploadedAt:date}});
   upload.once('error',reject);
   upload.once('finish',()=>resolve(upload.id));
   upload.end(buffer);
  });
  const file={id,commissionId:p.id,studentId:p.studentId,specialistId:p.specialistId,
   filename,mime,sha256,blobId,byteLength:buffer.length,scanStatus:scan.status,createdAt:date,
   kind:'specialist_submission',revision:p.revisionCount,...documentAssignment(p),uploadedBy:req.rootOperatorId||req.actor.id,
   ...(req.rootOperatorId?{rootAssisted:true}:{})};
  const stored=await persistNewDocument({collection:db.files,bucket:documentBucket,file,
   incident:uncertainDocumentIncident(ctx,p.id),commit:()=>db.projects.findOneAndUpdate({id:p.id,status:p.status,...assignmentWorkFence(p)},
    {$set:{status:'qa_pending',pendingFileId:id,qaSubmittedAt:date,updatedAt:now()}},{returnDocument:'after'})});
  if(!stored.accepted)return res.status(409).json({error:'The commission changed while the academic document was uploading.'});
  await audit(req.actor,'academic_gridfs_deliverable_submitted',p.id,
   {fileId:id,sha256,byteLength:buffer.length});
  await notify(rootEmail,'Academic QA review needed for '+p.id,'quality');
  res.status(201).json({success:true,submissionId:id,checksum:sha256,
   byteLength:buffer.length,storage:'private_gridfs'});
 }));
 app.post('/api/academic/commissions/:id/withdraw-draft',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist','root']))return;
  if(req.rootOperatorId)return denial(res);
  const note=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  if(note.length<15||note.length>1700||req.body?.confirmed!==true)
   return res.status(400).json({error:'Confirm withdrawal of this exact draft and provide a reason.'});
  const current=await db.projects.findOne({id:req.params.id});
  if(!current||!(specialistOwner(req.actor,current)||req.actor.role==='root'&&current.fulfilmentMode==='root'))return denial(res);
  if(current.status!=='qa_pending'||!reviewedArtifactMatches(req.body?.fileId,current.pendingFileId))
   return res.status(409).json({error:'This draft is no longer pending review. Reload the case before acting.'});
  const file=await db.files.findOne({id:current.pendingFileId,commissionId:current.id},{projection:{fileData:0}});
  const plan=withdrawDraftTransition(current,file,req.actor,note,now());
  if(!plan)return res.status(409).json({error:'Only the original submitter can withdraw this pending draft.'});
  const changed=await db.projects.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Review, responsibility or assignment changed. Reload the case before acting.'});
  await audit(req.actor,'academic_deliverable_draft_withdrawn',changed.id,{fileId:file.id,sha256:file.sha256||''});
  res.json({commission:commissionView(changed,req.actor)});
 }));
 app.post('/api/academic/commissions/:id/quality',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role==='manager'&&req.actor.department!=='quality_assurance')
   return res.status(403).json({error:'Only IPS Quality Assurance management can authorize release.'});
  const decision=String(req.body?.decision||''),note=String(req.body?.note||'').trim();
  if(!['approve','return_for_correction'].includes(decision)||note.length<15||note.length>2500)
   return res.status(400).json({error:'A documented academic quality decision and specific feedback are required.'});
  const current=await db.projects.findOne({id:req.params.id,status:'qa_pending'});
  if(!current)return res.status(409).json({error:'No submitted academic work awaits QA.'});
  if(req.actor.role==='manager'&&!caseStaffScope(req.actor,current))
   return res.status(403).json({error:'Claim or be assigned this Quality Assurance review before authorizing a client release.'});
  if(!reviewedArtifactMatches(req.body?.fileId,current.pendingFileId))
   return res.status(409).json({error:'The submitted document changed or was not selected. Review the current document before authorizing release.'});
  const file=typeof current.pendingFileId==='string'&&current.pendingFileId?
   await db.files.findOne({id:current.pendingFileId,commissionId:current.id}):null;
  const input={findings:req.body?.findings,findingsResolved:req.body?.findingsResolved,priorReviewFileId:req.body?.priorReviewFileId};
  if(!qaFindingPlan(current,decision,input))return res.status(409).json({error:'Document valid QA findings and return the artifact for correction. Before approving a replacement, explicitly resolve every outstanding finding against the exact earlier reviewed artifact.'});
  const planned=qualityTransition(current,file,req.actor,decision,note,now(),config.sandbox,input);
  if(!planned)return res.status(409).json({error:'QA requires the exact submitted academic deliverable, verified screening and valid commissioning.'});
  const p=await db.projects.findOneAndUpdate(planned.filter,planned.update,{returnDocument:'after'});
  if(!p)return res.status(409).json({error:'The submitted document, case responsibility or review state changed. Reload before reviewing.'});
  await audit(req.actor,'academic_qa_'+decision,p.id,{note,qaMode:planned.qaMode,reviewedFileId:file.id,sha256:file.sha256,findings:planned.reviewed.findings,resolvedFindings:planned.reviewed.resolvedFindings||[],priorReviewFileId:planned.reviewed.priorReviewFileId||''});
  await notify(decision==='approve'?p.studentId:p.specialistId||rootEmail,
   'IPS academic quality review '+(decision==='approve'?'approved delivery':'requested corrections')+' on '+p.id,'quality');
  res.json({commission:commissionView(p,req.actor)});
 }));
 app.post('/api/academic/commissions/:id/recall-delivery',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  if(req.rootOperatorId)return denial(res);
  const note=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  if(note.length<15||note.length>1700||req.body?.confirmed!==true)
   return res.status(400).json({error:'Confirm withdrawal of this exact delivery and give a documented reason.'});
  const current=await db.projects.findOne({id:req.params.id,status:'client_delivery'});
  if(!current||!reviewedArtifactMatches(req.body?.fileId,current.releasedFileId))
   return res.status(409).json({error:'The current delivery changed or was already accepted. Reload before withdrawing it.'});
  const file=await db.files.findOne({id:current.releasedFileId,commissionId:current.id},
   {projection:{id:1,commissionId:1,sha256:1}});
  const plan=recallDeliveryTransition(current,file,req.actor,note,now());
  if(!plan)return res.status(409).json({error:'Only the exact approved delivery awaiting a Student decision can be withdrawn.'});
  const changed=await db.projects.findOneAndUpdate(plan.filter,plan.update,{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'The delivery or case responsibility changed. Reload before acting.'});
  await audit(req.actor,'academic_deliverable_recalled',changed.id,{fileId:file.id,sha256:file.sha256||''});
  await notify(changed.studentId,'An academic delivery was withdrawn for correction. Open your IPS workspace for next steps.','quality');
  if(changed.specialistId)await notify(changed.specialistId,'An academic delivery needs replacement. Open your IPS workspace for next steps.','quality');
  res.json({commission:commissionView(changed,req.actor)});
 }));
 app.post('/api/academic/commissions/:id/student-decision',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  const decision=String(req.body?.decision||'');
  if(!['accept','request_revision'].includes(decision))return res.status(400).json({error:'Choose acceptance or request a revision.'});
  const note=String(req.body?.note||'').trim();
  if(decision==='request_revision'&&(note.length<15||note.length>1700))
   return res.status(400).json({error:'Describe the academic revision needed.'});
  const current=await db.projects.findOne({id:req.params.id,studentId:req.actor.id,status:'client_delivery'});
  if(!current)return res.status(409).json({error:'No academic delivery is awaiting your decision.'});
  if(decision==='request_revision'&&(current.revisionCount||0)>=(current.revisionAllowance??1))
   return res.status(409).json({error:'The agreed revision allowance is exhausted. Contact IPS for an updated written scope.'});
  if(!reviewedArtifactMatches(req.body?.fileId,current.releasedFileId))
   return res.status(409).json({error:'The approved delivery changed or was not selected. Review the current delivered document before deciding.'});
  const file=typeof current.releasedFileId==='string'&&current.releasedFileId?
   await db.files.findOne({id:current.releasedFileId,commissionId:current.id}):null;
  const planned=clientDecisionTransition(current,file,req.actor,decision,note,now(),req.rootOperatorId);
  if(!planned)return res.status(409).json({error:'A complete approved delivery is required before recording your decision.'});
  const p=await db.projects.findOneAndUpdate(planned.filter,planned.update,{returnDocument:'after'});
  if(!p)return res.status(409).json({error:'The delivery or revision state changed. Refresh before deciding.'});
  if(decision==='accept'&&p.specialistId)await syncSpecialistCapacity(ctx,p.specialistId);
  await audit(req.actor,'academic_client_'+decision,p.id,{releasedFileId:file.id});
  await notify(p.specialistId||rootEmail,'Student '+decision+' on academic commission '+p.id,'client_decision');
  res.json({commission:commissionView(p,req.actor)});
 }));
 app.get('/api/academic/commissions/:id/files',wrap(async(req,res)=>{
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!canSee(req.actor,p))return denial(res);
  const rows=await db.files.find({commissionId:p.id}).sort({createdAt:-1}).toArray();
  // Failed QA submissions and Specialist working drafts are never released to Students.
  const accessible=studentOwner(req.actor,p)?rows.filter(x=>studentDocumentVisible(p,x)):
   specialistOwner(req.actor,p)?rows.filter(x=>specialistDocumentVisible(p,x,req.actor.id)):rows;
  res.json({files:accessible.map(x=>({id:x.id,filename:x.filename,mime:x.mime,sha256:x.sha256,createdAt:x.createdAt,revision:x.revision,purpose:x.purpose||x.kind,byteLength:x.byteLength,scanStatus:x.scanStatus}))});
 }));
 app.get('/api/academic/files/:id',wrap(async(req,res)=>{
  const file=await db.files.findOne({id:req.params.id});
  if(!file)return res.status(404).json({error:'No such academic document.'});
  const p=await db.projects.findOne({id:file.commissionId});
  if(!p||!canSee(req.actor,p))return denial(res);
  if(studentOwner(req.actor,p)&&!studentDocumentVisible(p,file))return denial(res);
  if(specialistOwner(req.actor,p)&&!specialistDocumentVisible(p,file,req.actor.id))return denial(res);
  await audit(req.actor,'academic_private_document_download_authorized',p.id,{fileId:file.id,sha256:file.sha256});
  res.setHeader('Cache-Control','private,no-store');
  res.setHeader('Content-Type',file.mime);
  res.setHeader('Content-Disposition','attachment; filename="'+file.filename+'"');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Content-SHA256',file.sha256);
  if(file.blobId){
   if(Number.isSafeInteger(file.byteLength))res.setHeader('Content-Length',file.byteLength);
   const stream=documentBucket.openDownloadStream(file.blobId);
   stream.on('error',()=>{
    if(!res.headersSent)res.status(503).json({error:'Private academic document storage is unavailable.'});
    else res.destroy();
   });
   stream.pipe(res);
   return;
  }
  res.send(Buffer.from(file.fileData?.buffer||file.fileData));
 }));
 // Written central relay: clients and specialists send to IPS; the company forwards deliberately.
 const messageFilter=(a,p)=>a.role==='root'||adminOf(a,p)?{}:
   a.role==='student'?{audience:{$in:['student','shared']}}:
   a.role==='specialist'?(p.assignmentReplacementHistory?.length?
    {$or:[{audience:'shared'},{audience:'specialist',specialistRecipientId:a.id}]}:
    {audience:{$in:['specialist','shared']}}):{id:'none'};
 app.get('/api/academic/commissions/:id/messages',wrap(async(req,res)=>{
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!canSee(req.actor,p))return denial(res);
  const rows=await db.messages.find({commissionId:p.id,...messageFilter(req.actor,p)})
   .sort({createdAt:1}).limit(200).toArray();
  res.json({messages:rows.map(publicDocument),centralRelay:true});
 }));
 app.post('/api/academic/commissions/:id/messages',wrap(async(req,res)=>{
  const p=await db.projects.findOne({id:req.params.id});
  if(!p||!canSee(req.actor,p))return denial(res);
  const body=String(req.body?.body||'').trim(),a=req.actor;
  if(body.length<2||body.length>3500)return res.status(400).json({error:'Write a clear confidential message, no more than 3,500 characters.'});
  let audience;
  if(req.rootOperatorId){
   audience=String(req.body?.audience||'');
   if(!['student','specialist','shared'].includes(audience))
    return res.status(400).json({error:'Nyoro must choose an explicit recipient when assisting another workspace.'});
  }else if(a.role==='student')audience='student';
  else if(a.role==='specialist')audience='specialist';
  else{
   audience=String(req.body?.audience||'');
   if(!['student','specialist','shared'].includes(audience))return res.status(400).json({error:'IPS staff must select the intended private recipient.'});
   if(a.role==='staff'&&a.department==='quality_assurance'&&audience==='student')
    return res.status(403).json({error:'Quality staff may not bypass approved client delivery.'});
  }
  const item={id:uid('AM'),commissionId:p.id,
   actorId:req.rootOperatorId||a.id,actorRole:req.rootOperatorId?'root':a.role,
   ...(req.rootOperatorId?{assistedAccountId:a.id,rootAssisted:true}:{}),
   audience,body,createdAt:now(),channel:'ips_workspace',
   ...(audience==='specialist'&&p.specialistId?{specialistRecipientId:p.specialistId}:{})};
  await db.messages.insertOne(item);
  if(['student','specialist'].includes(a.role)&&!req.rootOperatorId)await notify(rootEmail,'Written academic coordination message for '+p.id,'communications');
  else if(audience==='student')await notify(p.studentId,'IPS replied to your academic commission '+p.id,'communications');
  else if(audience==='specialist')await notify(p.specialistId,'IPS replied about your assignment '+p.id,'communications');
  else{await notify(p.studentId,'IPS updated your academic case '+p.id,'communications');
       await notify(p.specialistId,'IPS updated assigned work '+p.id,'communications')}
  await audit(a,'academic_central_message_recorded',p.id,{audience});
  res.status(201).json({message:publicDocument(item)});
 }));
 app.get('/api/academic/dashboard',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist','root','manager','staff']))return;
  const a=req.actor,root=a.role==='root',dept=a.department||'';
  const quoteFilter=intakeQuoteFilter(a)||{id:'unavailable'};
  const projectFilter=root?{}:
   a.role==='student'?{studentId:a.id}:a.role==='specialist'?{specialistId:a.id}:
   ['manager','staff'].includes(a.role)?caseFilter(a):{id:'unavailable'};
  const ticketFilter=root||(['manager','staff'].includes(a.role)&&dept==='client_relations')?{}:
   ['student','specialist'].includes(a.role)?{ownerId:a.id}:{id:'unavailable'};
  const [q,p,t,alerts,pendingQA]=await Promise.all([
   db.quotes.countDocuments(quoteFilter),db.projects.countDocuments(projectFilter),
   db.support.countDocuments(ticketFilter),db.notifications.countDocuments({accountId:a.id,read:false}),
   (root||dept==='quality_assurance')?db.projects.countDocuments({status:'qa_pending'}):Promise.resolve(0)]);
  res.json({account:a,metrics:{enquiries:q,academicCommissions:p,support:t,alerts,pendingQA},
    academicServices:SERVICES.length,paymentsEnabled:false,
    company:'IPS Academic Services'});
 }));
}
