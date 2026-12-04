/* A capability-scoped synthetic mailbox for the fictional manual-start tour.
 * It never queries real mail, takes a destination from the caller, exposes
 * message bodies, or registers any usable path outside the existing review gate. */
import {randomBytes,timingSafeEqual} from 'node:crypto';
const rules=Object.freeze({
 guestconfirm:'Confirm your confidential IPS Academic Services quotation request',
 guestoffer:'IPS Academic Services — new private update',
 verify:'Confirm your IPS Academic Services email',
 recover:'Your private IPS password recovery',
 contactverify:'Confirm your written IPS Academic Services request'
});
const tourAddress=/^ips-tour-[a-f0-9]{32}@example\.invalid$/;
const makeKey=(security,email,expires)=>security.digest('ips-fictional-tour-mailbox:v1:'+email+':'+expires);
const sameKey=(a,b)=>/^[a-f0-9]{64}$/.test(a)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
function linkFor(message,origin,kind,mail,reference){
 for(const match of String(message.text||'').matchAll(/https?:\/\/[^\s]+/g)){
  let url;try{url=new URL(match[0])}catch{continue}
  if(url.origin!==origin||url.pathname!=='/'||url.search||url.username||url.password)continue;
  const h=new URLSearchParams(url.hash.slice(1));
  if(!/^[A-Za-z0-9_-]{43}$/.test(h.get(kind)||''))continue;
  if((kind.startsWith('guest')||kind==='contactverify')&&h.get('ref')!==reference)continue;
  if(kind!=='guestoffer'&&h.get('email')!==mail)continue;
  return url.hash;
 }
 return '';
}
export function registerTourMailbox(ctx,enabled){
 const {app,authorize,config,db,security,throttle,wrap}=ctx;
 const gate=(req,res)=>{
  if(!enabled)return res.status(404).json({error:'Fictional review operation unavailable.'});
  if(req.get('origin')!==config.origin)return res.status(403).json({error:'Use the isolated review workspace.'});
  return null;
 };
 app.post('/api/review/tour-mailbox',wrap(async(req,res)=>{
  if(gate(req,res))return;
  if(!authorize(req,res,['root']))return;
  if(await throttle.limited(req,'academic-fictional-mailbox-create',12))
   return res.status(429).json({error:'Too many fictional mailboxes in this review window.'});
  const email='ips-tour-'+randomBytes(16).toString('hex')+'@example.invalid',expires=Date.now()+45*60000;
  res.status(201).json({email,expires,key:makeKey(security,email,expires),fictionalOnly:true});
 }));
 app.post('/api/review/tour-mailbox/link',wrap(async(req,res)=>{
  if(gate(req,res))return;
  const {email='',expires,key='',kind='',reference='',previous=''}=req.body||{};
  if(typeof email!=='string'||!tourAddress.test(email)||typeof key!=='string'||
   !Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+45*60000||
   !sameKey(key,makeKey(security,email,expires)))
   return res.status(403).json({error:'This fictional mailbox is not available.'});
  if(typeof kind!=='string'||!Object.hasOwn(rules,kind)||
    (kind.startsWith('guest')?!/^IPS-Q-[A-F0-9]{18}$/.test(reference):kind==='contactverify'?!/^IPS-CONT-[A-F0-9]{18}$/.test(reference):reference!=='')||
    (previous!==''&&!/^MAIL-[A-F0-9]{18}$/.test(previous)))
   return res.status(400).json({error:'Choose an exact fictional message type and case reference.'});
  if(await throttle.limited(req,'academic-fictional-mailbox-read',180))
   return res.status(429).json({error:'Too many fictional mailbox requests.'});
  const messages=await db.outbox.find({to:email,synthetic:true,subject:rules[kind]})
   .sort({createdAt:-1,_id:-1}).limit(12).toArray();
  for(const m of messages){
   if(m.id===previous)break;
   const fragment=linkFor(m,config.origin,kind,email,reference);
   if(fragment)return res.json({id:m.id,fragment,fictionalOnly:true});
  }
  res.json({id:null,fragment:null,fictionalOnly:true});
 }));
}
