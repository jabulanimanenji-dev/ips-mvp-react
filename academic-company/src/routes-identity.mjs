import {supportFilter} from './support-review.mjs';
// Student, Specialist and IPS staff identity: new academic-services implementation.
import {PRIVACY_NOTICE_VERSION,email,username,validEmail,validUsername,validPassword,hashPassword,checkPassword,publicAccount,publicDocument,strongToken,validToken} from './security.mjs';
import {SERVICE_MAP,DEPARTMENTS,normalizeTools} from './catalogue.mjs';
import {SPECIALIST_AGREEMENT} from './specialist-agreement.mjs';
import {withdrawSpecialistOffers} from './specialist-continuity.mjs';
import {prepareChallenge,dispatchChallenge,issueChallenge} from './challenge-delivery.mjs';
import {applicationVersion} from './routes-specialist-application.mjs';
import {exactField} from './case-lifecycle.mjs';

export function registerIdentityRoutes(ctx){
 const {app,db,env,config,security,throttle,sendEmail,rootEmail,notify,audit,authorize,department,wrap,now,uid}=ctx;
 const requestedAt=()=>new Date(Date.now()+20*60000);
 const rootMatch=async p=>{
  const root=await db.rootCredentials.findOne({id:rootEmail},
   {projection:{passwordHash:1,sessionVersion:1}});
  return root&&checkPassword(String(p||''),root.passwordHash)?root:null;
 };
 const readonlyUser=a=>publicDocument(publicAccount(a));
 const normalizeName=x=>String(x||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en');
 const signedAgreement=(name,body)=>body?.specialistAgreementAccepted===true&&
  body?.specialistAgreementVersion===SPECIALIST_AGREEMENT.version&&
  normalizeName(body?.specialistSignature)===normalizeName(name);

 async function mailChallenge(a,reason='verify'){
  return issueChallenge(ctx,reason,a);
 }
 app.get('/api/specialist/agreement',(_req,res)=>res.json(SPECIALIST_AGREEMENT));
 app.post('/api/specialist/agreement/accept',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const a=await db.accounts.findOne({id:req.actor.id,role:'specialist',verified:true,status:'active'});
  if(!a)return res.status(403).json({error:'Active Specialist access is required.'});
  if(!signedAgreement(a.name,req.body))
   return res.status(400).json({error:'Read the current confidentiality agreement and type your verified professional name to accept it.'});
  await db.accounts.updateOne({id:a.id,role:'specialist'},{$set:{
   specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
   specialistAgreementSha256:SPECIALIST_AGREEMENT.sha256,
   specialistAgreementSignature:a.name,
   specialistAgreementAcceptedAt:now(),updatedAt:now()}});
  await audit(req.actor,'academic_specialist_agreement_accepted',a.id,
   {version:SPECIALIST_AGREEMENT.version,sha256:SPECIALIST_AGREEMENT.sha256});
  res.json({success:true,agreementVersion:SPECIALIST_AGREEMENT.version});
 }));
 app.post('/api/auth/register',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-register',7))return res.status(429).json({error:'Too many requests. Please retry later.'});
  const role=String(req.body?.role||''),mail=email(req.body?.email),password=String(req.body?.password||'');
  const uname=username(req.body?.username),fullName=String(req.body?.fullName||'').trim();
  if(config.staging&&!config.allowedStagingEmails.includes(mail))
   return res.status(403).json({error:'This isolated IPS provider-testing environment admits only approved testing identities.'});
  if(!['student','specialist'].includes(role)||!validEmail(mail)||!validPassword(password)||req.body?.confirmPassword!==password||req.body?.privacyConsent!==true)
   return res.status(400).json({error:'Choose a valid academic account, real email, strong password and privacy consent.'});
  if(role==='student'&&!validUsername(uname))return res.status(400).json({error:'Choose a private username with 3–32 permitted characters.'});
  if(role==='specialist'&&(fullName.length<3||fullName.length>120))return res.status(400).json({error:'A Specialist must supply their real professional full name.'});
  const expertise=role==='specialist'?Array.isArray(req.body.expertise)?
   [...new Set(req.body.expertise.filter(id=>SERVICE_MAP.has(id)))].slice(0,12):[]:[];
  const declaredTools=role==='specialist'?normalizeTools(req.body?.declaredTools):[];
  if(!declaredTools)return res.status(400).json({error:'Enter up to 16 named professional tools, separated by commas.'});
  if(role==='specialist'&&!expertise.length)return res.status(400).json({error:'Choose the actual academic services you can professionally support.'});
  if(role==='specialist'&&(String(req.body?.qualification||'').trim().length<3||
   !signedAgreement(fullName,req.body)))
   return res.status(400).json({error:'Provide a professional qualification and explicitly sign the current IPS Specialist confidentiality agreement with your full name.'});
  if(mail===rootEmail||await db.accounts.findOne({$or:[{email:mail},...(role==='student'?[{usernameKey:uname.toLowerCase()}]:[])]}))
   return res.status(409).json({error:'The email or username is already registered.'});
  const item={id:uid(role==='student'?'STU':'SPC'),role,email:mail,username:role==='student'?uname:'',
   ...(role==='student'?{usernameKey:uname.toLowerCase()}:{}),name:role==='specialist'?fullName:'',
   expertise,passwordHash:hashPassword(password),verified:false,approved:false,status:'pending_verification',
   sessionVersion:1,department:'',managerId:'',contactPreference:'workspace',
   ...(role==='specialist'?{specialistAgreementVersion:SPECIALIST_AGREEMENT.version,
     specialistAgreementSha256:SPECIALIST_AGREEMENT.sha256,
     specialistAgreementSignature:fullName,specialistAgreementAcceptedAt:now()}:{}),
   ...(role==='specialist'?{availabilityStatus:'unavailable',maxConcurrentCases:0,
     activeAssignments:0,turnaroundDays:0}:{}),
   privacyConsentAt:now(),privacyNoticeVersion:PRIVACY_NOTICE_VERSION,
   createdAt:now(),lastLoginAt:null,
   ...(role==='specialist'?{declaredTools,qualification:String(req.body.qualification||'').slice(0,300),
     experience:String(req.body.experience||'').slice(0,1200),disciplines:String(req.body.disciplines||'').slice(0,300),
     languages:String(req.body.languages||'').slice(0,200),applicationVersion:1}:{institution:String(req.body.institution||'').trim().slice(0,200)})};
  const prepared=prepareChallenge(ctx,'verify',item.id,item.email);
  Object.assign(item,prepared.fields);
  try{await db.accounts.insertOne(item)}catch(e){if(e.code===11000)return res.status(409).json({error:'Email or username already registered.'});throw e}
  const delivery=await dispatchChallenge(ctx,'verify',item.id,prepared.id);
  await audit(item,'academic_registration_requested',item.id,{role});
  res.status(202).json({success:true,verificationRequired:true,verificationDispatched:delivery.accepted,
   message:delivery.accepted?'IPS issued your private verification link. No account can sign in before verification.':
   'Registration recorded. IPS is processing the verification email. Use Resend verification email if needed.'});
 }));
 app.post('/api/auth/verify',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-verify',15))return res.status(429).json({error:'Please wait before trying again.'});
  const mail=email(req.body?.email),token=String(req.body?.token||'');
  if(!validEmail(mail)||!validToken(token))return res.status(400).json({error:'Verification link invalid or expired.'});
  const found=await db.accounts.findOneAndUpdate({email:mail,verified:false,status:'pending_verification',
    challengeHash:security.digest('verify:'+token),challengeUntil:{$gt:now()}},
   [{$set:{verified:true,status:{$cond:[{$eq:['$role','specialist']},'pending_review','active']}}},{$unset:['challengeHash','challengeUntil','verificationDelivery']}],
   {returnDocument:'after'});
  if(!found)return res.status(400).json({error:'Verification link expired, used or invalid.'});
  if(found.role==='specialist'){
   await notify(rootEmail,'New verified academic specialist application '+found.id,'recruitment');
   await audit(found,'specialist_email_verified',found.id);
   return res.json({success:true,reviewRequired:true,message:'Email verified. IPS will review your qualifications before specialist access.'});
  }
  // Verified email proves ownership of earlier confirmed guest enquiries.
  // Attach them once, with no extra manual claim or legal-name requirement.
  await db.quotes.updateMany({contactEmail:found.email,studentId:'',contactVerified:true},
   {$set:{studentId:found.id,username:found.username,updatedAt:now()},$unset:{guestReferenceHash:'',guestReferenceUntil:'',guestReferenceDelivery:'',guestReferenceResentAt:''}});
  security.set(res,{role:found.role,id:found.id,version:found.sessionVersion});
  await audit(found,'student_email_verified',found.id);
  res.json({success:true,account:readonlyUser(found)});
 }));
 app.post('/api/auth/resend-verification',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-resend',4))return res.status(429).json({error:'Please wait before requesting another link.'});
  const mail=email(req.body?.email);
  if(!validEmail(mail))return res.status(400).json({error:'Enter a valid email address.'});
  const a=await db.accounts.findOne({email:mail,verified:false,status:'pending_verification'});
  if(a){try{await mailChallenge(a,'verify')}catch{return res.status(503).json({error:'Verification delivery temporarily unavailable.'})}}
  res.status(202).json({accepted:true,message:'If verification is pending, IPS is processing a new one-use link. Check your email.'});
 }));
 app.post('/api/auth/login',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-login',13))return res.status(429).json({error:'Too many login attempts.'});
  const loginKey=email(req.body?.email),password=String(req.body?.password||'');
  if(loginKey===rootEmail){
   const root=await rootMatch(password);
   if(!root)return res.status(401).json({error:'Invalid credentials.'});
   security.set(res,{id:rootEmail,role:'root',version:root.sessionVersion});
   await audit({id:rootEmail,role:'root'},'nyoro_root_signin');
   return res.json({account:{id:rootEmail,email:rootEmail,name:'Nyoro',
    role:'root',status:'active',verified:true,approved:true}});
  }
  const a=await db.accounts.findOne({$or:[{email:loginKey},{usernameKey:loginKey}]});
  if(!a||!checkPassword(password,a.passwordHash))return res.status(401).json({error:'Invalid credentials.'});
  if(!a.verified)return res.status(403).json({error:'Please verify your email before logging in.'});
  if(a.role==='specialist'&&!a.approved)return res.status(403).json({error:'Your IPS Specialist application is awaiting approval.'});
  if(a.status==='closed_retained')return res.status(403).json({error:'This workspace is closed. For data rights, open Contact IPS and choose Privacy and data rights.'});
  if(a.status!=='active'||a.closureLease?.expiresAt>now())return res.status(403).json({error:'Account access is not active.'});
  if(a.role==='staff'&&!await db.accounts.findOne({id:a.managerId,role:'manager',
   department:a.department,verified:true,status:{$in:['active','suspended']}},{projection:{id:1}}))
   return res.status(403).json({error:'IPS Administration must confirm your departmental reporting relationship before access.'});
  const firstLogin=!a.lastLoginAt;
  await db.accounts.updateOne({id:a.id},{$set:{lastLoginAt:now()}});
  security.set(res,{id:a.id,role:a.role,version:a.sessionVersion});
  await audit(a,'academic_account_signin',a.id);
  res.json({account:{...readonlyUser(a),firstLogin}});
 }));
 app.post('/api/auth/logout',(_req,res)=>{security.clear(res);res.json({success:true})});
 app.post('/api/auth/recovery/request',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-recover',6))return res.status(429).json({error:'Please wait before requesting another link.'});
  const mail=email(req.body?.email);
  if(validEmail(mail)&&mail===rootEmail){
   const root=await db.rootCredentials.findOne({id:rootEmail});
   if(root)await issueChallenge(ctx,'root_recover',root);
   await audit({id:'anonymous',role:'system'},'nyoro_root_recovery_requested');
  }else if(validEmail(mail)){
   const a=await db.accounts.findOne({email:mail,verified:true,status:{$in:['active','pending_review']}});
   if(a){try{await mailChallenge(a,'recover')}catch{return res.status(503).json({error:'Recovery email delivery is unavailable.'})}}
  }
  res.status(202).json({accepted:true,message:'If a verified account exists, IPS is processing a one-use password recovery email.'});
 }));
 app.post('/api/auth/recovery/complete',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-complete',12))return res.status(429).json({error:'Too many attempts.'});
  const mail=email(req.body?.email),token=String(req.body?.token||''),password=String(req.body?.password||'');
  if(!validEmail(mail)||!validToken(token)||!validPassword(password)||req.body?.confirmPassword!==password)
   return res.status(400).json({error:'Your password confirmation does not match or your recovery link is invalid.'});
  if(mail===rootEmail){
   if(password.length<12)return res.status(400).json({error:'Root Administration requires a password of at least 12 characters.'});
   const root=await db.rootCredentials.findOneAndUpdate({
    id:rootEmail,recoveryHash:security.digest('root-recover:'+token),
    recoveryUntil:{$gt:now()}
   },{$set:{passwordHash:hashPassword(password),updatedAt:now()},
     $inc:{sessionVersion:1},$unset:{recoveryHash:'',recoveryUntil:'',recoveryDelivery:''}},
    {returnDocument:'after'});
   if(!root)return res.status(400).json({error:'This Root recovery link has expired or was used.'});
   await audit({id:rootEmail,role:'root'},'nyoro_root_password_recovered');
   security.set(res,{id:rootEmail,role:'root',version:root.sessionVersion});
   return res.json({success:true,account:{id:rootEmail,email:rootEmail,name:'Nyoro',
    role:'root',status:'active',verified:true,approved:true}});
  }
  const a=await db.accounts.findOneAndUpdate({email:mail,verified:true,status:{$in:['active','pending_review']},
    recoveryHash:security.digest('recover:'+token),recoveryUntil:{$gt:now()}},
   {$set:{passwordHash:hashPassword(password)},$inc:{sessionVersion:1},
    $unset:{recoveryHash:'',recoveryUntil:'',recoveryDelivery:''}},{returnDocument:'after'});
  if(!a)return res.status(400).json({error:'This recovery link has expired or was used.'});
  await audit(a,'academic_password_recovered',a.id);
  if(a.role==='specialist'&&!a.approved)return res.json({success:true,reviewRequired:true});
  security.set(res,{id:a.id,role:a.role,version:a.sessionVersion});
  res.json({success:true,account:readonlyUser(a)});
 }));
 app.patch('/api/profile/academic-details',wrap(async(req,res)=>{
  if(!authorize(req,res,['student']))return;
  const institution=String(req.body?.institution||'').trim();
  if(institution.length>200)return res.status(400).json({error:'Keep the optional institution name within 200 characters.'});
  const changed=await db.accounts.updateOne({id:req.actor.id,role:'student',verified:true,status:'active'},{$set:{institution,updatedAt:now()}});
  if(!changed.matchedCount)return res.status(409).json({error:'Your account state changed. Sign in again.'});
  await audit(req.actor,'academic_optional_institution_updated',req.actor.id);
  res.json({success:true,institution});
 }));
 app.patch('/api/profile',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist']))return;
  const allowed=['workspace','email','telegram','whatsapp'];
  const channel=String(req.body?.contactPreference||'');
  if(!allowed.includes(channel))return res.status(400).json({error:'Choose an available written channel.'});
  if(channel==='telegram'){
   const linked=await db.accounts.findOne({id:req.actor.id,verified:true,status:'active',
    telegramChatId:{$exists:true},telegramVerifiedAt:{$exists:true},
    telegramConnectionStatus:'confirmed'});
   if(!linked)return res.status(409).json({error:'Connect your private Telegram chat to IPS first. A username alone cannot receive verified bot updates.'});
  }
  if(channel==='whatsapp'&&!env.IPS_WHATSAPP_ENABLED)return res.status(409).json({error:'WhatsApp is not yet a verified available IPS channel.'});
  const updates={contactPreference:channel,updatedAt:now()};
  await db.accounts.updateOne({id:req.actor.id},{$set:updates});
  await audit(req.actor,'written_contact_preference_changed',req.actor.id,{channel});
  res.json({success:true,contactPreference:channel});
 }));
 // Verified account holders can request access, correction or erasure review
 // without proving ownership of their verified email a second time.
 // This NEVER deletes records automatically; retention/legal obligations require
 // accountable Governance review. Replies remain a confidential IPS case.
 app.post('/api/profile/privacy-requests',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist']))return;
  if(await throttle.limited(req,'academic-account-privacy-request',5))
   return res.status(429).json({error:'Too many privacy requests. Your existing requests remain visible.'});
  const type=String(req.body?.type||'');
  const allowed=['access','correction','erasure','portability','restriction','objection'];
  const details=String(req.body?.details||'').trim();
  const requestId=String(req.body?.requestId||'');
  if(!allowed.includes(type)||!/^PRIV-[A-Za-z0-9_-]{12,90}$/.test(requestId)||
    details.length>2000||
    !['access','portability'].includes(type)&&details.length<12)
   return res.status(400).json({
    error:'Choose a privacy request type and provide a clear explanation for correction, deletion or restriction.'});
  const account=await db.accounts.findOne({id:req.actor.id,verified:true,status:'active'},
   {projection:{email:1,role:1}});
  if(!account)return res.status(403).json({error:'An active, verified IPS account is required.'});
  const at=now(),item={
   id:uid('IPS-CONT'),category:'privacy_request',
   sourceAccountId:req.actor.id,requestId,
   rightType:type,email:account.email,
   subject:'Verified account privacy request: '+type,
   message:details||'Please process this verified account data request.',
   status:'open',contactVerified:true,assignedTo:'',
   verificationMethod:'authenticated_account_session',
   reviewRequired:true,automaticErasure:false,
   receivedAt:at,createdAt:at,updatedAt:at,replies:[]};
  try{await db.publicContacts.insertOne(item)}
  catch(err){
   if(err?.code!==11000)throw err;
   const prior=await db.publicContacts.findOne({
    sourceAccountId:req.actor.id,requestId,category:'privacy_request'});
   if(!prior||prior.rightType!==type||prior.message!==item.message)return res.status(409).json({error:'Privacy request identifier is already in use for different information.'});
   return res.json({reference:prior.id,status:prior.status,duplicate:true});
  }
  await audit(req.actor,'academic_verified_account_privacy_requested',item.id,
   {rightType:type,automaticErasure:false});
  await notify(rootEmail,'Verified IPS '+type+' privacy request '+item.id+
   ' needs a Governance review.','privacy_request');
  const governance=await db.accounts.find({role:{$in:['manager','staff']},
   department:'governance',verified:true,status:'active'},
   {projection:{id:1}}).toArray();
  for(const g of governance)await notify(g.id,
   'A verified IPS account privacy request needs Governance review.','privacy_request');
  res.status(201).json({reference:item.id,status:item.status,reviewRequired:true,
   message:'Your private request has been received for accountable Governance review.'});
 }));
 app.get('/api/profile/privacy-requests',wrap(async(req,res)=>{
  if(!authorize(req,res,['student','specialist']))return;
  const rows=await db.publicContacts.find({sourceAccountId:req.actor.id,
   category:'privacy_request'},
   {projection:{_id:0,id:1,rightType:1,status:1,createdAt:1,updatedAt:1,privacyReview:1,privacyRetention:1}})
   .sort({createdAt:-1}).limit(50).toArray();
  res.json({requests:rows.map(r=>({reference:r.id,type:r.rightType,
   status:r.status,createdAt:r.createdAt,updatedAt:r.updatedAt,
   review:r.privacyReview?{decision:r.privacyReview.decision,summary:r.privacyReview.summary,at:r.privacyReview.at,copyScope:r.privacyReview.copyScope}:null,
   retention:r.privacyRetention?{state:r.privacyRetention.state,reviewDate:r.privacyRetention.reviewDate,
    deletionAuthorized:false,accountClosed:false}:null})),
   noAutomaticDeletion:true});
 }));
 // A Specialist declares actual capacity before the company may assign paid work.
 app.get('/api/specialist/availability',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const a=await db.accounts.findOne({id:req.actor.id,role:'specialist',verified:true,approved:true,status:'active'});
  if(!a)return res.status(403).json({error:'Approved Specialist access is required.'});
  res.json({availabilityStatus:a.availabilityStatus||'unavailable',
   maxConcurrentCases:a.maxConcurrentCases||0,activeAssignments:a.activeAssignments||0,
   turnaroundDays:a.turnaroundDays||0,updatedAt:a.availabilityUpdatedAt||null});
 }));
 app.patch('/api/specialist/availability',wrap(async(req,res)=>{
  if(!authorize(req,res,['specialist']))return;
  const status=String(req.body?.availabilityStatus||'');
  const max=Number(req.body?.maxConcurrentCases),days=Number(req.body?.turnaroundDays);
  if(!['available','limited','unavailable'].includes(status)||
   !Number.isSafeInteger(max)||max<0||max>8||
   !Number.isSafeInteger(days)||days<0||days>60||
   (status!=='unavailable'&&(max<1||days<1)))
   return res.status(400).json({error:'Set availability, a maximum of 1–8 concurrent jobs, and a realistic 1–60 day turnaround.'});
  const a=await db.accounts.findOne({id:req.actor.id,role:'specialist',verified:true,approved:true,status:'active'});
  if(!a)return res.status(403).json({error:'Only an approved, active Specialist can declare capacity.'});
  const active=await db.projects.countDocuments({specialistId:a.id,
   status:{$nin:['completed','cancelled','closed']}});
  const reserved=Math.max(active,a.activeAssignments||0);
  if(status!=='unavailable'&&max<reserved)
   return res.status(409).json({error:'Capacity cannot be reduced below currently assigned academic work.'});
  const changed=await db.accounts.findOneAndUpdate({id:a.id,role:'specialist',status:'active',verified:true,approved:true,
   ...(status!=='unavailable'?{$expr:{$lte:[{$ifNull:['$activeAssignments',0]},max]}}:{})},
   {$set:{availabilityStatus:status,maxConcurrentCases:status==='unavailable'?0:max,
    turnaroundDays:status==='unavailable'?0:days,availabilityUpdatedAt:now()}},{returnDocument:'after'});
  if(!changed)return res.status(409).json({error:'Account or reserved capacity changed. Refresh availability before retrying.'});
  const withdrawn=status==='unavailable'?await withdrawSpecialistOffers(ctx,a.id,req.actor,
   'Specialist paused new allocations; accepted work remains assigned.'):0;
  await audit(req.actor,'academic_specialist_availability_updated',a.id,{
   status,capacity:status==='unavailable'?0:max,turnaroundDays:status==='unavailable'?0:days});
  res.json({success:true,availabilityStatus:status,maxConcurrentCases:status==='unavailable'?0:max,
   activeAssignments:Math.max(active,changed.activeAssignments||0),turnaroundDays:status==='unavailable'?0:days,
   withdrawnOffers:withdrawn});
 }));
 app.get('/api/administration/people',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const a=req.actor;
  let filter={};
  if(a.role==='manager'){
   if(a.department==='client_relations')filter={$or:[{role:'student'},{id:a.id},{managerId:a.id}]};
   else if(a.department==='specialist_network')filter={$or:[{role:'specialist'},{id:a.id},{managerId:a.id}]};
   else filter={$or:[{id:a.id},{managerId:a.id}]};
  }
  if(a.role==='staff'){
   if(a.department==='client_relations')filter={role:'student'};
   else if(a.department==='specialist_network')filter={role:'specialist'};
   else return res.status(403).json({error:'This department has no authority over the people directory.'});
  }
  // Privilege filters are always composed with the search, never replaced by it.
  // Stable server-side paging ensures Nyoro can manage accounts past the first
  // 300 records without returning an unbounded confidential people directory.
  const allowedRoles=['student','specialist','manager','staff'];
  const allowedStatuses=['active','pending_review','suspended','disabled','rejected','invited'];
  const requestedRole=String(req.query.role||'');
  const requestedStatus=String(req.query.status||'');
  const search=String(req.query.search||'').trim();
  const page=Number(req.query.page||1);
  const pageSize=Number(req.query.pageSize||100);
  if((requestedRole&&!allowedRoles.includes(requestedRole))||
    (requestedStatus&&requestedStatus!=='all'&&!allowedStatuses.includes(requestedStatus))||
    search.length>80||!Number.isSafeInteger(page)||page<1||page>100000||
    !Number.isSafeInteger(pageSize)||pageSize<1||pageSize>300)
   return res.status(400).json({error:'Choose a valid company directory search, status and page.'});
  const conditions=[filter];
  if(requestedRole)conditions.push({role:requestedRole});
  if(requestedStatus&&requestedStatus!=='all')conditions.push({status:requestedStatus});
  if(search){
   const escaped=search.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\\x24&');
   const re=new RegExp(escaped,'i');
   conditions.push({$or:[{name:re},{username:re},{email:re},{id:re}]});
  }
  const scoped={$and:conditions};
  const [rows,total]=await Promise.all([
   db.accounts.find(scoped).sort({createdAt:-1,id:1})
    .skip((page-1)*pageSize).limit(pageSize).toArray(),
   db.accounts.countDocuments(scoped)]);
  res.json({people:rows.map(readonlyUser),page,pageSize,total,
   hasNext:page*pageSize<total,hasPrevious:page>1});
 }));
 app.post('/api/administration/invite',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const role=req.actor.role==='root'?'manager':'staff',mail=email(req.body?.email),name=String(req.body?.name||'').trim();
  const dep=role==='manager'?String(req.body?.department||''):req.actor.department;
  if(!validEmail(mail)||name.length<3||name.length>120||!Object.hasOwn(DEPARTMENTS,dep)||mail===rootEmail)
   return res.status(400).json({error:'Provide a valid professional email, name and IPS department.'});
  if(await db.accounts.findOne({email:mail}))return res.status(409).json({error:'This email already belongs to an IPS account.'});
  if(config.staging&&!config.allowedStagingEmails.includes(mail))return res.status(403).json({error:'Provider staging admits only approved test identities.'});
  const a={id:uid('EMP'),role,email:mail,name,username:'',verified:false,approved:true,
   status:'invited',department:dep,managerId:role==='staff'?req.actor.id:'',
   sessionVersion:1,createdAt:now()};
  const prepared=prepareChallenge(ctx,'invite',a.id,a.email);
  Object.assign(a,prepared.fields);
  try{await db.accounts.insertOne(a)}catch(e){if(e?.code===11000)return res.status(409).json({error:'This email already belongs to an IPS account.'});throw e}
  const delivery=await dispatchChallenge(ctx,'invite',a.id,prepared.id);
  await audit(req.actor,'academic_employee_invited',a.id,{role,department:dep});
  res.status(201).json({success:true,employee:readonlyUser(a),invitationDispatched:delivery.accepted});
 }));
 app.post('/api/administration/people/:id/resend-invitation',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(await throttle.limited(req,'academic-invitation-resend',6))return res.status(429).json({error:'Please wait before reissuing an invitation.'});
  const a=await db.accounts.findOne({id:req.params.id,status:'invited',verified:false,role:{$in:['manager','staff']}});
  if(!a)return res.status(404).json({error:'Pending invitation not found.'});
  if(req.actor.role!=='root'&&(a.role!=='staff'||a.managerId!==req.actor.id||a.department!==req.actor.department))
   return res.status(403).json({error:'Only authorized personnel management may reissue this invitation.'});
  const delivery=await issueChallenge(ctx,'invite',a);
  await audit(req.actor,'academic_employee_invitation_reissued',a.id);
  res.status(202).json({success:true,invitationDispatched:delivery.accepted});
 }));
 app.post('/api/auth/invitation/accept',wrap(async(req,res)=>{
  if(await throttle.limited(req,'academic-invitation-accept',15))return res.status(429).json({error:'Please wait before trying another invitation.'});
  const mail=email(req.body?.email),token=String(req.body?.token||''),password=String(req.body?.password||'');
  if(!validEmail(mail)||!validToken(token)||!validPassword(password)||req.body?.confirmPassword!==password)return res.status(400).json({error:'Invitation or confirmed password is invalid.'});
  const pending=await db.accounts.findOne({email:mail,status:'invited',
   invitationHash:security.digest('invitation:'+token),invitationUntil:{$gt:now()}});
  if(!pending)return res.status(400).json({error:'The one-use invitation has expired or already been accepted.'});
  if(pending.role==='staff'&&!await db.accounts.findOne({id:pending.managerId,role:'manager',
    department:pending.department,verified:true,status:'active'}))
   return res.status(409).json({error:'IPS must assign an active departmental manager before accepting this invitation.'});
  const a=await db.accounts.findOneAndUpdate({id:pending.id,email:mail,status:'invited',
    managerId:pending.managerId,invitationHash:security.digest('invitation:'+token),invitationUntil:{$gt:now()}},
   {$set:{verified:true,status:'active',passwordHash:hashPassword(password)},
    $unset:{invitationHash:'',invitationUntil:'',invitationDelivery:''}},{returnDocument:'after'});
  if(!a)return res.status(400).json({error:'The one-use invitation has expired or already been accepted.'});
  await audit(a,'academic_employee_joined',a.id);
  security.set(res,{id:a.id,role:a.role,version:a.sessionVersion});
  res.json({success:true,account:readonlyUser(a)});
 }));
 app.post('/api/administration/people/:id/decision',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  const target=await db.accounts.findOne({id:req.params.id});
  if(!target)return res.status(404).json({error:'No such IPS academic account.'});
  const decision=String(req.body?.decision||'');
  if(target.role==='root'||target.id===rootEmail)return res.status(403).json({error:'Nyoro Root Admin is not a manageable employee record.'});
  if(['approve_specialist','reject_specialist'].includes(decision)){
   if(target.role!=='specialist'||target.status!=='pending_review'||!target.verified)
    return res.status(409).json({error:'The Specialist application is not awaiting a verified review.'});
   if(req.actor.role!=='root'&&req.actor.department!=='specialist_network')
    return res.status(403).json({error:'Specialist Network permission required.'});
   if(target.credentialConcern?.status==='pending'||decision==='approve_specialist'&&target.credentialConcern?.finding==='unable_to_verify')
    return res.status(409).json({error:'Resolve the private credential concern before deciding; an unverified credential cannot be approved.'});
   const reviewNote=String(req.body?.reviewNote||'').trim();
   if(reviewNote.length<25||reviewNote.length>1500)
    return res.status(400).json({error:'Document a substantive professional credential-review or rejection explanation (25–1,500 characters).'});
   if(decision==='approve_specialist'){
    if(req.body?.credentialEvidenceReviewed!==true)
     return res.status(400).json({error:'The reviewer must personally confirm checking professional credentials, not merely self-declared form fields.'});
    if(target.specialistAgreementVersion!==SPECIALIST_AGREEMENT.version||
     target.specialistAgreementSha256!==SPECIALIST_AGREEMENT.sha256||
     !target.specialistAgreementSignature||!target.qualification?.trim())
     return res.status(409).json({error:'The Specialist must first sign the current confidentiality agreement and submit a professional qualification.'});
   }
   const version=req.body?.applicationVersion;
   if(!Number.isSafeInteger(version)||version!==applicationVersion(target))
    return res.status(409).json({error:'Review the current Specialist application and its latest credential evidence before deciding.'});
   const approved=decision==='approve_specialist',stamp=now(),tools=normalizeTools(target.declaredTools);
   if(approved&&!tools)return res.status(409).json({error:'Review and correct the declared software competencies before approval.'});
   const changed=await db.accounts.updateOne({id:target.id,status:'pending_review',verified:true,
    applicationVersion:exactField(target,'applicationVersion'),credentialConcern:exactField(target,'credentialConcern')},
    {$set:{approved,...(approved?{approvedTools:tools}:{}),status:approved?'active':'rejected',reviewedBy:req.actor.id,
     reviewedAt:stamp,credentialReviewNote:reviewNote,
     credentialEvidenceReviewed:approved,credentialReviewDecision:approved?'approved':'rejected',reviewedApplicationVersion:version},
     $inc:{sessionVersion:1}});
   if(!changed.modifiedCount)return res.status(409).json({error:'Another IPS reviewer has already decided this application.'});
   const decisionMessage=approved?
    'Your IPS Specialist Network application has been approved. Sign in to your private Specialist workspace to review available IPS assignments.':
    'Your IPS Specialist Network application has not been approved. Reviewer explanation: '+reviewNote+
    '. You may reply to IPS in writing if you need further clarification.';
   await db.notificationDeliveries.insertOne({id:uid('OUT'),accountId:target.id,
    channel:'email',to:target.email,subject:'IPS Specialist Network application decision',
    text:decisionMessage,kind:'specialist_application_review',status:'pending',
    attempts:0,nextAttemptAt:stamp,createdAt:stamp});
   await audit(req.actor,'academic_specialist_application_reviewed',target.id,
    {decision:approved?'approved':'rejected',credentialEvidenceReviewed:approved});
  }else if(['suspend','reactivate'].includes(decision)){
   const permitted=req.actor.role==='root'||(target.role==='staff'&&target.managerId===req.actor.id);
   if(!permitted)return res.status(403).json({error:'Only Root or the employee’s own manager may change this state.'});
   if(decision==='suspend'&&target.status!=='active')return res.status(409).json({error:'Only active accounts may be suspended.'});
   if(decision==='reactivate'&&(target.status!=='suspended'||!target.verified||
      target.role==='specialist'&&!target.approved))
    return res.status(409).json({error:'Only an eligible verified suspended account may be reactivated. Offboarded or rejected accounts require a separate governed review.'});
   if(decision==='reactivate'&&target.role==='staff'){
    const manager=await db.accounts.findOne({id:target.managerId,role:'manager',
     department:target.department,verified:true,status:'active'});
    if(!manager)return res.status(409).json({error:'Assign an active departmental manager before reactivating this employee.'});
   }
   const changed=await db.accounts.updateOne({id:target.id,status:target.status,sessionVersion:target.sessionVersion},
    {$set:{status:decision==='suspend'?'suspended':'active',
     ...(decision==='suspend'&&target.role==='specialist'?{availabilityStatus:'unavailable',maxConcurrentCases:0,
      turnaroundDays:0,availabilityUpdatedAt:now()}:{})},$inc:{sessionVersion:1}});
   if(!changed.modifiedCount)return res.status(409).json({error:'Account state changed. Refresh before continuing.'});
   if(decision==='suspend'&&target.role==='specialist')
    await withdrawSpecialistOffers(ctx,target.id,req.actor,'Specialist account access suspended; existing accepted obligations retained.');
  }else return res.status(400).json({error:'Choose a valid governed account action.'});
  await audit(req.actor,'academic_account_'+decision,target.id);
  res.json({success:true});
 }));
 app.post('/api/administration/people/:id/send-recovery',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager','staff']))return;
  const target=await db.accounts.findOne({id:req.params.id,verified:true,status:'active'});
  if(!target)return res.status(404).json({error:'Verified active account not found.'});
  const actor=req.actor;
  const allowed=actor.role==='root'
   ||(actor.role==='manager'&&target.role==='staff'&&target.managerId===actor.id)
   ||((actor.role==='manager'||actor.role==='staff')&&
      ((actor.department==='client_relations'&&target.role==='student')
       ||(actor.department==='specialist_network'&&target.role==='specialist')));
  if(!allowed)return res.status(403).json({error:'You cannot initiate another department’s account recovery.'});
  try{await mailChallenge(target,'recover')}catch{return res.status(503).json({error:'Recovery email could not be delivered.'})}
  await audit(actor,'academic_recovery_assistance_sent',target.id);
  res.status(202).json({success:true,message:'IPS is processing a one-use recovery email for the account owner. Staff never see the new password.'});
 }));
 app.get('/api/administration/audit',wrap(async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return;
  if(req.actor.role!=='root'&&req.actor.department!=='governance')return res.status(403).json({error:'Governance audit authority required.'});
  const rows=req.actor.role==='root'?await db.audit.find({}).sort({at:-1}).limit(100).toArray():
   await db.audit.aggregate([
    {$sort:{at:-1}},
    // General Governance audit authority is not consent to discover another
    // team's confidential support cases through their otherwise opaque references.
    {$lookup:{from:'academic_support_cases',localField:'ref',foreignField:'id',
     pipeline:[{$project:{ownerId:1,assignedTo:1,independentReview:1}}],as:'linkedSupport'}},
    {$match:{$or:[{'linkedSupport.0':{$exists:false}},{linkedSupport:{$elemMatch:supportFilter(req.actor)}}]}},
    {$limit:100}
   ]).toArray();
  res.json({events:rows.map(x=>({id:x.id,actorRole:x.actorRole,action:x.action,ref:x.ref,at:x.at}))});
 }));
}
