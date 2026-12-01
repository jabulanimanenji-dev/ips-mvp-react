import assert from 'node:assert/strict';
import {currentDeliveryAuthority,canInspectDelivery,canRetryDelivery,guestOfferDeliveryGeneration} from '../src/communication-consent.mjs';
const actor={id:'STU',email:'synthetic@example.org',verified:true,status:'active',role:'student',contactPreference:'email',telegramChatId:123,telegramGeneration:'GEN',telegramVerifiedAt:new Date(),telegramConnectionStatus:'confirmed'};
const matches=(x,q)=>!!x&&Object.entries(q).every(([k,v])=>v&&typeof v==='object'&&'$in' in v?v.$in.includes(x[k]):v&&typeof v==='object'&&'$exists' in v?(Object.hasOwn(x,k)===v.$exists):x[k]===v);
let suppressed=false,quote=null,contact=null;
// A deterministic dependency double: the real security module supplies the HMAC.
const ctx={rootEmail:'root@example.org',config:{sandbox:true},now:()=>new Date(),
 security:{digest:value=>'synthetic-generation:'+value},db:{
 notificationDeliveries:{findOne:async()=>suppressed?{id:'BLOCK'}:null},
 accounts:{findOne:async q=>matches(actor,q)?actor:null},
 quotes:{findOne:async q=>matches(quote,q)?quote:null},
 publicContacts:{findOne:async q=>contact}
}};
let n=0;
const check=async(job,want)=>{assert.equal(await currentDeliveryAuthority(ctx,job),want);n++};
const mail={accountId:actor.id,to:actor.email,channel:'email'};
await check(mail,true);actor.contactPreference='workspace';await check(mail,false);
quote={id:'Q',studentId:actor.id,contactChannel:'email'};await check({...mail,quoteId:'Q'},true);
quote.contactChannel='workspace';await check({...mail,quoteId:'Q'},false);
actor.contactPreference='email';await check({...mail,to:'other@example.org'},false);
suppressed=true;await check(mail,false);suppressed=false;
const telegram={accountId:actor.id,channel:'telegram',chatId:123,telegramGeneration:'GEN'};
await check(telegram,false);actor.contactPreference='telegram';await check(telegram,true);
await check({...telegram,telegramGeneration:'OLD'},false);
actor.contactPreference='workspace';await check({...telegram,telegramMessageId:'REPLY'},true);
await check({accountId:'',to:'guest@example.org'},false);
quote={id:'GUEST',studentId:'',contactChannel:'email',contactEmail:'guest@example.org',contactVerified:true,
 status:'offered',scopeDecision:'approved',expires:new Date(Date.now()+86400000).toISOString().slice(0,10),
 offerVersion:2,guestOfferVersion:2,guestOfferNonce:'A'.repeat(43),guestOfferUntil:new Date(Date.now()+60000)};
const guest={accountId:'',to:quote.contactEmail,quoteId:quote.id,channel:'email'};
const offer={...guest,guestNoticeType:'offer_link',guestOfferVersion:2,
 guestOfferGeneration:guestOfferDeliveryGeneration(quote,ctx.security)};
await check(offer,true);
await check({...offer,guestOfferVersion:1},false);
await check({...offer,guestOfferVersion:0},false);
await check({...offer,guestOfferGeneration:undefined},false);
await check(guest,false);
await check({...guest,guestNoticeType:'enquiry_update'},true);
await check({...offer,guestNoticeType:'enquiry_update'},false);
quote.guestOfferNonce='B'.repeat(43);await check(offer,false);
const renewed={...offer,guestOfferGeneration:guestOfferDeliveryGeneration(quote,ctx.security)};
await check(renewed,true);
quote.guestOfferVersion=1;await check(renewed,false);quote.guestOfferVersion=2;
quote.guestOfferUntil=new Date(0);await check(renewed,false);quote.guestOfferUntil=new Date(Date.now()+60000);
const expiry=quote.expires;quote.expires='2000-01-01';await check(renewed,false);quote.expires=expiry;
quote.scopeDecision='clarification';await check(renewed,false);quote.scopeDecision='approved';
quote.status='declined';await check(renewed,false);quote.status='offered';
quote.studentId='CLAIMED';await check(renewed,false);quote.studentId='';
quote.contactVerified=false;await check(renewed,false);quote.contactVerified=true;
quote.contactEmail='different@example.org';await check(renewed,false);quote.contactEmail=guest.to;
quote.guestOfferNonce='invalid';await check(renewed,false);
quote.guestOfferNonce='B'.repeat(43);await check(renewed,true);
await check({...mail,retryProhibited:true},false);
assert.equal(canInspectDelivery({role:'staff',department:'communications'}),true);
assert.equal(canRetryDelivery({role:'staff',department:'communications'}),false);
assert.equal(canRetryDelivery({role:'manager',department:'communications'}),true);
assert.equal(canInspectDelivery({role:'manager',department:'finance'}),false);n+=4;
console.log('IPS_COMMUNICATION_CONSENT_GREEN '+n+' authority cases');
