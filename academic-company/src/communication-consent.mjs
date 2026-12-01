// Re-evaluate the exact authority for a queued communication before transmission.
// Ordinary profile notices, quote-specific consent and explicit replies are distinct.
import {telegramDestinationFilter} from './communication-identity.mjs';
export const canInspectDelivery=a=>a?.role==='root'||['manager','staff'].includes(a?.role)&&a.department==='communications';
export const canRetryDelivery=a=>a?.role==='root'||a?.role==='manager'&&a.department==='communications';
// Bind the queued email to the exact link generation, not just the offer
// version. A same-version resend rotates the nonce; old messages must not send.
export function guestOfferDeliveryGeneration(q,security){
 if(!q||!Number.isSafeInteger(q.offerVersion)||q.offerVersion<1||
  typeof q.guestOfferNonce!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(q.guestOfferNonce))return null;
 return security.digest('ips-guest-offer-delivery:'+JSON.stringify([q.id,q.offerVersion,q.guestOfferNonce]));
}
export async function currentDeliveryAuthority(ctx,job){
 const {db,config,rootEmail}=ctx,channel=job.channel==='telegram'?'telegram':'email';
 if(job.retryProhibited)return false;
 if(channel==='email'){
  if(typeof job.to!=='string'||!job.to)return false;
  if(config.staging&&job.to!==rootEmail&&!config.allowedStagingEmails.includes(job.to))return false;
  // A verified terminal provider exception is not consent for another send.
  // Never reuse an address with an unresolved suppression/complaint/bounce.
  if(await db.notificationDeliveries.findOne({to:job.to,status:{$in:['bounced','complained','suppressed']}},
   {projection:{id:1}}))return false;
 }
 if(job.accountId===rootEmail)return channel==='email'&&job.to===rootEmail;
 if(job.publicContactId){
  if(channel!=='email'||!job.publicReplyId)return false;
  return !!await db.publicContacts.findOne({id:job.publicContactId,email:job.to,contactVerified:true,
   'replies':{$elemMatch:{id:job.publicReplyId,resolvedAt:{$exists:false}}}});
 }
 if(job.quoteId){
  const q=await db.quotes.findOne({id:job.quoteId,contactChannel:channel});
  if(!q||String(q.studentId||'')!==String(job.accountId||''))return false;
  if(!q.studentId){
   if(channel!=='email'||q.contactVerified!==true||q.contactEmail!==job.to)return false;
   // A generic enquiry update deliberately carries no private offer link.
   // Legacy unclassified jobs are not retroactively granted this authority.
   if(job.guestNoticeType==='enquiry_update')return !Object.hasOwn(job,'guestOfferVersion')&&
    !Object.hasOwn(job,'guestOfferGeneration');
   if(job.guestNoticeType!=='offer_link'||!Number.isSafeInteger(job.guestOfferVersion)||
    job.guestOfferVersion<1||q.status!=='offered'||q.scopeDecision!=='approved'||
    q.offerVersion!==job.guestOfferVersion||q.guestOfferVersion!==job.guestOfferVersion)return false;
   const at=ctx.now();
   if(typeof q.expires!=='string'||q.expires<at.toISOString().slice(0,10)||
    !(q.guestOfferUntil instanceof Date)||!(q.guestOfferUntil>at))return false;
   const generation=guestOfferDeliveryGeneration(q,ctx.security);
   return !!generation&&job.guestOfferGeneration===generation;
  }
 }
 if(!job.accountId)return false; // Historical unbound guest notices require reconciliation.
 if(channel==='telegram'){
  const dest=telegramDestinationFilter(job);
  if(!dest)return false;
  const a=await db.accounts.findOne(dest);
  return !!a&&(!!job.telegramMessageId||!!job.quoteId||a.contactPreference==='telegram');
 }
 if(job.kind==='specialist_application_review'){
  return !!await db.accounts.findOne({id:job.accountId,email:job.to,role:'specialist',verified:true,
   status:{$in:['pending_review','active','rejected']}});
 }
 return !!await db.accounts.findOne({id:job.accountId,email:job.to,verified:true,status:'active',
  ...(job.quoteId?{}:{contactPreference:'email'})});
}
