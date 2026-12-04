import {intakeControls} from './academic-tour-intake.js';
const stage=(label,actor,run,witnesses)=>({label,actor,run,witnesses});
export function accountSecurityStages(c){
 const d=intakeControls(c),initial='TourInitial!'+crypto.randomUUID(),renewed='TourRenewed!'+crypto.randomUUID();
 const investigator='EMP-MANAGER-GOVERNANCE-2026';
 let reportingBox,studentBox,reference,recovery;
 const details=()=>'/administration/public-contacts/'+encodeURIComponent(reference);
 const openContact=async()=>{await c.tab('contacts');await c.record(reference,'contact-open')};
 return [
  stage('Signed-out reporter confirms a safe reply address without changing any account','Guest with verified reply email',async()=>{
   reportingBox=await d.mailbox();await c.click('#app button[data-nav="contact"]');
   await c.submit('public-contact',{category:'account_compromise',email:reportingBox.email,
    subject:'Fictional account security report '+crypto.randomUUID().slice(0,8),
    message:'Fictional rehearsal: I suspect unauthorized account access. No passwords, tokens or real account data are included.',
    safeReplyConfirmed:true,privacyConsent:true});
   const alert=await c.wait(()=>[...document.querySelectorAll('#app .notice')].map(e=>e.textContent.match(/request (IPS-CONT-[A-F0-9]{18})/)).find(Boolean));
   reference=alert[1];
   const receipt=await d.link(reportingBox,'contactverify',reference);
   await d.open(receipt,d.where('contactverify'));await c.submit('contactverify');
   await d.message('does not reset a password or change any IPS account');
   if(document.querySelector('#app .workspace'))throw Error('Verified safe reply address opened an IPS account');
  },['C12']),
  stage('Only independent Governance reviews the verified security report','Client Relations → Nyoro Root → Governance Manager',async()=>{
   await d.staff('manager');
   if((await c.api('/administration/public-contacts')).cases.some(t=>t.id===reference))throw Error('Wrong department received the report');
   await c.go('root');await openContact();
   await c.submit('contact-allocate-complaint',{assigneeId:investigator,reason:'Fictional conflict assessment: this assigned Governance manager was not involved in the concern.',conflictChecked:true});
   await c.wait(async()=>(await c.api(details())).case.assignedTo===investigator);
   await c.go('manager-governance');await openContact();
   await c.submit('contact-serious-review',{summary:'Fictional report independently reviewed. Safe reply address verified without disclosing or modifying any affected account.'});
   await c.wait(async()=>{const t=(await c.api(details())).case;return t.seriousReview?.kind==='account_compromise'&&t.seriousReview?.reviewStatus==='reviewed'});
  },['C12']),
  stage('A fresh private Student verifies their account, signs out and requests a one-use reset','Fictional Student',async()=>{
   studentBox=await d.mailbox();await c.click('#app button[data-nav="register"]');
   await c.submit('register',{username:'TourSecurity'+studentBox.email.slice(9,17),email:studentBox.email,
    password:initial,confirmPassword:initial,privacyConsent:true});
   const registered=await d.link(studentBox,'verify');
   await d.open(registered,d.where('verify'));await c.submit('verify');
   await c.wait(async()=> (await c.api('/session')).account.role==='student');
   await d.leave();await c.click('#app [data-nav="login"]');await c.click('#app [data-nav="recover"]');
   await c.submit('recovery',{email:studentBox.email});
   recovery=await d.link(studentBox,'recover');
  },['C10','U01']),
  stage('Student completes recovery, then the previously used link is rejected','Fictional Student',async()=>{
   await d.open(recovery,d.where('recover'));await c.submit('recover',{password:renewed,confirmPassword:renewed});
   await c.wait(async()=> (await c.api('/session')).account.role==='student');
   await d.leave();await d.open(recovery,d.where('recover'));
   await c.submit('recover',{password:initial,confirmPassword:initial});
   await d.message('expired or was used');
   if(document.querySelector('#app .workspace'))throw Error('Consumed link opened another session');
   await c.click('#app a[data-nav=home]');
  },['C10','U01','X03'])
 ];
}
