/* Business actions go through the public and staff forms. The synthetic review
 * mailbox supplies only the specific one-use links the app itself emitted. */
const stage=(label,actor,run,witnesses=[])=>({label,actor,run,witnesses});
export function intakeControls(c){
 const where=(kind)=>'#app form[data-form="'+kind+'"]';
 const message=(part)=>c.wait(()=>[...document.querySelectorAll('#app .notice')]
  .some(x=>x.textContent.includes(part)),20000,part);
 const present=(kind)=>c.wait(()=>document.querySelector(where(kind)),20000,kind);
 const leave=async()=>{
  await c.click('button[data-action="logout"]');
  await c.wait(()=>!document.querySelector('#app .workspace'),18000,'signed out to public IPS');
 };
 const mailbox=async()=>{
  await c.go('root');
  const box=await c.api('/review/tour-mailbox',{});
  if(!box.fictionalOnly||!/^ips-tour-[a-f0-9]{32}@example\.invalid$/.test(box.email))
   throw Error('A private fictional mailbox is required');
  await leave();return box;
 };
 const link=async(box,kind,reference='',previous='')=>c.wait(async()=>{
  const item=await c.api('/review/tour-mailbox/link',{email:box.email,expires:box.expires,key:box.key,kind,reference,previous});
  return item.fictionalOnly&&item.id&&item.fragment?.startsWith('#'+kind+'=')?item:false;
 },28000,'fresh fictional '+kind+' message');
 const open=async(mail,selector)=>{
  if(location.pathname!=='/')throw Error('Open the mail link from the IPS review entry page.');
  location.hash=mail.fragment;
  await c.wait(()=>document.querySelector(selector),18000,'actual screen from '+mail.fragment.split('=',1)[0]);
 };
 const attach=async(kind,fileName,contents)=>c.submitForm(()=>document.querySelector(where(kind)),{},f=>{
  const input=f.querySelector('input[type=file]'),transfer=new DataTransfer();
  transfer.items.add(new File([contents],fileName,{type:'text/plain'}));
  input.files=transfer.files;input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
 },fileName);
 const staff=async(key)=>{if(!document.querySelector('#app .workspace'))await c.click('#app a[data-nav=home]');await c.go(key)};
 return {where,message,present,leave,mailbox,link,open,attach,staff};
}

