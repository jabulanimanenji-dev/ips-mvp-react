// A verified destination is a generation, not merely a reusable chat ID.
export function telegramDestinationFilter(job){
 if(typeof job.telegramGeneration!=='string'||!job.telegramGeneration||
  !Number.isSafeInteger(job.chatId)||job.chatId<=0)return null;
 return {id:job.accountId,verified:true,status:'active',telegramChatId:job.chatId,
  telegramGeneration:job.telegramGeneration,telegramVerifiedAt:{$exists:true},
  telegramConnectionStatus:'confirmed'};
}
export function telegramReplyJob(message){
 if(!message.telegramGeneration||!Number.isSafeInteger(message.chatId)||!message.deliveryId)
  throw Error('A verified Telegram generation is required.');
 return {id:message.deliveryId,projectionKey:'telegram-reply:'+message.id,
  accountId:message.accountId,channel:'telegram',chatId:message.chatId,
  telegramGeneration:message.telegramGeneration,telegramMessageId:message.id,
  text:message.body,kind:'operator_reply',status:'pending',attempts:0,
  nextAttemptAt:message.createdAt,createdAt:message.createdAt};
}
export function sameReplyRequest(existing,actor,body){
 return existing?.actorId===actor.id&&existing.body===body&&existing.direction==='outbound';
}
export const unresolvedReplyStates=['failed','cancelled','bounced','complained','suppressed','delivery_uncertain'];
// All unresolved written-delivery outcomes require visible operator review.
export const deliveryExceptionStates=unresolvedReplyStates;
export function replyResolutionFilter(contact,job){
 if(!contact||!job||job.publicContactId!==contact.id||
  !unresolvedReplyStates.includes(job.status))return null;
 const latest=contact.replies?.at(-1);
 if(!latest||latest.id!==job.publicReplyId||latest.resolvedAt||
  contact.activeReplyId&&contact.activeReplyId!==latest.id)return null;
 return {id:contact.id,contactVerified:true,
  activeReplyId:contact.activeReplyId||{$exists:false},
  'replies':{$elemMatch:{id:latest.id,resolvedAt:{$exists:false}}}};
}

// Retry only a known failed job within the conservative idempotency window.
export function deliveryRetryFilter(id,at,sandbox){
 return {id,status:'failed',retryProhibited:{$ne:true},
  ...(sandbox?{}:{$and:[{$or:[{providerMessageId:{$exists:false}},{providerMessageId:''}]},
   {$or:[{providerAttemptStartedAt:{$exists:false}},{channel:{$ne:'telegram'},
    providerAttemptStartedAt:{$gt:new Date(at.getTime()-12*3600000)}}]}]})};
}
export function mayRetryDelivery(job,at,sandbox){
 if(job?.status!=='failed'||job.retryProhibited)return false;
 if(sandbox)return true;
 if(job.providerMessageId)return false;
 if(!job.providerAttemptStartedAt)return true;
 return job.channel!=='telegram'&&new Date(job.providerAttemptStartedAt)>new Date(at.getTime()-12*3600000);
}
