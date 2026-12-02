// Durable one-use challenge delivery without storing plaintext challenge tokens
// or token-bearing URLs. The session signing secret is never persisted here.
// The same challenge identity regenerates the same token and provider payload.
import {academicIntegrityNotice} from './catalogue.mjs';
import {guestReferenceEligibility,guestReferenceEligible} from './guest-reference.mjs';
const specs={
 verify:{collection:'accounts',hash:'challengeHash',until:'challengeUntil',delivery:'verificationDelivery',prefix:'verify',minutes:20},
 recover:{collection:'accounts',hash:'recoveryHash',until:'recoveryUntil',delivery:'recoveryDelivery',prefix:'recover',minutes:20},
 root_recover:{collection:'rootCredentials',hash:'recoveryHash',until:'recoveryUntil',delivery:'recoveryDelivery',prefix:'root-recover',minutes:20},
 invite:{collection:'accounts',hash:'invitationHash',until:'invitationUntil',delivery:'invitationDelivery',prefix:'invitation',minutes:1440},
 contact:{collection:'publicContacts',hash:'verificationHash',until:'verificationUntil',delivery:'verificationDelivery',prefix:'public-contact',minutes:20},
 guest_quote:{collection:'quotes',hash:'verifyHash',until:'verifyUntil',delivery:'guestVerificationDelivery',prefix:'academic-quote',minutes:20},
 guest_reference:{collection:'quotes',hash:'guestReferenceHash',until:'guestReferenceUntil',delivery:'guestReferenceDelivery',prefix:'academic-guest-reference',minutes:20}
};
export function challengeSpec(kind){
 if(!Object.hasOwn(specs,kind))throw Error('Unknown IPS challenge type');
 return specs[kind];
}
export function deriveChallenge(ctx,kind,id,nonce){
 return Buffer.from(ctx.security.digest('ips-durable-challenge:'+kind+':'+id+':'+nonce),'hex').toString('base64url');
}
export function prepareChallenge(ctx,kind,id,to){
 const spec=challengeSpec(kind),at=ctx.now(),nonce=ctx.uid('CHALLENGE');
 const token=deriveChallenge(ctx,kind,id,nonce),hash=ctx.security.digest(spec.prefix+':'+token);
 const expiresAt=new Date(at.getTime()+spec.minutes*60000);
 const delivery={id:ctx.uid('AUTH-MAIL'),nonce,to,kind,status:'pending',attempts:0,createdAt:at,nextAttemptAt:at};
 return {id:delivery.id,fields:{[spec.hash]:hash,[spec.until]:expiresAt,[spec.delivery]:delivery}};
}
function eligible(kind,row){
 if(kind==='verify')return row.status==='pending_verification'&&row.verified===false;
 if(kind==='recover')return row.verified===true&&['active','pending_review'].includes(row.status);
 if(kind==='invite')return row.status==='invited'&&row.verified===false&&['manager','staff'].includes(row.role);
 if(kind==='contact')return row.status==='awaiting_verification'&&row.contactVerified===false;
 if(kind==='guest_quote')return row.status==='awaiting_contact_verification'&&row.contactVerified!==true&&row.studentId===''&&row.contactChannel==='email';
 if(kind==='guest_reference')return guestReferenceEligible(row);
 return kind==='root_recover';
}
export function eligibilityFilter(kind){
 if(kind==='verify')return {status:'pending_verification',verified:false};
 if(kind==='recover')return {status:{$in:['active','pending_review']},verified:true};
 if(kind==='invite')return {status:'invited',verified:false,role:{$in:['manager','staff']}};
 if(kind==='contact')return {status:'awaiting_verification',contactVerified:false};
 if(kind==='guest_quote')return {status:'awaiting_contact_verification',contactVerified:{$ne:true},studentId:'',contactChannel:'email'};
 if(kind==='guest_reference')return guestReferenceEligibility();
 return {};
}
const challengeDestination=(kind,row)=>kind==='root_recover'?row.id:['guest_quote','guest_reference'].includes(kind)?row.contactEmail:row.email;
export function challengePayload(ctx,kind,row){
 const spec=challengeSpec(kind),delivery=row?.[spec.delivery];
 if(!delivery||delivery.kind!==kind||!eligible(kind,row)||!(row[spec.until] instanceof Date)||
  row[spec.until]<=ctx.now()||delivery.to!==challengeDestination(kind,row))return null;
 const token=deriveChallenge(ctx,kind,row.id,delivery.nonce);
 if(ctx.security.digest(spec.prefix+':'+token)!==row[spec.hash])return null;
 const fragment=kind==='root_recover'?'recover':kind==='contact'?'contactverify':kind==='guest_quote'?'guestconfirm':kind==='guest_reference'?'guestreference':kind;
 const url=ctx.config.origin+'/#'+fragment+'='+token+'&email='+encodeURIComponent(delivery.to)+
  (['contact','guest_quote','guest_reference'].includes(kind)?'&ref='+encodeURIComponent(row.id):'');
 const subject=kind==='verify'?'Confirm your IPS Academic Services email':
  kind==='recover'?'Your private IPS password recovery':
  kind==='root_recover'?'Nyoro IPS Root Admin password recovery':
  kind==='invite'?'Your IPS Academic Services department invitation':
  kind==='guest_quote'?'Confirm your confidential IPS Academic Services quotation request':
  kind==='guest_reference'?'Your private IPS academic supporting-document link':'Confirm your written IPS Academic Services request';
 const explanation=kind==='invite'?'You have been invited to IPS Academic Services as '+row.role+
  ' in your assigned department. Only you may choose your password.':
  kind==='contact'?'Confirm ownership of your reply email before IPS reviews your written request.':
  kind==='guest_quote'?'Your private academic enquiry '+row.id+' was received. Confirm ownership of your reply email before IPS reviews it. '+academicIntegrityNotice:
  kind==='guest_reference'?'Use this short-lived private link to submit permitted supporting documents to your original verified enquiry. No new quotation is created.':
  kind==='verify'?'Confirm that you own this email address.':'Use this one-time password recovery link.';
 return {to:delivery.to,subject,text:explanation+'\nOpen before '+row[spec.until].toISOString()+': '+url+
  '\n\nIPS communicates in writing. Never share this link or token with an administrator.',key:delivery.id};
}
export function pendingChallengeFilter(kind,at){
 const s=challengeSpec(kind),d=s.delivery;
 return {...eligibilityFilter(kind),[s.until]:{$gt:at},[d+'.kind']:kind,
  [d+'.nextAttemptAt']:{$lte:at},$or:[{[d+'.status']:'pending'},
   {[d+'.status']:'sending',[d+'.lockedAt']:{$lt:new Date(at.getTime()-65000)}}]};
}
export async function dispatchChallenge(ctx,kind,id,expectedId){
 const s=challengeSpec(kind),collection=ctx.db[s.collection],d=s.delivery,at=ctx.now(),lease=ctx.uid('LEASE');
 const row=await collection.findOneAndUpdate({id,...pendingChallengeFilter(kind,at),[d+'.id']:expectedId},
  {$set:{[d+'.status']:'sending',[d+'.lockedAt']:at,[d+'.leaseId']:lease}},
  {returnDocument:'after'});
 if(!row)return {accepted:false,queued:true};
 const fence={id,[d+'.id']:expectedId,[d+'.leaseId']:lease,[d+'.status']:'sending'};
 const payload=challengePayload(ctx,kind,row);
 if(!payload){
  await collection.updateOne(fence,{$set:{[d+'.status']:'failed',[d+'.lastError']:'Challenge changed or expired'},
   $unset:{[d+'.leaseId']:'',[d+'.lockedAt']:''}});
  return {accepted:false,queued:false};
 }
 // Staging must not send customer emails even through staff invitation or recovery.
 if(ctx.config.staging&&payload.to!==ctx.rootEmail&&!ctx.config.allowedStagingEmails.includes(payload.to)){
  await collection.updateOne(fence,{$set:{[d+'.status']:'failed',[d+'.lastError']:'Destination not authorized for provider staging'},
   $unset:{[d+'.leaseId']:'',[d+'.lockedAt']:''}});
  return {accepted:false,queued:false};
 }
 const stillCurrent=await collection.findOne({...fence,...eligibilityFilter(kind),
  [s.hash]:row[s.hash],[s.until]:{$gt:ctx.now()}});
 if(!stillCurrent)return {accepted:false,queued:false};
 let receipt;
 try{receipt=await ctx.sendEmail(payload.to,payload.subject,payload.text,payload.key)}
 catch{
  const attempts=(row[d].attempts||0)+1;
  const failed=attempts>=5;
  await collection.updateOne(fence,{$set:{[d+'.status']:failed?'failed':'pending',[d+'.attempts']:attempts,
   [d+'.nextAttemptAt']:new Date(ctx.now().getTime()+Math.min(60000,3000*2**(attempts-1))),
   [d+'.lastError']:'Provider acceptance not confirmed'},$unset:{[d+'.leaseId']:'',[d+'.lockedAt']:''}});
  return {accepted:false,queued:!failed};
 }
 // If storage fails after provider acceptance, the stable key is reused
 // when the lease expires. Never retry by creating a new challenge silently.
 await collection.updateOne(fence,{$set:{[d+'.status']:ctx.config.sandbox?'synthetic_dispatched':'provider_accepted',
  [d+'.provider']:receipt.provider,[d+'.providerMessageId']:receipt.id,[d+'.acceptedAt']:ctx.now()},
  $unset:{[d+'.leaseId']:'',[d+'.lockedAt']:'',[d+'.lastError']:''}});
 return {accepted:true,queued:false};
}
export async function issueChallenge(ctx,kind,row){
 const s=challengeSpec(kind),prepared=prepareChallenge(ctx,kind,row.id,challengeDestination(kind,row));
 const updated=await ctx.db[s.collection].updateOne({id:row.id,...eligibilityFilter(kind),
  ...(kind==='root_recover'?{}:['guest_quote','guest_reference'].includes(kind)?{contactEmail:row.contactEmail}:{email:row.email})},{$set:prepared.fields});
 if(updated.matchedCount!==1)return {accepted:false,queued:false};
 return dispatchChallenge(ctx,kind,row.id,prepared.id);
}
export async function recoverChallengeDeliveries(ctx,onIncident=async()=>{}){
 for(const kind of Object.keys(specs)){
  const s=specs[kind],rows=await ctx.db[s.collection].find(pendingChallengeFilter(kind,ctx.now()),
   {projection:{id:1,[s.delivery+'.id']:1}}).sort({[s.delivery+'.nextAttemptAt']:1}).limit(25).toArray();
  for(const row of rows)try{await dispatchChallenge(ctx,kind,row.id,row[s.delivery].id)}
  catch{await onIncident('communication_projection_error',row.id,'An expiring account or contact challenge requires delivery recovery.')}
 }
}