export function guestIntake(c){
 const d=intakeControls(c),file='ips-fictional-guest-support.txt';
 const initialTerms='The guest retains authorship. Fictional editorial guidance and citation feedback only.';
 const revised='Fictional revision explicitly includes scope limits, alignment of citation style and one cycle of non-authorship feedback.';
 let box,original,latest;
 return [
  stage('Guest submits a private quotation without making an account','Guest',async()=>{
   box=await d.mailbox();c.subject='Fictional guest editorial brief '+crypto.randomUUID().slice(0,12);
   await c.click('#app button[data-nav="quote"]');
   await c.submit('guest-quote',{serviceId:'academic-editing',academicLevel:'Undergraduate',
    username:'Guest'+box.email.slice(9,17),email:box.email,subject:c.subject,deadline:c.date(28),
    requirements:'Review my independently authored literature discussion for wording clarity and consistent citations; leave authorship and source claims unchanged.',
    integrityAcknowledged:true,privacyConsent:true});
   const reference=await c.wait(()=>[...document.querySelectorAll('#app .notice')]
    .map(x=>x.textContent.match(/(IPS-Q-[A-F0-9]{18}) needs email confirmation/)).find(Boolean),
    20000,'exact guest enquiry reference');
   c.quoteId=reference[1];
   if(document.querySelector('#app form[data-form="register"]'))throw Error('Guest was forced to register');
  },['V04']),
  stage('Guest replaces the verification link, verifies the same enquiry and adds a private file','Verified Guest',async()=>{
   const first=await d.link(box,'guestconfirm',c.quoteId);
   await c.submit('guest-confirm-resend',{email:box.email,reference:c.quoteId});
   const confirm=await d.link(box,'guestconfirm',c.quoteId,first.id);
   if(first.fragment===confirm.fragment)throw Error('Replacement did not change the one-use verification link');
   await d.open(first,d.where('guestconfirm'));await c.submit('guestconfirm');
   await d.message('The private enquiry confirmation expired or was already used.');
   await d.open(confirm,d.where('guestconfirm'));await c.submit('guestconfirm');await d.present('guest-reference-upload');
   await d.attach('guest-reference-upload',file,'Fictional permitted citation style, written feedback scope and no third-party student data.');
   await d.message('Supporting document securely attached to your original enquiry.');
   if(document.querySelector('#app form[data-form="register"]'))throw Error('Guest document upload required an account');
  },['V07','V08','V11']),
  stage('Client Relations reads that exact private document and issues a written offer','Client Relations Manager',async()=>{
   await d.staff('manager');await c.openQuote();
   const q=await c.quote('received');
   const f=(await c.api('/academic/quotes/'+encodeURIComponent(c.quoteId)+'/files')).files;
   if(q.subject!==c.subject||!f.some(x=>x.filename===file))throw Error('Guest document does not belong to this enquiry');
   await c.submit('scope',{decision:'approved',note:'Fictional quote allows independently authored research language feedback and citation consistency review.'});
   await c.quote('scoped');
   await c.submit('offer',{pricePLN:'185',deliverables:'Fictional editorial marks and written citation assessment.',terms:initialTerms});
   const offer=await c.quote('offered');if(offer.offerVersion!==1||offer.priceMinor!==18500)throw Error('Wrong initial written terms');
  }),
  stage('Guest reads the private offer and asks a written question without signup','Guest',async()=>{
   await d.leave();original=await d.link(box,'guestoffer',c.quoteId);
   await d.open(original,d.where('guest-offer-changes'));
   if(!document.querySelector('#app')?.textContent.includes(initialTerms))throw Error('Initial written terms missing');
   await c.submit('guest-offer-changes',{note:'Please explicitly state the scope limits and the number of rounds of feedback in this quotation.'});
   await d.message('IPS received your request.');
  }),
  stage('Client Relations records revised terms and Guest can read only the new offer','Client Relations Manager → Guest',async()=>{
   await d.staff('manager');await c.openQuote();
   await c.submit('quote-revise',{pricePLN:'195',terms:revised,
    reason:'The verified guest requested explicit limits to scope and feedback before commissioning.'});
   await c.wait(async()=>{const q=(await c.api('/academic/quotes')).quotes.find(x=>x.id===c.quoteId);
    return q?.offerVersion===2&&q.terms===revised&&q.priceMinor===19500},20000,'version 2 against the same case');
   await d.leave();latest=await d.link(box,'guestoffer',c.quoteId,original.id);
   await d.open(original,d.where('guest-offer-resend'));
   await d.open(latest,d.where('guest-offer-changes'));
   if(!document.querySelector('#app')?.textContent.includes(revised))throw Error('Exact revised terms not visible to guest');
  }),
  stage('Guest declines the revised offer, preserving the enquiry without a paid job','Guest → Client Relations Manager',async()=>{
   await c.submit('guest-offer-decline');
   await d.message('declined');
   await d.staff('manager');await c.openQuote();await c.quote('declined');
   if((await c.api('/academic/commissions')).commissions.some(x=>x.quoteId===c.quoteId))throw Error('Declining created an academic job');
  })
 ];
}

