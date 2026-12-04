/* Owner-launched evidence chapters. Each business write happens through the real
 * review UI, on a fresh fictional case or ticket. No live provider calls. */
import {guestIntake,specialistIntake} from './academic-tour-intake.js';
import {accountSecurityStages} from './academic-tour-account-security.js';
import {incidentStages} from './academic-tour-incidents.js';
import {financeStages} from './academic-tour-finance.js';
import {createTourStages} from './academic-tour-stages.js';
import {researchPrivacyStages,authorshipStages} from './academic-tour-case-evidence.js';

const stage=(label,actor,run,witnesses=[])=>({label,actor,run,witnesses});
const begin='A fictional editorial note on citation checking, clarity and proper attribution. The Student remains the original author. ';
export const chapters=Object.freeze([
 {id:'connected',label:'1 · Full academic job',summary:'One job from Student enquiry through delivery, with restricted research sharing and independent authorship review.'},
 {id:'corrections',label:'2 · Document mistakes & recovery',summary:'A new job: withdraw a bad draft, recall a wrong release, deny stale access, re-release and close.'},
 {id:'support',label:'3 · Support & independent complaint',summary:'One Student request through an actual overdue alert, accountable Staff reply, reopening and independent Governance review.'},
 {id:'accounts',label:'4 · Student & Specialist workspaces',summary:'Open each real authenticated workspace and verify its available inbox, jobs, files, records, support and privacy pages.'},
 {id:'administration',label:'5 · Root, Managers & Staff',summary:'Open Nyoro and the department roles, including the receiving Finance manager; verify loaded queues, company reports and role boundaries.'},
 {id:'privacy',label:'6 · Privacy request & retention review',summary:'Student requests access and retention review. Governance previews a precise authored record and places a review hold. No records are closed or deleted.'},
 {id:'workforce',label:'7 · Department transfer & role changes',summary:'Root governs a new fictional employee through suspension, transfer, promotion, reactivation and audited closure.'},
 {id:'guest',label:'8 · Guest enquiry, document & offer',summary:'No account required: verify a fictional enquiry, attach supporting work, review and revise an offer, then close without payment.'},
 {id:'onboarding',label:'9 · Specialist application & recovery',summary:'Apply and sign the agreement, verify email, recover pending access and clear an independent evidence hold, approve and rehearse a retained departure.'},
 {id:'finance',label:'10 · Billing concerns & Specialist work',summary:'Work records, accountable Finance handover and written billing decisions without payments, receipts or payouts.'},
 {id:'incidents',label:'11 · Confidential security incidents',summary:'Four fictional reports through independent Governance review, limited case communications and a referred notification decision. No external notice is sent.'},
 {id:'account-security',label:'12 · Account security & recovery',summary:'A signed-out report goes through verified confidential Governance review. A new fictional Student resets their password and the used link is denied.'}
]);

