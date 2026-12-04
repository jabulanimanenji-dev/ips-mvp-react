/* Guided evidence for new workroom paths using only the fresh fictional job. */
const stage=(label,actor,run,witnesses)=>({label,actor,run,witnesses});
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('');
async function verifyBytes(path,sha,expected){
 const r=await fetch('/api'+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(16000)});
 if(!r.ok||r.headers.get('x-content-sha256')!==sha)throw Error('The exact authorized artifact is not available');
 const bytes=await r.arrayBuffer();
 if(await digest(bytes)!==sha||expected&&new TextDecoder().decode(bytes)!==expected)throw Error('Download bytes do not match the recorded artifact');
}
export function researchPrivacyStages(c){
 const path=()=>'/operations/'+encodeURIComponent(c.commissionId)+'/research-data';
 const filePath=()=>path()+'/'+encodeURIComponent(c.researchFile.id);
 const find=async()=>((await c.api(path())).files||[]).find(x=>x.id===c.researchFile.id);
 const extract='Fictional group totals only: twelve synthetic observations in one group and nine in a second group. No names, contact details, consent forms or re-identification key.';
 const exactForm=decision=>()=>[...document.querySelectorAll('form[data-form="research-access"]')].find(
  f=>f.elements.fileId?.value===c.researchFile.id&&f.elements.decision?.value===decision);
 return [
  stage('Student deposits a minimized fictional extract; it is private by default','Student / Researcher',async()=>{
   await c.go('student');await c.openCase();
   const filename='fictional-research-aggregate-'+crypto.randomUUID().slice(0,8)+'.txt';
   await c.submitForm(()=>document.querySelector('form[data-form="research-upload"]'),{researchMinimized:true,researchPermission:true},f=>{
    const transfer=new DataTransfer();transfer.items.add(new File([extract],filename,{type:'text/plain'}));
    f.elements.upload.files=transfer.files;
   },'private de-identified research material form');
   c.researchFile=await c.wait(async()=>((await c.api(path())).files||[]).find(x=>x.filename===filename&&x.shared===false));
   if(c.researchFile.sha256!==await digest(new TextEncoder().encode(extract)))throw Error('Stored research extract has different bytes');
  },['W19']),
  stage('Specialist cannot see the unshared extract; Student explicitly grants only this assignment','Specialist → Student',async()=>{
   await c.go('specialist');await c.openCase();
   if(await find())throw Error('Restricted research extract appeared before sharing');
   await c.expectDenied(filePath());
   await c.go('student');await c.openCase();
   await c.submitForm(exactForm('share'),{authorizeShare:true},undefined,'exact restricted extract sharing');
   await c.wait(async()=>{const f=await find();return f?.shared===true&&f.grantRevision===1});
  },['W19']),
  stage('Specialist verifies exact bytes; Student withdraws access and the original link is denied','Specialist → Student → Specialist',async()=>{
   await c.go('specialist');await c.openCase();
   await c.wait(async()=>(await find())?.sha256===c.researchFile.sha256);
   await verifyBytes(filePath(),c.researchFile.sha256,extract);
   await c.go('student');await c.openCase();
   await c.submitForm(exactForm('revoke'),{},undefined,'exact restricted extract access removal');
   await c.wait(async()=>{const f=await find();return f?.shared===false&&f.grantRevision===2});
   await c.go('specialist');await c.openCase();await c.expectDenied(filePath());
   if(await find())throw Error('Revoked research extract is still listed to the Specialist');
  },['W19'])
 ];
}
export function authorshipStages(c){
 const ticketPath=()=>'/support/'+encodeURIComponent(c.supportId);
 const casePath=()=>'/academic/commissions/'+encodeURIComponent(c.commissionId);
 const current=async()=> (await c.api(ticketPath())).ticket;
 const open=async()=>{await c.tab('support');await c.record(c.supportId,'support-open');};
 const outcome='Fictional Governance conclusion: the exact document was examined and preserved. Evidence is insufficient to determine the attribution concern. Preserve the authorized contributor records; no authorship or original file was changed.';
 return [
  stage('Student links an authorship concern to the exact released academic file','Student / Researcher',async()=>{
   await c.go('student');await c.openCase();
   const job=await c.case('completed'), file=job.releasedFileId;
   c.disputedRelease=(await c.api(casePath()+'/files')).files.find(f=>f.id===file);
   if(!c.disputedRelease?.sha256)throw Error('The exact original release must exist');
   await c.click('[data-action="support-context"][data-id="commission::'+c.commissionId+'::authorship_dispute::'+file+'"]');
   const subject='Fictional attribution concern '+crypto.randomUUID().slice(0,10);
   await c.submit('support',{subject,message:'Please assess the author attribution on this exact released document and preserve the original academic work.'});
   const t=await c.wait(async()=>(await c.api('/support')).tickets.find(t=>t.subject===subject&&t.supportContext?.fileId===file));
   if(t.independentReview?.category!=='authorship_dispute'||t.supportContext.filedFileSha256!==c.disputedRelease.sha256)
    throw Error('Authorship concern failed to bind exact document and independent review');
   c.supportId=t.id;
  },['D18']),
  stage('Original QA reviewer cannot inspect the investigation; Nyoro appoints Governance','Original QA Manager → Nyoro Root',async()=>{
   await c.go('manager-quality_assurance');await c.expectDenied(ticketPath(),404);
   await c.expectDenied(ticketPath()+'/review-document');
   await c.go('root');await open();
   const target='EMP-MANAGER-GOVERNANCE-2026';
   await c.submit('support-assign',{assigneeId:target,
    reason:'This fictional Governance manager has no role in the delivery or original Quality Assurance review.',conflictChecked:true});
   await c.wait(async()=>(await current()).assignedTo===target);
  },['D18']),
  stage('Governance verifies exact evidence and records a finding; Student reads it with the original intact','Governance Manager → Student',async()=>{
   await c.go('manager-governance');await open();
   await verifyBytes(ticketPath()+'/review-document',c.disputedRelease.sha256);
   await c.submit('support-review-resolve',{outcome,authorshipDisposition:'insufficient_evidence',artifactReviewed:true});
   await c.wait(async()=>{const t=await current();return t.status==='closed'&&t.reviewOutcomes.at(-1)?.authorshipDisposition==='insufficient_evidence'});
   await c.go('student');await open();
   const final=await current(), job=await c.case('completed');
   if(job.releasedFileId!==c.disputedRelease.id||job.paymentStatus!=='synthetic_test_only'||!final.replies.some(r=>r.message.includes(outcome)))
    throw Error('Original delivery or Student view of the written resolution changed unexpectedly');
  },['D18'])
 ];
}
