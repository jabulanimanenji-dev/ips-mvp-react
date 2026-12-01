// Resend's Svix-signed provider events; never infer delivery from API acceptance.
// Raw signed bytes are essential. No email address, body, subject or file is retained here.
import crypto from 'node:crypto';

const eventStates={
 'email.delivered':'delivered',
 'email.delivery_delayed':'delayed',
 'email.bounced':'bounced',
 'email.complained':'complained',
 'email.failed':'failed',
 'email.suppressed':'suppressed'
};
const severity={delayed:1,delivered:2,failed:3,suppressed:3,bounced:4,complained:5};
const terminal=new Set(['bounced','complained','failed','suppressed']);
export function verifyResendSignature(raw,headers,secret,clockSeconds=Math.floor(Date.now()/1000)){
 if(!Buffer.isBuffer(raw)||raw.length<2||raw.length>262144||
  typeof secret!=='string'||!secret.startsWith('whsec_'))return false;
 const id=String(headers?.['svix-id']||headers?.['webhook-id']||'');
 const stamp=String(headers?.['svix-timestamp']||headers?.['webhook-timestamp']||'');
 const signatures=String(headers?.['svix-signature']||headers?.['webhook-signature']||'');
 if(!/^[A-Za-z0-9_-]{6,128}$/.test(id)||!/^\d{10,13}$/.test(stamp)||
  Math.abs(clockSeconds-Number(stamp))>300)return false;
 const key=Buffer.from(secret.slice(6),'base64');
 if(key.length<16)return false;
 const signed=Buffer.concat([Buffer.from(id+'.'+stamp+'.'),raw]);
 const digest=crypto.createHmac('sha256',key).update(signed).digest();
 return signatures.split(/\s+/).some(part=>{
  if(!part.startsWith('v1,'))return false;
  const value=part.slice(3);
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
  const actual=Buffer.from(value,'base64');
  return actual.length===digest.length&&crypto.timingSafeEqual(actual,digest);
 });
}

// Reconcile once a provider ID is known. A later bounce or complaint must never
// be masked by a previously accepted/delivered state or out-of-order events.
export async function reconcileResendDelivery(db,emailId,ctx){
 if(typeof emailId!=='string'||!emailId)return {matched:false};
 // Search by severity first, not by a bounded window of recent weaker events.
 let event=null;
 for(const group of [['complained'],['bounced'],['failed','suppressed'],['delivered'],['delayed']]){
  event=await db.providerEvents.findOne({provider:'resend',emailId,status:{$in:group}},{sort:{receivedAt:-1,id:-1}});
  if(event)break;
 }
 if(!event)return {matched:false};
 const status=event.status;
 const allowed=['provider_accepted',...Object.keys(severity).filter(s=>severity[s]<=severity[status])];
 const result=await db.notificationDeliveries.updateOne({
  provider:'resend',providerMessageId:emailId,status:{$in:allowed}
 },{$set:{status,providerEventId:event.id,providerLastEventAt:event.receivedAt,outcomeProjectionPending:true,
  ...(status==='delivered'?{deliveredAt:event.receivedAt}:{}),
  ...(terminal.has(status)?{deliveryFailedAt:event.receivedAt}:{}),
  ...(status==='delayed'?{deliveryDelayedAt:event.receivedAt}:{})}});
 if(ctx&&terminal.has(status)){
  const matched=await db.notificationDeliveries.findOne({provider:'resend',providerMessageId:emailId,status:{$in:[...terminal]}});
  if(matched)await db.notifications.updateOne({accountId:ctx.rootEmail,kind:'communication_failure',ref:'resend:'+emailId},
   {$setOnInsert:{id:ctx.uid('NT'),accountId:ctx.rootEmail,kind:'communication_failure',
    ref:'resend:'+emailId,read:false,createdAt:ctx.now(),
    message:'IPS email provider reported a permanent delivery exception. Review outgoing delivery '+matched.id+'.'}},{upsert:true});
 }
 return {matched:result.matchedCount>0,status};
}

export async function recordResendEvent(ctx,payload,eventId){
 const {db,rootEmail,now,uid}=ctx;
 const type=String(payload?.type||''),emailId=String(payload?.data?.email_id||'');
 const status=eventStates[type]||'';
 const row={id:eventId,provider:'resend',eventType:type.slice(0,100),
  emailId:emailId.slice(0,200),status,receivedAt:now()};
 let duplicate=false;
 try{await db.providerEvents.insertOne(row)}
 catch(err){
  if(err?.code!==11000)throw err;
  const prior=await db.providerEvents.findOne({id:eventId});
  if(!prior||prior.emailId!==row.emailId||prior.eventType!==row.eventType)
   throw Error('Conflicting signed provider event identity.');
  duplicate=true;
 }
 // A replay repairs a crash after the event insert but before projection.
 if(status&&emailId)await reconcileResendDelivery(db,emailId,ctx);
 return {accepted:true,duplicate};
}