function corrections(c){
 const core=createTourStages(c);
 const casePath=()=>'/academic/commissions/'+encodeURIComponent(c.commissionId);
 const filePath=id=>'/academic/files/'+encodeURIComponent(id);
 const finishQA=async(note)=>{
  await c.go('manager-quality_assurance');await c.openCase('quality');
  await c.submit('quality',{decision:'approve',note});await c.case('client_delivery');
 };
 return [
  ...core.slice(0,8),
  stage('Specialist withdraws the exact mistaken pending draft','Specialist',async()=>{
   const before=await c.case('qa_pending');c.withdrawnDraft=before.pendingFileId;
   if(!c.withdrawnDraft)throw Error('Missing pending draft identity');
   await c.click('details:has(form[data-form="withdraw-draft"]) > summary');
   await c.submit('withdraw-draft',{confirmed:true,reason:'Fictional correction: this exact pending file was uploaded by mistake.'});
   const after=await c.case('correction_requested');
   if(after.pendingFileId||after.revisionCount!==before.revisionCount)throw Error('Draft withdrawal did not preserve the agreed revision allowance');
   await c.go('student');await c.expectDenied(filePath(c.withdrawnDraft));
  },['W07']),
  stage('Specialist submits different private bytes for independent review','Specialist',async()=>{
   await c.go('specialist');await c.openCase();
   await c.attach('ips-tour-replacement-draft.txt',begin+'This replaces the withdrawn draft before QA.');
   const now=await c.case('qa_pending');if(!now.pendingFileId||now.pendingFileId===c.withdrawnDraft)throw Error('Replacement draft was not independently stored');
  },['W07']),
  ...core.slice(8,10),
  stage('Nyoro recalls an active wrong release; Student download is revoked','Nyoro Root → Student',async()=>{
   const before=await c.case('client_delivery');c.recalledFile=before.releasedFileId;
   if(!c.recalledFile||c.recalledFile!==c.releasedFiles.at(-1))throw Error('Recall must reference the confirmed downloaded artifact');
   await c.go('root');await c.openCase();
   await c.click('details:has(form[data-form="recall-delivery"]) > summary');
   await c.submit('recall-delivery',{confirmed:true,reason:'Fictional quality incident: recall the wrong release and obtain fresh QA.'});
   const after=await c.case('correction_requested');
   if(after.releasedFileId||after.revisionCount!==before.revisionCount||after.paymentStatus!==before.paymentStatus)
    throw Error('Recall did not remove the exact release and preserve contract state');
   await c.go('student');await c.openCase();
   await c.wait(()=>[...document.querySelectorAll('h2,h3')].some(h=>h.textContent.includes('A delivery is being corrected')));
   await c.expectDenied(filePath(c.recalledFile));
   const d=await c.api(casePath()+'/files');if(d.files.some(f=>f.id===c.recalledFile))throw Error('Recalled file still appears in Student records');
  },['D05']),
  stage('Specialist replaces the recalled file; QA and Student verify new bytes','Specialist → QA Manager → Student',async()=>{
   await c.go('specialist');await c.openCase();
   await c.attach('ips-tour-replacement-release.txt',begin+'This independently reviewed release replaces the recalled incorrect file.');
   const p=await c.case('qa_pending');if(!p.pendingFileId||p.pendingFileId===c.recalledFile)throw Error('Recalled bytes reused as replacement');
   await finishQA('Independent fictional QA verified the new correct deliverable and confirmed the original release remains withdrawn.');
   await c.go('student');await c.openCase();await c.fileVisible();await c.expectDenied(filePath(c.recalledFile));
  },['D05']),
  ...core.slice(10)
 ];
}

