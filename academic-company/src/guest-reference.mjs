// Verified guest reference documents remain tied to the original enquiry.
// No new quotation, account, approval or commission is created by uploading.
import {validToken} from './security.mjs';
export const GUEST_REFERENCE_MAX=10;
export const guestReferenceStages=['received','clarify','scoped'];
export const guestReferenceEligibility=()=>({contactVerified:true,studentId:'',contactChannel:'email',status:{$in:guestReferenceStages}});
export const guestReferenceEligible=q=>!!q&&q.contactVerified===true&&q.studentId===''&&q.contactChannel==='email'&&guestReferenceStages.includes(q.status);
export const guestReferenceAccess=(ctx,reference,token)=>{
 if(!/^IPS-Q-[A-F0-9]{18}$/.test(reference)||!validToken(token))return null;
 return {id:reference,...guestReferenceEligibility(),
  guestReferenceHash:ctx.security.digest('academic-guest-reference:'+token),guestReferenceUntil:{$gt:ctx.now()}};
};
export const guestReferenceHistory=q=>Array.isArray(q?.guestReferenceHistory)?q.guestReferenceHistory:[];
export const guestReferenceIds=q=>guestReferenceHistory(q).map(x=>x.fileId);
export const guestReferenceVisible=(q,file)=>file.guestReference!==true||guestReferenceIds(q).includes(file.id);
export const guestReferenceReceipt=x=>({id:x.fileId,filename:x.filename,mime:x.mime,sha256:x.sha256,byteLength:x.byteLength,createdAt:x.at});
export const guestReferenceSummary=q=>({reference:q.id,expiresAt:q.guestReferenceUntil,files:guestReferenceHistory(q).map(guestReferenceReceipt),remaining:Math.max(0,GUEST_REFERENCE_MAX-guestReferenceHistory(q).length)});
