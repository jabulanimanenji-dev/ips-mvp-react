// Support may establish what is wrong without granting access to a private
// academic record, changing the accepted contract, or copying document bytes.
import crypto from 'node:crypto';
import {studentDocumentVisible,specialistDocumentVisible} from './case-lifecycle.mjs';
import {guestReferenceVisible} from './guest-reference.mjs';
import {artifactReview} from './support-review.mjs';
export const contextCategories=['assignment_access','document_download','quotation_delay','quotation_dispute','quality_dispute','authorship_dispute'];
// Current generated references and retained historical references both resolve
// through the same exact, ownership-bound database lookup. Never infer access
// from the shape of an ID or normalize its case.
const referencePattern={quote:/^IPS-Q-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/,commission:/^IPS-A-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/};
export function validAcademicReference(kind,reference){
 return typeof reference==='string'&&reference.length<=100&&Object.hasOwn(referencePattern,kind)&&referencePattern[kind].test(reference);
}
const validDocumentReference=fileId=>fileId.length<=100&&/^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+$/.test(fileId);
export function supportReferenceInput(category,input,role){
 const kind=String(input?.recordKind||''),reference=String(input?.recordReference||'').trim(),fileId=String(input?.documentReference||'').trim();
 const fraud=category==='suspected_fraud';
 if(fraud&&!kind&&!reference&&!fileId)return null;
 if(!fraud&&!contextCategories.includes(category))return null;
 if(!validAcademicReference(kind,reference)||!['student','specialist'].includes(role))return false;
 if(category==='assignment_access'&&(kind!=='commission'||role!=='specialist'))return false;
 if(['quotation_delay','quotation_dispute'].includes(category)&&(kind!=='quote'||role!=='student'))return false;
 if(kind==='quote'&&role!=='student')return false;
 if(artifactReview(category)&&kind!=='commission')return false;
 if(category==='authorship_dispute'&&role!=='student')return false;
 if(((category==='document_download'||artifactReview(category))||fraud&&fileId)&&!validDocumentReference(fileId))return false;
 return {kind,reference,...((category==='document_download'||artifactReview(category))||fraud&&fileId?{fileId}:{})};
}
export async function linkedRecord(db,context,owner){
 if(context.kind==='quote')return owner.role==='student'?db.quotes.findOne({id:context.reference,studentId:owner.id,status:{$ne:'awaiting_contact_verification'}}):null;
 if(owner.role==='student')return db.projects.findOne({id:context.reference,studentId:owner.id});
 if(owner.role==='specialist')return db.projects.findOne({id:context.reference,$or:[{specialistId:owner.id},
  {assignmentHistory:{$elemMatch:{specialistId:owner.id,decision:'accepted'}}},
  {'assignmentReplacementHistory.fromSpecialistId':owner.id}]});
 return null;
}
export async function establishSupportContext(db,category,input,owner){
 const context=supportReferenceInput(category,input,owner.role);
 if(!context)return context;
 const record=await linkedRecord(db,context,owner);
 if(!record)return false;
 if(category==='suspected_fraud'){
  if(owner.role==='specialist'&&record.specialistId!==owner.id)return false;
  // Capture the actual accountable record at filing, not an arbitrary supplied
  // assertion. Only the reporting account's own record and accessible document
  // may enter this limited confidential evidence snapshot.
  const snapshot=context.kind==='quote'?{status:record.status,offerVersion:record.offerVersion??0,scopeRevision:record.scopeRevision??0,
   ...(record.priceMinor!==undefined?{priceMinor:record.priceMinor,currency:record.currency||'PLN',deliverables:record.deliverables||'',terms:record.terms||''}:{})}:
   {status:record.status,assignmentVersion:record.assignmentVersion??0,revisionCount:record.revisionCount??0,releasedFileId:record.releasedFileId||''};
  let evidenceFile;
  if(context.fileId){
   const f=context.kind==='quote'?await db.quoteFiles.findOne({id:context.fileId,quoteId:record.id,audience:'student'}):
    await db.files.findOne({id:context.fileId,commissionId:record.id});
   if(!f||!(context.kind==='quote'?guestReferenceVisible(record,f):owner.role==='student'?studentDocumentVisible(record,f):specialistDocumentVisible(record,f,owner.id)))return false;
   evidenceFile={id:f.id,sha256:f.sha256||'',byteLength:f.byteLength??null,createdAt:f.createdAt};
  }
  return {...context,filedRecord:snapshot,...(evidenceFile?{evidenceFile}:{})};
 }
 if(artifactReview(category)){
  const file=await db.files.findOne({id:context.fileId,commissionId:record.id});
  if(!file||!file.sha256)return false;
  if(owner.role==='specialist'){
   // An assigned Specialist may contest a real recorded judgment only on their
   // own submitted artifact, never a private draft from a different assignment.
   if(record.specialistId!==owner.id||file.specialistId!==owner.id||!specialistDocumentVisible(record,file,owner.id))return false;
   const judgment=await originalReturnedJudgment(db,record,file);
   if(!judgment)return false;
   return {...context,disputeMode:'qa_judgment',filedFileSha256:file.sha256,filedRevision:file.revision??0,
    filedQaReviewer:judgment.reviewerId,filedJudgment:{decision:'return_for_correction',note:judgment.note,at:judgment.at,findings:judgment.findings||[]}};
  }
  if(![record.releasedFileId,...(record.releasedFileHistory||[])].filter(Boolean).includes(context.fileId)||!studentDocumentVisible(record,file))return false;
  return {...context,filedFileSha256:file.sha256,filedRevision:file.revision??0,filedQaReviewer:record.qaReviewer||''};
 }
 return {...context,...(context.kind==='quote'?{filedOfferVersion:record.offerVersion??0,filedScopeRevision:record.scopeRevision??0}:{})};
}
async function originalReturnedJudgment(db,record,file){
 const history=(record.qaReviewHistory||[]).find(r=>r.fileId===file.id&&r.sha256===file.sha256&&r.decision==='return_for_correction'&&r.specialistId===file.specialistId);
 if(history)return history;
 const audit=await db.audit.findOne({ref:record.id,action:'academic_qa_return_for_correction','details.reviewedFileId':file.id,'details.sha256':file.sha256});
 return audit?{reviewerId:audit.actorId,note:audit.details.note||'',at:audit.at,findings:audit.details.findings||[]}:null;
}
export async function disputedQualityArtifact(db,t,record){
 const c=t.supportContext;
 if(!record||record.id!==c.reference)return null;
 const file=await db.files.findOne({id:c.fileId,commissionId:record.id,sha256:c.filedFileSha256});
 if(!file)return null;
 if(c.disputeMode==='qa_judgment'){
  if(t.ownerRole!=='specialist'||file.specialistId!==t.ownerId)return null;
  const judgment=await originalReturnedJudgment(db,record,file);
  if(!judgment||judgment.reviewerId!==c.filedQaReviewer)return null;
  return file;
 }
 if(t.ownerRole!=='student'||record.studentId!==t.ownerId)return null;
 // A dispute filed before a recall retains the exact digest-bound evidence for
 // the independent review. This does not restore Student file access, and a
 // new dispute cannot link a recalled file (establishSupportContext above).
 const recalled=(record.deliveryRecallHistory||[]).some(r=>r.fileId===c.fileId&&r.sha256===c.filedFileSha256);
 return recalled||studentDocumentVisible(record,file)?file:null;
}
const result=(code,summary,extra={})=>({code,summary,...extra});
export async function checkStoredDocument(bucket,file){
 if(!/^[a-f0-9]{64}$/i.test(file.sha256||''))return 'integrity_not_recorded';
 let bytes=0;
 const hash=crypto.createHash('sha256');
 try{
  if(file.blobId){
   const reader=bucket.openDownloadStream(file.blobId);
   const timer=setTimeout(()=>reader.destroy(Error('Private document verification timed out')),15000);
   try{for await(const chunk of reader){bytes+=chunk.length;if(bytes>20*1024*1024){reader.destroy();return 'integrity_mismatch'}hash.update(chunk)}}
   finally{clearTimeout(timer)}
  }else if(file.fileData){
   const data=Buffer.isBuffer(file.fileData)?file.fileData:Buffer.from(file.fileData.buffer||file.fileData);
   bytes=data.length;if(bytes>20*1024*1024)return 'integrity_mismatch';hash.update(data);
  }else return 'storage_unavailable';
  if(bytes<12||(Number.isSafeInteger(file.byteLength)&&bytes!==file.byteLength)||hash.digest('hex')!==file.sha256.toLowerCase())return 'integrity_mismatch';
  return 'verified';
 }catch{return 'storage_unavailable'}
}
export async function diagnoseSupport(ctx,t){
 const c=t.supportContext;
 if(!c)return result('no_linked_record','This is a general support conversation. No private academic record is linked.');
 const owner=await ctx.db.accounts.findOne({id:t.ownerId},{projection:{id:1,role:1,verified:1,status:1}});
 if(!owner||owner.verified!==true||owner.status!=='active')return result('account_access_unavailable','The account is not currently eligible for ordinary workspace access. Authorized identity support must review the account; no access has been granted.');
 const record=await linkedRecord(ctx.db,c,owner);
 if(!record)return result('record_access_unavailable','The linked record is not available to the reporting account. Verify the reference with IPS without disclosing another account’s information.');
 if(t.category==='assignment_access'){
  return record.specialistId===owner.id?result('assignment_access_confirmed','The reporting Specialist remains the assigned account and may open the academic job. Sign in with that verified account and reopen Assignments & files; if the issue persists IPS must investigate the actual session.'):
   result('assignment_no_longer_current','The recorded historical participation does not confer current assignment access. IPS Academic Delivery must review the recorded assignment history; no access was restored.');
 }
 if(t.category==='suspected_fraud')return result('fraud_record_preserved','The authorized original record snapshot and any accessible document reference were preserved with the written allegation. Governance must independently determine the facts; no misconduct is presumed.');
 if(artifactReview(t.category)){
  if(c.disputeMode==='qa_judgment'&&record.specialistId!==owner.id)
   return result('assignment_no_longer_current','The recorded QA dispute remains with the independent reviewer. Historical participation does not restore access to the current assignment.');
  const file=await disputedQualityArtifact(ctx.db,t,record);
  if(!file)return result('quality_evidence_unavailable','The exact disputed document cannot currently be verified. Independent QA must recover the original evidence before deciding.');
  if(t.category==='authorship_dispute')return result('authorship_dispute_routed',
   'The exact released document is preserved for an independent Governance investigation. No finding, attribution change, or change to the academic work has occurred.',{fileId:c.fileId,revision:c.filedRevision});
  if(c.disputeMode==='qa_judgment')return result('qa_judgment_dispute_routed','The original QA judgment and exact submitted document are preserved for independent Quality Assurance review. No release, finding reversal or contractual change has occurred.',{fileId:c.fileId,revision:c.filedRevision});
  return result('quality_dispute_routed','The exact previously released artifact and its recorded digest are retained for independent Quality Assurance review. No academic verdict, release, revision entitlement or contractual change is implied.',{fileId:c.fileId,revision:c.filedRevision});
 }
 if(t.category==='document_download'){
  let file=null;
  if(c.kind==='quote'){
   const candidate=await ctx.db.quoteFiles.findOne({id:c.fileId,quoteId:record.id,audience:'student'});
   if(candidate&&guestReferenceVisible(record,candidate))file=candidate;
  }else{
   const candidate=await ctx.db.files.findOne({id:c.fileId,commissionId:record.id});
   if(candidate&&(owner.role==='student'?studentDocumentVisible(record,candidate):specialistDocumentVisible(record,candidate,owner.id)))file=candidate;
  }
  if(!file)return result('document_access_unavailable','This document reference is not available to the reporting account. IPS will not disclose or release unauthorized files.');
  const storage=await checkStoredDocument(ctx.documentBucket,file);
  if(storage==='verified')return result('document_download_ready','The reporting account has document access and the stored bytes match the recorded SHA-256. Retry the original private download after signing in; if it still fails, report the actual browser error.');
  if(storage==='integrity_mismatch')return result('document_integrity_mismatch','The private document bytes do not match the recorded integrity information. IPS must investigate or recover the authorized original; no replacement was invented or released.');
  if(storage==='storage_unavailable')return result('document_storage_unavailable','The private storage read could not be completed. IPS must reconcile or recover the authorized document before claiming the download is fixed.');
  return result('document_integrity_unconfirmed','The historic document has no usable integrity record. IPS must verify the authorized original before declaring it recovered.');
 }
 const version=record.offerVersion??0,scopeRevision=record.scopeRevision??0;
 if(t.category==='quotation_delay'){
  if(record.status==='received'){
   const since=record.scopeReviewRequestedAt||record.createdAt,age=ctx.now().getTime()-new Date(since).getTime();
   return result(age>=600000?'quotation_review_overdue':'quotation_awaiting_review',
    age>=600000?'The linked enquiry remains in the academic review queue beyond the existing ten-minute escalation threshold. Client Relations must follow up.':'The linked enquiry awaits academic scope review. No automatic approval or written offer has been created.',
    {quoteStatus:record.status,offerVersion:version,scopeRevision});
  }
  if(record.status==='clarify')return result('quotation_awaiting_clarification','IPS requested clarification on the original academic scope. Open the linked quotation and review the written request.',{quoteStatus:record.status,offerVersion:version,scopeRevision});
  return result('quotation_progressed','The original enquiry has moved beyond initial review. Inspect the current written quotation or correspondence.',{quoteStatus:record.status,offerVersion:version,scopeRevision});
 }
 return result(version!==c.filedOfferVersion||scopeRevision!==c.filedScopeRevision?'quotation_version_changed':'quotation_version_confirmed',
  version!==c.filedOfferVersion||scopeRevision!==c.filedScopeRevision?'The linked quotation changed since this dispute was opened. Review both the filed and current versions through authorized quotation controls.':'The linked written quotation version is unchanged. The accountable quotation reviewer must examine the disputed terms; the support process does not alter them.',
  {quoteStatus:record.status,offerVersion:version,scopeRevision});
}