function support(c){
 const byId=()=>'/support/'+encodeURIComponent(c.supportId);
 const ticket=async(check,label)=>c.wait(async()=>{const t=(await c.api(byId())).ticket;return t?.id===c.supportId&&check(t)?t:false},20000,label);
 const open=async()=>{
  await c.tab('support');await c.record(c.supportId,'support-open');
  await c.wait(()=>[...document.querySelectorAll('h2,h3')].some(h=>h.textContent.includes(c.supportId)),20000,'exact support conversation '+c.supportId);
 };
 const searchWorklist=async value=>{
  await c.beforeAction();
  const field=await c.wait(()=>document.querySelector('input[data-work-search]'));
  field.focus();field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));
 };
 const answered='Fictional IPS response: the private workspace preserves written academic support and all corresponding records.';
 const outcome='Fictional independent review: the original written record and responses were inspected. No misconduct finding is asserted; the verified owner can ask for further support.';
 return [
  stage('Student opens a new private support request','Student',async()=>{
   await c.go('student');await c.tab('support');c.supportSubject='[IPS TOUR] Written assistance '+crypto.randomUUID().slice(0,12);
   await c.submit('support',{category:'academic_service',subject:c.supportSubject,message:'Fictional Student requests help locating the academic workroom before reviewing the case.'});
   const t=await c.wait(async()=>(await c.api('/support')).tickets.find(v=>v.subject===c.supportSubject&&v.ownerId===c.accountId&&v.status==='open'));
   c.supportId=t.id;
  }),
  stage('Nyoro simulates elapsed time; the real worker escalates the same ticket to an accountable queue','Nyoro Root → unrelated Governance',async()=>{
   await c.go('root');
   const aged=await c.api('/review/support-clock',{ticketId:c.supportId,confirmFictionalWait:true});
   if(!aged.fictionalOnly||!aged.simulatedWaiting||aged.ticketId!==c.supportId)throw Error('Fictional support clock did not preserve the exact ticket');
   const alert=await c.wait(async()=>(await c.api('/administration/queues')).queues.flatMap(q=>q.items)
    .find(x=>x.type==='support_alert'&&x.supportCaseId===c.supportId),26000,'actual overdue worker escalation');
   await c.tab('queues');await searchWorklist(alert.id);
   const button=()=>[...document.querySelectorAll('.inbox-row:not([hidden])')].find(x=>x.textContent.includes(alert.id))
    ?.querySelector('[data-action="queue-support"][data-id="'+c.supportId+'"]');
   await c.clickNode(button,'same overdue support case');
   await ticket(t=>t.status==='open'&&t.id===c.supportId,'Root opened the original case from the alert');
   await c.tab('notifications');
   await c.click('button[data-action="notification-read"][data-id="'+alert.id+'"]');
   await c.wait(async()=>(await c.api('/notifications')).notifications.find(n=>n.id===alert.id)?.read===true);
   await c.go('manager-governance');await c.expectDenied(byId(),404);
   if((await c.api('/administration/queues')).queues.flatMap(q=>q.items).some(x=>x.id===alert.id||x.id===c.supportId))
    throw Error('Unrelated Governance received the ordinary support reference');
  },['U14']),
  stage('Client Relations Staff opens the overdue ticket, replies and assumes responsibility','Client Relations Staff',async()=>{
   await c.go('staff');await c.tab('queues');await searchWorklist(c.supportId);
   const row=await c.wait(()=>[...document.querySelectorAll('.inbox-row:not([hidden])')].find(x=>x.textContent.includes(c.supportId)&&x.textContent.includes('Unresolved support case requires review.')));
   if(!row.querySelector('button[data-action="queue-support"]'))throw Error('Overdue ticket did not offer the actual support workroom');
   await c.click('button[data-action="queue-support"][data-id="'+c.supportId+'"]');
   await c.submit('support-reply',{message:answered});
   await ticket(t=>t.assignedTo===c.accountId&&t.replies.some(r=>r.message===answered),'first reply and ownership');
   c.priorSupportStaff=c.accountId;
   await c.click('button[data-action="support-close"][data-id="'+c.supportId+'"]');
   await ticket(t=>t.status==='closed','ordinary support closure');
  },['U14']),
  stage('Student reads the reply and reopens the same record','Student',async()=>{
   await c.go('student');await open();
   await ticket(t=>t.status==='closed'&&t.replies.some(r=>r.message===answered),'closed case with original reply');
   await c.submit('support-reopen',{reason:'Fictional follow-up: I still need the same request reviewed and do not want a duplicate case.'});
   await ticket(t=>t.status==='open'&&t.replies.some(r=>r.message.startsWith('Reopening request:')),'same reopened case');
  }),
  stage('Student requests independent review; original Staff loses access','Student → Client Relations Staff',async()=>{
   await c.submit('support-escalate',{category:'higher_level_review',reason:'Fictional Student asks for an independent review of the unresolved original conversation.'});
   await ticket(t=>t.independentReview?.category==='higher_level_review','restricted escalation of the same record');
   await c.go('staff');await c.expectDenied(byId(),404);
  },['U17']),
  stage('Nyoro appoints the independent Governance Manager','Nyoro Root',async()=>{
   await c.go('root');await open();
   const f=await c.wait(()=>document.querySelector('form[data-form="support-assign"]'));
   const assigned='EMP-MANAGER-GOVERNANCE-2026';
   if([...f.elements.assigneeId.options].some(o=>o.value===c.priorSupportStaff))throw Error('Original handler can be selected as investigator');
   await c.submit('support-assign',{assigneeId:assigned,reason:'Fictional conflict check: allocate to Governance, independently of Client Relations Staff.',conflictChecked:true});
   await ticket(t=>t.assignedTo===assigned&&t.status==='open','independent reviewer recorded');
  },['U17']),
  stage('Governance closes the independent review; Student sees the written outcome','Governance Manager → Student',async()=>{
   await c.go('manager-governance');await open();await c.submit('support-review-resolve',{outcome});
   await ticket(t=>t.status==='closed'&&t.replies.some(r=>r.message.includes(outcome)),'independent resolution persisted');
   await c.go('student');await open();
   await ticket(t=>t.status==='closed'&&t.replies.some(r=>r.message===answered)&&t.replies.some(r=>r.message.includes(outcome)),'Student sees original reply and independent outcome');
  },['U17'])
 ];
}

