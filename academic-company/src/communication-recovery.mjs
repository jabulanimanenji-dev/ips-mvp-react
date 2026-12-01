import {telegramReplyJob} from './communication-identity.mjs';
// Durable communications projections. A queue ID is stable across worker
// restarts; it identifies one specific written reply, never a new message.
export const terminalDeliveryStates=['provider_accepted','synthetic_dispatched','delivered',
 'delayed','bounced','complained','suppressed','failed','cancelled','delivery_uncertain'];
export const acceptedDeliveryStates=['provider_accepted','synthetic_dispatched','delivered','delayed'];
export function uncertainDelivery(job,now,config){
 // Telegram does not offer a provider-side idempotency key. A persisted
 // transmission marker survives crashes and must prohibit a blind resend.
 if(config.sandbox||!job.providerAttemptStartedAt)return false;
 return job.channel==='telegram'||now.getTime()-new Date(job.providerAttemptStartedAt).getTime()>=12*3600000;
}
export async function ensureDeliveryProjection(db,row){
 try{await db.notificationDeliveries.updateOne({projectionKey:row.projectionKey},
  {$setOnInsert:row},{upsert:true})}
 catch(e){if(e?.code!==11000)throw e}
 const saved=await db.notificationDeliveries.findOne({projectionKey:row.projectionKey});
 if(!saved||saved.id!==row.id||saved.text!==row.text||saved.to!==row.to||
  saved.chatId!==row.chatId||saved.accountId!==row.accountId||saved.telegramGeneration!==row.telegramGeneration)
  throw Error('Preserved outgoing communication differs from its durable source.');
 return saved;
}
export function publicReplyJob(contact,reply){
 return {id:'OUT-'+reply.id,projectionKey:'public-reply:'+reply.id,
  publicContactId:contact.id,publicReplyId:reply.id,accountId:'',to:contact.email,
  kind:'public_contact_reply',subject:'IPS Academic Services — written response '+contact.id,
  text:'IPS Academic Services has responded to your verified written request '+contact.id+
   '.\n\n'+reply.message+
   '\n\nPlease do not send passwords or confidential academic documents by email. IPS does not make phone calls.',
  status:'pending',attempts:0,createdAt:reply.at,nextAttemptAt:reply.at};
}
export function escalationJob(ctx,notice){
 return {id:'OUT-'+notice.id,projectionKey:'escalation:'+notice.id,notificationId:notice.id,
  accountId:ctx.rootEmail,to:ctx.rootEmail,kind:notice.kind,
  subject:'IPS Academic Services — company action requires attention',
  text:'A company responsibility requires action in Nyoro Root Administration.\n'+
   'Sign in securely: '+ctx.config.origin+'\nAcademic details remain in the IPS workspace.',
  status:'pending',attempts:0,createdAt:notice.createdAt,nextAttemptAt:notice.createdAt};
}
export async function projectDeliveryOutcome(db,job){
 if(!terminalDeliveryStates.includes(job.status))return;
 const state={status:job.status,provider:job.provider||'',providerMessageId:job.providerMessageId||'',
  ...(job.acceptedAt?{acceptedAt:job.acceptedAt}:{}),
  ...(job.lastError?{lastError:job.lastError}:{})};
 if(job.telegramMessageId)await db.telegramMessages.updateOne({id:job.telegramMessageId},
  {$set:state});
 if(job.publicContactId&&job.publicReplyId){
  // The pending reply is the active responsibility until provider acceptance.
  // Never claim that a bounced or uncertain response was actually received.
  const accepted=acceptedDeliveryStates.includes(job.status);
  await db.publicContacts.updateOne({id:job.publicContactId,
   replies:{$elemMatch:{id:job.publicReplyId}}},
   {$set:{'replies.$.status':job.status,'replies.$.provider':state.provider,
    'replies.$.providerMessageId':state.providerMessageId,
    ...(job.acceptedAt?{'replies.$.acceptedAt':job.acceptedAt}:{})}});
  if(accepted)await db.publicContacts.updateOne({id:job.publicContactId,
   activeReplyId:job.publicReplyId},{$set:{status:'replied',lastReplyAt:job.acceptedAt||job.createdAt,replyProjectionPending:false},
    $unset:{activeReplyId:''}});
 }
 await db.notificationDeliveries.updateOne({id:job.id,status:job.status},
  {$set:{outcomeProjectionPending:false}});
}
export async function recoverCommunicationProjections(ctx,onIncident=async()=>{}){
 const {db}=ctx;
 const incidents=await db.notifications.find({deliveryProjectionPending:true})
  .sort({createdAt:1}).limit(100).toArray();
 for(const n of incidents){
  try{await ensureDeliveryProjection(db,escalationJob(ctx,n));
   await db.notifications.updateOne({id:n.id},{$set:{deliveryProjectionPending:false}})}
  catch{await onIncident('communication_projection_error',n.id,'A company escalation delivery needs reconciliation.')}
 }
 const contacts=await db.publicContacts.find({contactVerified:true,replyProjectionPending:true})
  .sort({updatedAt:1}).limit(100).toArray();
 for(const c of contacts){
  try{
   const reply=c.replies?.find(r=>r.id===c.activeReplyId);
   if(!reply)throw Error('Missing durable public reply');
   const job=await ensureDeliveryProjection(db,publicReplyJob(c,reply));
   await db.publicContacts.updateOne({id:c.id,activeReplyId:reply.id},{$set:{replyProjectionPending:false}});
   await projectDeliveryOutcome(db,job);
  }catch{await onIncident('communication_projection_error',c.id,'A verified written response requires reconciliation.')}
 }
 const messages=await db.telegramMessages.find({direction:'outbound',deliveryProjectionPending:true})
  .sort({createdAt:1}).limit(100).toArray();
 for(const m of messages){
  try{const job=await ensureDeliveryProjection(db,telegramReplyJob(m));
   await db.telegramMessages.updateOne({id:m.id,deliveryProjectionPending:true},{$set:{deliveryProjectionPending:false}});
   await projectDeliveryOutcome(db,job);
  }catch{await onIncident('communication_projection_error',m.id,'A recorded Telegram reply requires queue reconciliation.')}
 }
 const jobs=await db.notificationDeliveries.find({outcomeProjectionPending:true,
  status:{$in:terminalDeliveryStates}}).sort({createdAt:1}).limit(100).toArray();
 for(const j of jobs)try{await projectDeliveryOutcome(db,j)}
 catch{await onIncident('communication_projection_error',j.id,'A recorded provider outcome needs reconciliation.')}
}