export function specialistIntake(c){
 const d=intakeControls(c),name='Fictional IPS credential applicant',documentName='ips-fictional-credential.txt';
 const firstBytes='This is a fictional credential witness for review; no real qualification or person is represented.';
 const secondName='ips-fictional-credential-follow-up.txt';
 const secondBytes='Fictional answer to the review request; no actual qualification is represented.';
 const pw='IPS-Fictional!'+crypto.randomUUID(),updated='IPS-Fictional-Recovery!'+crypto.randomUUID();
 const reason='Please submit a fictional example confirming the relevant editorial qualification and date for this rehearsal.';
 let box,registration;
 const applicant=async(password)=>{
  await c.click('#app button[data-nav="applicant-access"]');await c.submit('applicant-access',{email:box.email,password});
  await d.present('applicant-evidence');
 };
 const noJobs=async()=>{
  const r=await fetch('/api/academic/commissions',{credentials:'same-origin',cache:'no-store'});
  if(r.status!==401||document.querySelector('#app .workspace'))throw Error('Pending applicant received academic case access');
 };
 const review=async(key='manager-specialist_network')=>{
  await d.staff(key);await c.tab('specialists');
  const people=await c.api('/administration/people?role=specialist&search='+encodeURIComponent(box.email));
  const p=people.people.find(x=>x.email===box.email);
  if(!p||p.id!==c.applicantId)throw Error('Exact Specialist application not found');
  const lookup=await c.wait(()=>document.querySelector('[data-directory-search]'));
  lookup.value=box.email;lookup.dispatchEvent(new Event('input',{bubbles:true}));
  await c.click('[data-action="directory-apply"]');
  const control=p.status==='pending_review'?'Review application':'Manage';
  await c.wait(()=>[...document.querySelectorAll('button[data-action="person-manage"]')]
   .find(x=>x.dataset.id===p.id&&x.textContent===control));
  await c.click('button[data-action="person-manage"][data-id="'+p.id+'"]');
  await c.wait(()=>[...document.querySelectorAll('#app h2,#app h3')].some(x=>x.textContent.includes('Manage IPS person')));
  return p;
 };
 const credential=async(filename,contents)=>{
  const base='/api/administration/people/'+encodeURIComponent(c.applicantId)+'/application/credentials/';
  const link=await c.wait(()=>[...document.querySelectorAll('#workbody a')].find(x=>
   x.origin===location.origin&&x.pathname.startsWith(base)&&x.textContent.includes(filename)),14000,'authorized screened credential');
  const r=await fetch(link.pathname,{credentials:'same-origin',cache:'no-store'});
  if(!r.ok||!r.headers.get('content-disposition')?.includes(filename)||await r.text()!==contents)
   throw Error('Authorized reviewer could not retrieve the exact fictional credential');
  return link.pathname;
 };
 return [
  stage('Specialist submits a named application and signs the confidentiality agreement','Specialist Applicant',async()=>{
   box=await d.mailbox();await c.click('#app button[data-nav="specialist"]');
   await c.submitForm(()=>document.querySelector(d.where('register')),{fullName:name,email:box.email,password:pw,
    confirmPassword:pw,qualification:'Fictional editorial competency for this IPS rehearsal',specialistSignature:name,
    specialistAgreementAccepted:true,privacyConsent:true},f=>{
     f.querySelector('[name="expertise"][value="academic-editing"]').checked=true;
    },'signed fictional Specialist application');
   await d.present('login');
   await c.submit('login',{email:box.email,password:pw});await d.message('Please verify your email before logging in.');
   await noJobs();
  },['S01','S04','S05']),
  stage('Specialist automatically verifies email and uploads evidence only in the pending area','Specialist Applicant',async()=>{
   const verification=await d.link(box,'verify');await d.open(verification,d.where('verify'));
   await c.submit('verify');await d.present('login');await applicant(pw);
   await d.attach('applicant-evidence',documentName,firstBytes);
   await c.wait(()=>[...document.querySelectorAll('#app a')].some(x=>x.textContent.includes(documentName)),15000,documentName);
   await noJobs();
  },['S03']),
  stage('Pending Specialist recovers access without being granted academic jobs','Specialist Applicant',async()=>{
   await c.submit('applicant-session-end');await d.present('login');
   await c.click('#app button[data-nav="recover"]');await c.submit('recovery',{email:box.email});
   const reset=await d.link(box,'recover');await d.open(reset,d.where('recover'));
   await c.submit('recover',{password:updated,confirmPassword:updated});await d.present('login');
   await applicant(updated);await noJobs();
   await c.submit('applicant-session-end');await d.present('login');
  }),
  stage('Specialist Network reviews the exact pending application and requests written evidence','Specialist Network Manager',async()=>{
   await d.staff('manager-specialist_network');
   const people=await c.api('/administration/people?role=specialist&search='+encodeURIComponent(box.email));
   registration=people.people.find(x=>x.email===box.email&&x.verified&&x.status==='pending_review'&&!x.approved);
   if(!registration)throw Error('Recovery did not preserve the professional review gate');
   c.applicantId=registration.id;await review();
   const filePath=await credential(documentName,firstBytes);
   if(registration.specialistAgreementVersion!==(await c.api('/catalogue')).specialistAgreement.version)
    throw Error('Application and current confidentiality agreement version do not match');
   await c.submit('specialist-request-credentials',{message:reason});
   await c.wait(()=>document.querySelector('#workbody')?.textContent.includes(reason),20000,'written credential request');
   await d.staff('manager');
   if((await fetch(filePath,{credentials:'same-origin',cache:'no-store'})).status!==403)
    throw Error('An unrelated department could read the private qualification');
  },['S02','S03','S06']),
  stage('Applicant reads the request and submits a second screened answer','Specialist Applicant',async()=>{
   await d.leave();await c.click('#app button[data-nav="login"]');await applicant(updated);
   await c.wait(()=>document.querySelector('#app')?.textContent.includes(reason),20000,'request visible only in application area');
   await d.attach('applicant-evidence',secondName,secondBytes);
   await c.wait(()=>[...document.querySelectorAll('#app a')].some(x=>x.textContent.includes(secondName)));
   await noJobs();await c.submit('applicant-session-end');
  }),
  stage('Specialist Network places an evidence hold; Root verifies the exact credential independently','Specialist Network Manager → Nyoro Root',async()=>{
   await review();
   const path='/administration/people/'+encodeURIComponent(c.applicantId)+'/application';
   const first=(await c.api(path)).application.files.find(f=>f.filename===documentName);
   const privateReason='Fictional discrepancy requires independent review of the original credential; no allegation is presumed proven.';
   await c.submit('specialist-credential-concern',{fileId:first.id,reason:privateReason});
   await c.wait(async()=>(await c.api(path)).application.credentialConcern?.status==='pending');
   if(document.querySelector('form[data-form="specialist-review"]'))throw Error('An open concern still presents an approval action');
   await review('root');await credential(documentName,firstBytes);
   await c.submit('specialist-credential-concern-review',{finding:'not_substantiated',checked:true,
    note:'Fictional independent review compared the preserved original: no concern substantiated. The normal application review is still required.'});
   await c.wait(async()=>{const a=(await c.api(path)).application;
    return a.status==='pending_review'&&a.credentialConcern?.finding==='not_substantiated'&&a.credentialConcern.sha256===first.sha256;});
  },['S10']),
  stage('Specialist Network records approval, then Specialist signs into their own role','Specialist Network Manager → Specialist',async()=>{
   await review();
   await credential(documentName,firstBytes);
   await credential(secondName,secondBytes);
   await c.submit('specialist-review',{decision:'approve_specialist',credentialEvidenceReviewed:true,
    reviewNote:'Reviewed both synthetic credential documents for this rehearsal. This approval denotes only a fictional qualified editorial Specialist.'});
   await d.message('Specialist');
   await c.wait(async()=>{const p=(await c.api('/administration/people?role=specialist&search='+encodeURIComponent(box.email))).people.find(x=>x.id===c.applicantId);
    return p?.status==='active'&&p.approved},25000,'approved Specialist after evidence');
   await d.leave();await c.click('#app button[data-nav="login"]');
   await c.submit('login',{email:box.email,password:updated});
   await c.wait(async()=>{const {account}=await c.api('/session');return account?.id===c.applicantId&&account.role==='specialist'&&account.approved},20000,'same approved Specialist signs in');
  },['S07']),
  stage('Specialist declares availability; Root pauses intake and offboards only the new fictional account','Fictional Specialist → Nyoro Root',async()=>{
   await c.click('.sidebar button[data-tab="profile"]');
   await c.submit('specialist-availability',{availabilityStatus:'available',maxConcurrentCases:1,turnaroundDays:5});
   await c.wait(async()=>(await c.api('/specialist/availability')).availabilityStatus==='available');
   await d.leave();await review('root');
   const path='/administration/people/'+encodeURIComponent(c.applicantId)+'/specialist-continuity';
   const roster=await c.api(path);
   if(roster.activeCount||roster.offerCount||roster.reservedSlots)throw Error('Refusing to offboard a fictional applicant with unresolved work');
   await c.submit('specialist-pause',{reason:'Fictional departure rehearsal. No live or existing specialist records are affected.'});
   await c.wait(async()=>(await c.api(path)).mayOffboard===true);
   await c.submit('people-offboard',{reason:'Fictional approved departure after checking that no accepted or pending work remains. Retain the application.'});
   const profile=await c.wait(async()=>{
    const r=await c.api('/administration/people?role=specialist&search='+encodeURIComponent(box.email));
    return r.people.find(p=>p.id===c.applicantId&&p.status==='disabled');
   });
   if(profile.email!==box.email)throw Error('Departure changed the wrong Specialist');
   await d.leave();await c.click('#app button[data-nav="login"]');
   await c.submit('login',{email:box.email,password:updated});
   await d.message('Account access is not active.');
   await c.click('#app a[data-nav=home]');
  },['S13','S14','S20'])
 ];
}