function privacy(c){
 const summary='Fictional retention assessment: retain the academic case and its audit history pending a final authorized decision. No record was removed.';
 const profile=()=>c.api('/profile/privacy-requests');
 const contact=async(predicate,label)=>c.wait(async()=>{
  const {case:item}=await c.api('/administration/public-contacts/'+encodeURIComponent(c.privacyId));
  return item?.id===c.privacyId&&predicate(item)?item:false;
 },20000,label);
 return [
  stage('Verified Student submits a private retention request without duplicate email verification','Student',async()=>{
   await c.go('student');await c.tab('profile');
   const prior=new Set((await profile()).requests.map(x=>x.reference));
   c.privacyDetails='Fictional IPS privacy exercise '+crypto.randomUUID().slice(0,12)+': review the retention of account records without automatic deletion.';
   await c.submit('privacy-request',{type:'erasure',details:c.privacyDetails});
   const notice=await c.wait(()=>[...document.querySelectorAll('.notice.success')]
    .map(x=>x.textContent.match(/Your verified privacy request (IPS-CONT-[A-Z0-9]+) is now/))
    .find(Boolean),20000,'source-owned privacy request reference');
   c.privacyId=notice[1];
   if(prior.has(c.privacyId))throw Error('Prior privacy request reused instead of a new rehearsal');
   const data=await profile();
   if(!data.noAutomaticDeletion||!data.requests.some(x=>x.reference===c.privacyId&&x.type==='erasure'&&x.status==='open'))throw Error('Unproven privacy request or deletion control');
  }),
  stage('Governance claims that exact request and records review, not deletion','Governance Manager',async()=>{
   await c.go('manager-governance');await c.tab('contacts');await c.record(c.privacyId,'contact-open');
   const initial=await contact(i=>i.message===c.privacyDetails&&i.rightType==='erasure'&&i.accountRequest===true,'verified request and no deletion');
   if(initial.assignedTo&&initial.assignedTo!==c.accountId)throw Error('New fictional request has an unexpected owner');
   if(!initial.assignedTo)await c.click('button[data-action="contact-claim"][data-id="'+c.privacyId+'"]');
   await contact(i=>i.assignedTo===c.accountId,'accountable Governance owner');
   await c.submit('privacy-review',{decision:'retention_assessment',summary,evidence:'FICTIONAL-RETENTION-REVIEW-'+c.privacyId});
   await contact(i=>i.privacyReview?.decision==='retention_assessment'&&i.privacyReview?.summary===summary&&
     i.privacyReview?.automaticErasure===false&&i.privacyReview?.disposalAuthorized===false,'reasoned retention decision and no disposal authority');
  }),
  stage('Assigned Governance places a hold; no disposal or closure is authorized','Governance Manager',async()=>{
   await c.submit('privacy-retention-plan',{action:'place_hold',
    reason:'Fictional rehearsal holds the records for a separately authorized review.',
    evidence:'FICTIONAL-RETENTION-HOLD-'+c.privacyId});
   await contact(i=>i.privacyRetention?.state==='hold_active'&&i.privacyRetention.deletionAuthorized===false&&
    i.privacyRetention.accountClosed===false,'recorded hold without closure or disposal');
  }),
  stage('Specialist cannot see the Student’s request; Student reads the outcome','Specialist → Student',async()=>{
   await c.go('specialist');await c.tab('profile');
   if((await profile()).requests.some(x=>x.reference===c.privacyId))throw Error('Cross-account privacy request leakage');
   await c.go('student');await c.tab('profile');
   const witnessed=(await profile()).requests.find(x=>x.reference===c.privacyId);
   if(witnessed?.review?.summary!==summary||(await c.api('/session')).account.role!=='student')throw Error('Student could not read the retention decision from the still-active account');
   await c.wait(()=>document.querySelector('#workbody')?.textContent.includes(summary)&&
    document.querySelector('#workbody')?.textContent.includes('A hold is active'),15000,'written retention outcome and hold in the private profile');
  }),
  stage('Student requests access to one exact authored fictional record','Student',async()=>{
   const before=new Set((await profile()).requests.map(x=>x.reference));
   await c.submit('privacy-request',{type:'access',details:'Review the exact authored fictional academic workroom message AM-EVAL-STUDENT.'});
   const data=await c.wait(async()=>{
    const result=(await profile()).requests.find(x=>x.type==='access'&&!before.has(x.reference));
    return result||false;
   },15000,'new authenticated access request');
   c.authoredPrivacyId=data.reference;
  }),
  stage('Governance reviews an exact excerpt; Student sees the password-protected download','Governance Manager → Student',async()=>{
   const id=c.authoredPrivacyId;
   await c.go('manager-governance');await c.tab('contacts');await c.record(id,'contact-open');
   const path='/administration/public-contacts/'+encodeURIComponent(id);
   const get=async()=> (await c.api(path)).case;
   const item=await get();
   if(!item.accountRequest||item.rightType!=='access')throw Error('Incorrect privacy request scope');
   if(!item.assignedTo)await c.click('button[data-action="contact-claim"][data-id="'+id+'"]');
   await c.wait(async()=> (await get()).assignedTo===c.accountId,15000,'assigned Governance access reviewer');
   await c.submit('privacy-record-preview',{kind:'workroom_message',reference:'AM-EVAL-STUDENT'});
   await c.wait(()=>document.querySelector('form[data-form="privacy-record-approve"]'),15000,'exact fictional authored record');
   const excerpt='EVALUATION ONLY: please confirm';
   const message='Fictional Governance review approved only a specific self-authored excerpt. The account holder must confirm their own password.';
   await c.submitForm(()=>document.querySelector('form[data-form="privacy-record-approve"]'),
    {excerpt,summary:message,evidence:'FICTIONAL-AUTHORED-RECORD-REVIEW'},f=>{f.elements.checked.checked=true;},'exact fictional privacy record approval');
   await c.wait(async()=> (await get()).privacyReview?.copyScope==='one_reviewed_account_authored_record_v1',15000,'persisted exact record approval');
   await c.go('student');await c.tab('profile');
   await c.wait(()=>[...document.querySelectorAll('form[data-form="privacy-copy"]')].some(f=>
    f.elements.reference?.value===id&&!!f.elements.password&&f.textContent.includes('Download my approved personal record')),
    15000,'account-holder-only password prompt, no automatic export');
  },['C17'])
 ];
}

