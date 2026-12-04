/* IPS Academic Services - a single fictional case follows real business routes.
 * Payment commissioning is always explicitly synthetic, never a transaction.
 */
export function createTourStages(c) {
 const stage=(label,actor,fn)=>({label,actor,run:fn});
 const feedback='IPS ACADEMIC SERVICES FICTIONAL REVIEW FILE. This actual uploaded document contains editorial comments on a student-owned research literature review. Verify references against the original publications; improve clarity without ghostwriting or fabricated sources.';
 return [
 stage('Student submits one actual academic enquiry','Student',async()=>{
  await c.go('student');
  await c.click('[data-nav="quote"]');
  c.subject='[IPS-TOUR] Editorial research '+crypto.randomUUID().slice(0,12).toUpperCase();
  await c.submit('student-quote',{
   serviceId:'academic-editing',academicLevel:'Undergraduate',
   subject:c.subject,deadline:c.date(45),
   requirements:'Review my independently authored literature review for language clarity, citation consistency and permitted editorial feedback while preserving my authorship.',
   institutionGuidance:'Preserve all source references; do not fabricate results.',
   contactChannel:'workspace',integrityAcknowledged:true
  });
  const q=await c.wait(async()=>{
   const all=await c.api('/academic/quotes');
   return all.quotes.find(x=>x.subject===c.subject&&x.status==='received');
  });
  c.quoteId=q.id;
 }),
 stage('Client Relations reviews that exact enquiry','Client Relations Manager',async()=>{
  await c.go('manager');await c.openQuote();
  await c.submit('scope',{decision:'approved',
   note:'Legitimate editorial support for independently authored student research, with academic integrity safeguards.'});
  await c.quote('scoped');
 }),
 stage('Client Relations issues a reviewed written quotation','Client Relations Manager',async()=>{
  await c.wait(()=>document.querySelector('form[data-form="offer"]'));
  await c.submit('offer',{pricePLN:'185',
   deliverables:'Editorial feedback, citation-format guidance and one documented revision cycle.',
   terms:'The Student remains the original author, references must be authentic, and no fabricated academic evidence is permitted.'});
  await c.quote('offered');
 }),
 stage('Student accepts; real payment remains unavailable','Student',async()=>{
  await c.go('student');await c.openQuote();
  await c.wait(()=>document.querySelector('.case-summary')?.textContent.includes('Quotation version:'));
  await c.click('button[data-action="quote-accept"][data-id="'+c.quoteId+'"]');await c.quote('accepted');
  const p=await c.wait(async()=>{
   const list=await c.api('/academic/commissions');
   return list.commissions.find(x=>x.quoteId===c.quoteId&&
    x.status==='awaiting_payment_integration');
  });
  c.commissionId=p.id;
  if(p.paymentStatus!=='not_collected')throw Error('Incorrectly represented real payment');
 }),
 stage('Nyoro advances only a FICTIONAL test commissioning gate','Nyoro Root',async()=>{
  await c.go('root');await c.openCase();
  await c.click('button[data-action="tour-fictional-commission"]');
  const p=await c.case('ready_for_assignment');
  if(p.paymentStatus!=='synthetic_test_only'||!p.fictionalTourOnly)
   throw Error('Fictional-only commissioning not proven');
 }),
 stage('Academic Delivery offers the same job and written Specialist fee','Nyoro Root',async()=>{
  await c.wait(()=>document.querySelector('form[data-form="assignment-offer"]'));
  await c.submit('assignment-offer',{
   specialistId:'SPC-DEMO-2026',feePLN:'95',
   terms:'Permitted research editing with original author retained, deadline and one correction cycle. No payments processed in evaluation.'});
  const offered=await c.case('awaiting_specialist_acceptance');
  if(offered.assignmentOffer?.specialistId!=='SPC-DEMO-2026'||offered.assignmentOffer?.version!==offered.assignmentVersion)
   throw Error('Root issued an offer to an unexpected Specialist or version');
  c.offerVersion=offered.assignmentVersion;
 }),
 stage('Specialist voluntarily accepts the actual scope and fee','Specialist',async()=>{
  await c.go('specialist');
  if(c.accountId!=='SPC-DEMO-2026')throw Error('Wrong Specialist session');
  const list=await c.api('/academic/assignment-offers');
  const visible=list.offers.find(x=>x.id===c.commissionId);
  if(!visible||visible.offerVersion!==c.offerVersion)throw Error('Exact persisted offer absent from Specialist API; no acceptance attempted');
  await c.tab('commissions');
  await c.submitForm(()=>[...document.querySelectorAll('form[data-form="assignment-decision"]')]
   .find(x=>x.querySelector('[name="commissionId"]')?.value===c.commissionId&&
    Number(x.querySelector('[name="offerVersion"]')?.value)===c.offerVersion),
   {decision:'accept'},undefined,'exact Specialist assignment '+c.commissionId+' version '+c.offerVersion);
  const p=await c.case('specialist_assigned');
  if(p.specialistId!=='SPC-DEMO-2026')throw Error('Wrong specialist was assigned');
 }),
 stage('Specialist uploads a real private file for quality review','Specialist',async()=>{
  await c.openCase();
  await c.attach('ips-tour-original-feedback.txt',feedback);
  await c.case('qa_pending');
 }),
 stage('Independent QA Manager claims this exact case','Quality Assurance Manager',async()=>{
  await c.go('manager-quality_assurance');await c.tab('queues');
  const resolve=()=>[...document.querySelectorAll('.inbox-row')]
   .find(x=>x.textContent.includes(c.commissionId)
    &&x.querySelector('button[data-action="queue-claim"]'))
   ?.querySelector('button[data-action="queue-claim"]');
  const b=await c.wait(resolve);b.scrollIntoView({block:'center'});
  await c.clickNode(resolve,'QA claim '+c.commissionId);
  const p=await c.case('qa_pending');
  if(p.qaOwnerId!=='EMP-MANAGER-QUALITY_ASSURANCE-2026')
   throw Error('Quality Assurance owner mismatch');
 }),
 stage('QA authorizes release; Student receives actual file bytes','Quality Assurance Manager → Student',async()=>{
  await c.openCase('quality');
  await c.submit('quality',{decision:'approve',
   note:'Independent fictional QA: editorial comments preserve student authorship and require source verification.'});
  await c.case('client_delivery');
  await c.go('student');await c.openCase();await c.fileVisible();
 }),
 stage('Student requests a revision of the same delivered job','Student',async()=>{
  await c.wait(()=>document.querySelector('form[data-form="student-decision"]'));
  await c.submit('student-decision',{decision:'request_revision',
   note:'Please expand the source-verification guidance and identify which paragraphs require a clearer explanation.'});
  await c.case('student_revision_requested');
 }),
 stage('Specialist submits a corrected, different private file','Specialist',async()=>{
  await c.go('specialist');await c.openCase();
  await c.attach('ips-tour-corrected-feedback.txt',feedback+
   ' REVISION TWO. The author should check each original citation and clarify the review methods section.');
  await c.case('qa_pending');
 }),
 stage('Independent QA checks and releases the revised document','Quality Assurance Manager',async()=>{
  await c.go('manager-quality_assurance');await c.openCase('quality');
  await c.submit('quality',{decision:'approve',
   note:'Second independent fictional QA review verifies corrected editorial comments, provenance and citation-integrity guidance.'});
  await c.case('client_delivery');
 }),
 stage('Student downloads and accepts the corrected work','Student',async()=>{
  await c.go('student');await c.openCase();await c.fileVisible();
  await c.submit('student-decision',{decision:'accept',note:''});
  const p=await c.case('completed');
  if(p.quoteId!==c.quoteId||p.revisionCount!==1||p.paymentStatus!=='synthetic_test_only')
   throw Error('Quote, revision or synthetic-payment lineage is invalid');
 }),
 stage('Nyoro verifies the completed company case in Root','Nyoro Root',async()=>{
  await c.go('root');await c.tab('commissions');
  const p=await c.case('completed');
  if(p.quoteId!==c.quoteId||p.studentId!=='STU-DEMO-2026')
   throw Error('Final academic case was not persisted correctly');
  await c.record(c.commissionId,'commission-open');
  await c.wait(()=>document.querySelector('form[data-form="commission-message"]'));
 })
 ];
}