function workforce(c,roles){
 const manager=roles.find(r=>r.key==='manager-quality_assurance');
 const reason='Fictional rehearsal: Nyoro reviewed the receiving department and verified that there are no outstanding responsibilities.';
 const path=()=>'/administration/people/'+encodeURIComponent(c.workforceId);
 const person=(pred,label)=>c.wait(async()=>{const r=await c.api(path()+'/history');
  return r.person?.id===c.workforceId&&pred(r.person,r.history)?r:false;
 },20000,label);
 const open=async()=>{
  await c.tab('workforce');
  await c.click('button[data-action="person-manage"][data-id="'+c.workforceId+'"]');
  await c.wait(()=>[...document.querySelectorAll('#workbody h2,#workbody h3')]
   .some(x=>x.textContent.includes('Manage IPS person')&&x.textContent.includes(c.workforceId.slice(-8))),20000,'exact fictional employee');
 };
 const tools=async()=>{
  const d=await c.wait(()=>document.querySelector('details.account-security-tools'));
  if(!d.open)await c.click('details.account-security-tools > summary');
 };
 const decision=async(name)=>{
  await tools();await c.click('[data-action="person-'+name+'"][data-id="'+c.workforceId+'"]');
  await c.submit('people-account-decision');
 };
 const move=async(destination,why)=>c.submit('people-workforce-change',{destination,reason:why,reviewedCoverage:true});
 return [
  stage('Nyoro opens a fresh fictional Employee record and reviews coverage','Nyoro Root',async()=>{
   if(!manager)throw Error('Fictional Quality Assurance manager is unavailable');
   await c.go('root');
   const setup=await c.api('/review/workforce-run',{});
   if(!setup.fictionalOnly||setup.loginAvailable!==false||!/^EMP-TOUR-WORKFORCE-[A-F0-9]{18}$/.test(setup.id))
    throw Error('A fresh non-login fictional employee is required');
   c.workforceId=setup.id;
   await open();await person(p=>p.status==='active'&&p.department==='client_relations'&&p.role==='staff','original staff authority');
   const w=await c.api(path()+'/workload');
   if(w.total!==0||w.reports!==0)throw Error('Fictional employee is not free of obligations');
   await decision('suspend');await person(p=>p.status==='suspended','suspended before department change');
  }),
  stage('Nyoro transfers Staff to Quality Assurance without restoring access','Nyoro Root',async()=>{
   await move('staff:quality_assurance:'+manager.id,reason);
   await person((p,h)=>p.status==='suspended'&&p.department==='quality_assurance'&&p.role==='staff'&&
     p.managerId===manager.id&&h.some(x=>x.change?.from?.department==='client_relations'&&x.change?.to?.department==='quality_assurance'),
    'suspended employee with written transfer history');
  },['H06']),
  stage('The former Manager loses access; the receiving Manager sees the same record','Client Relations → Quality Assurance',async()=>{
   await c.go('manager');await c.expectDenied(path()+'/history');await c.expectDenied(path()+'/workforce-change');
   await c.go('manager-quality_assurance');await open();
   await person(p=>p.managerId===c.accountId&&p.status==='suspended','receiving manager scope');
   await c.expectDenied(path()+'/workforce-change');
  },['H06','H14']),
  stage('Nyoro records promotion and then explicitly reactivates the new role','Nyoro Root',async()=>{
   await c.go('root');await open();
   await move('manager:quality_assurance','Fictional rehearsal: Root authorizes the reviewed Quality Assurance Manager appointment.');
   await person((p,h)=>p.role==='manager'&&!p.managerId&&p.status==='suspended'&&
    h.some(x=>x.change?.from?.role==='staff'&&x.change?.to?.role==='manager'),'promotion without implicit activation');
   await decision('reactivate');
   await person(p=>p.role==='manager'&&p.status==='active'&&p.department==='quality_assurance','separately activated authority');
  },['H14']),
  stage('Nyoro offboards only the rehearsal record and verifies the history stays intact','Nyoro Root',async()=>{
   await tools();
   await c.submit('people-offboard',{reason:'Fictional rehearsal complete; retain the written transfer, promotion and activation history.'});
   await person((p,h)=>p.status==='disabled'&&h.filter(x=>x.action==='academic_workforce_authority_changed').length===2&&
    h.some(x=>x.action==='academic_employee_offboarded'),'offboarded rehearsal with complete decision history');
   await open();
  })
 ];
}

const staffAreas={client_relations:['contacts','quotes','commissions','students'],academic_delivery:['commissions'],specialist_network:['contacts','specialists'],communications:[],quality_assurance:['quality'],finance:['finance'],governance:['contacts']};
function workspaces(c,roles,wantAdmin){
 const clients={student:['quotes','commissions','inbox','notifications','billing','support','profile'],specialist:['commissions','inbox','notifications','worklogs','support','profile']};
 const admin=['client_relations','academic_delivery','specialist_network','communications','quality_assurance','finance','governance'];
 const selected=roles.filter(r=>wantAdmin?['root','staff','manager'].includes(r.role):['student','specialist'].includes(r.role));
 const expectedCount=wantAdmin?16:2;
 if(selected.length!==expectedCount)throw Error('Incomplete published fictional role set');
 const stages=selected.map(r=>stage(r.label+' authenticates and loads its scoped work pages',r.label,async()=>{
  await c.go(r.key||r.role);
  if(clients[r.role]){
   for(const tab of clients[r.role])await c.tab(tab);
   if(document.querySelector('.sidebar button[data-tab="queues"],.sidebar button[data-tab="workforce"]'))throw Error('Private role exposes company controls');
   return;
  }
  await c.tab('queues');
  const {queues}=await c.api('/administration/queues');
  const dept=r.department||'client_relations';
  const keys=new Set(queues.map(q=>q.department));
  if(r.role==='root'?admin.some(x=>!keys.has(x)):keys.size!==1||!keys.has(dept))throw Error('Queue authority does not match the authenticated scope');
  if(r.role==='root'){
   for(const tab of ['students','specialists','workforce','finance','audit'])await c.tab(tab);
   await c.tab('policies');
   const {policies}=await c.api('/administration/policies');
   if(!Array.isArray(policies))throw Error('Root policy register did not load.');

  }else{
   for(const tab of ['inbox','notifications',...(staffAreas[dept]||[]),'support',...(r.role==='manager'?['workforce',...(dept==='governance'?['audit']:[])]:[])])await c.tab(tab);
   if(document.querySelector('.sidebar button[data-tab="root-students"],.sidebar button[data-tab="root-specialists"],.sidebar button[data-tab="reports"]'))throw Error('Employee exposed Root-only controls');
  }
 }));
 if(wantAdmin)stages.splice(1,0,stage('Nyoro reviews workload, completed jobs and capacity indicators','Nyoro Root',async()=>{
  await c.go('root');
  await c.tab('reports');
  const select=days=>'button[data-action="report-period"][data-id="'+days+'"]';
  await c.click(select(7));
  await c.wait(()=>document.querySelector(select(7))?.getAttribute('aria-pressed')==='true');
  const report=await c.api('/administration/reports?days=7');
  if(report.days!==7||!Number.isInteger(report.completedInPeriod)||report.completedInPeriod<0||
   typeof report.quality?.overdue!=='number'||typeof report.support?.total!=='number'||
   document.querySelector('.report-total strong')?.textContent!==String(report.completedInPeriod))
   throw Error('Reports did not load accountable aggregate records.');
  const capacity=await c.api('/administration/report-capacity?days=7');
  if(capacity.days!==7||!Number.isInteger(capacity.demand?.current)||
   !Number.isInteger(capacity.specialistPool?.openSlots)||!Number.isInteger(capacity.storage?.logicalBytes)||
   !document.querySelector('[data-ips-capacity-status="ready"]'))
   throw Error('Root capacity indicators did not load in Reports.');

  await c.click(select(30));
  await c.wait(()=>document.querySelector(select(30))?.getAttribute('aria-pressed')==='true');
 }));
 return stages;
}

export function createChapterStages(id,c,roles){
 if(id==='connected'){
  const stages=createTourStages(c);
  return [...stages.slice(0,7),...researchPrivacyStages(c),...stages.slice(7),...authorshipStages(c)];
 }
 if(id==='corrections')return corrections(c);
 if(id==='support')return support(c);
 if(id==='privacy')return privacy(c);
 if(id==='incidents')return incidentStages(c);
 if(id==='account-security')return accountSecurityStages(c);
 if(id==='workforce')return workforce(c,roles);
 if(id==='guest')return guestIntake(c);
 if(id==='onboarding')return specialistIntake(c);
 if(id==='finance')return [...createTourStages(c),...financeStages(c)];
 if(id==='accounts'||id==='administration')return workspaces(c,roles,id==='administration');
 throw Error('Unknown IPS tour chapter');
}

// The continuous review reuses the same completed academic case for Finance.
export function createCompleteReviewPlan(createContext,roles){
 const chaptersById=new Map(chapters.map(c=>[c.id,c]));
 const order=['guest','onboarding','connected','finance','corrections','support','privacy','incidents','account-security','workforce','accounts','administration'];
 let caseContext;
 return order.flatMap(id=>{
  const ctx=id==='finance'?caseContext:createContext();
  if(id==='connected')caseContext=ctx;
  let stages=id==='finance'?financeStages(ctx):createChapterStages(id,ctx,roles);
  return stages.map((s,i)=>({...s,ctx,chapterId:id,chapter:chaptersById.get(id).label,
   chapterStep:i+1,chapterTotal:stages.length}));
 });
}
