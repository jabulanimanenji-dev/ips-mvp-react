/* IPS Academic Services — independent public site and authenticated company workspaces. */
const root=document.getElementById('app');
// Discard stale asynchronous workroom results after a role, tab or case transition.
let workEpoch=0;
const accountSecurityEntry=new URLSearchParams(location.search).get('report')==='account-security';
const accountSecurityLink='<a class="button quiet" href="/?report=account-security">Report suspected account access</a>';
const state={account:null,catalogue:null,page:'home',category:'all',registerRole:'student',service:'',tab:'overview',opened:'',personDecision:null,
 message:'',error:'',busy:false,workPage:0,backStack:[],linkedCommission:'',isEvaluation:false,isStaging:false,firstLogin:false,rootEntry:location.pathname.startsWith('/root'),rootLens:null,reviewEntryEnabled:false,reviewRoles:[],reviewSwitchOpen:false,rootDirectory:[],directoryTab:'',directoryPage:1,directoryQuery:'',directoryStatus:'all',inboxPage:1,inboxQuery:'',telegramLinkUrl:'',guestVerifiedEmail:'',guestVerification:null,guestOfferLink:null,guestOffer:null,guestOfferError:'',guestReferenceLink:null,guestReferenceUpload:null,guestReferenceError:'',supportDraft:null,contactPage:1,contactKind:accountSecurityEntry?'account_compromise':'general',reportDays:30,reportFocus:'',privateRecordPreview:null};
const setBusy=value=>{state.busy=value;root.dataset.ipsBusy=String(value)};
setBusy(false);
// Every screen has a Back control. Native browser Back restores the same in-app context.
const snap=()=>({page:state.page,tab:state.tab,opened:state.opened,
 service:state.service,category:state.category,rootLens:state.rootLens,supportDraft:state.supportDraft,linkedCommission:state.linkedCommission});
const remember=()=>{
 state.backStack.push(snap());
 if(state.backStack.length>35)state.backStack.shift();
 history.pushState({ipsNavigation:true},'',location.href);
};
const goBack=()=>{
 const last=state.backStack.pop();
 if(last){Object.assign(state,last);state.error='';state.message='';render();return}
 if(state.rootLens){state.rootLens=null;state.tab='overview';state.page='workspace'}
 else if(state.account){state.tab='overview';state.page='workspace';state.opened=''}
 else{state.page='home';state.opened=''}
 render();
};
window.addEventListener('popstate',()=>goBack());
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','"':'&#39;'}[c]));
const e=escapeText;
const readableStatus=value=>({client_delivery:'Ready for your review',qa_pending:'Under academic quality review',awaiting_payment_integration:'Commissioning unavailable until payments launch',ready_for_assignment:'Preparing your academic team',specialist_assigned:'Specialist assigned',correction_requested:'Corrections in progress',student_revision_requested:'Revision requested',awaiting_specialist_acceptance:'Awaiting Specialist confirmation',pending_review:'Application under review',pending_verification:'Email verification required',offer_delivery_failed:'Quote notification needs attention'})[value]||String(value||'pending').replaceAll('_',' ');
const stat=value=>'<span class="pill '+(['active','approved','accepted','completed','client_delivery','scoped'].includes(value)?'good':['suspended','declined','correction_requested'].includes(value)?'bad':'wait')+'">'+e(readableStatus(value))+'</span>';
const rootCanTakeOver=p=>!!p&&['ready_for_assignment','awaiting_specialist_acceptance',
 'specialist_assigned','correction_requested','student_revision_requested'].includes(p.status)&&
 p.paymentStatus!=='not_collected'&&p.status!=='awaiting_payment_integration';
const rootTakeoverButton=p=>rootCanTakeOver(p)?
 '<button type="button" class="primary" data-action="'+(p.status==='awaiting_specialist_acceptance'?'root-takeover-offer':p.specialistId?'root-takeover-assigned':'root-takeover')+
 '" data-id="'+e(p.id)+'" data-expected-status="'+e(p.status)+'" data-assignment-version="'+e(p.assignmentVersion??'')+
 '" data-specialist-id="'+e(p.specialistId||'')+'" data-offered-specialist-id="'+e(p.assignmentOffer?.specialistId||'')+'">Take over job</button>':'';

const date=d=>d?new Date(d).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Not scheduled';
const price=c=>Number.isInteger(c)?(c/100).toLocaleString('en-PL',{style:'currency',currency:'PLN'}):'Reviewed quote pending';
const short=t=>String(t||'').length>150?String(t).slice(0,150)+'…':String(t||'');
const b=(label,action,id='',klass='')=>'<button type="button" data-action="'+e(action)+'" data-id="'+e(id)+'" class="'+e(klass)+'">'+e(label)+'</button>';
const quoteDecisionButton=(label,action,q,klass='')=>'<button type="button" data-action="'+e(action)+'" data-id="'+e(q.id)+'" data-offer-version="'+e(q.offerVersion??1)+'" class="'+e(klass)+'">'+e(label)+'</button>';
const buttonRoute=(label,route,klass='')=>'<button type="button" data-nav="'+e(route)+'" class="'+e(klass)+'">'+e(label)+'</button>';
const field=(label,name,type='text',placeholder='',required=true,help='')=>'<label class="field">'+e(label)+(help?'<small>'+e(help)+'</small>':'')+'<input name="'+e(name)+'" type="'+e(type)+'" placeholder="'+e(placeholder)+'"'+(required?' required':'')+'></label>';
const textarea=(label,name,placeholder='',required=true)=>'<label class="field full">'+e(label)+'<textarea name="'+e(name)+'" placeholder="'+e(placeholder)+'"'+(required?' required':'')+'></textarea></label>';
const options=(label,name,items)=>'<label class="field">'+e(label)+'<select name="'+e(name)+'">'+items.map(x=>'<option value="'+e(x[0])+'">'+e(x[1])+'</option>').join('')+'</select></label>';
const form=(id,content,label,extra='')=>'<form data-form="'+e(id)+'" class="form"'+extra+'><div class="fields">'+content+'</div><div class="form-actions"><button type="submit" class="primary">'+e(label)+'</button></div></form>';
const panel=(heading,description,inner)=>'<section class="panel"><h2>'+e(heading)+'</h2>'+(description?'<p>'+e(description)+'</p>':'')+inner+'</section>';
const empty=t=>'<div class="empty">'+e(t)+'</div>';
const brand=()=>'<a href="#" class="mark" data-nav="home"><span class="crest">IPS</span><span><strong>IPS ACADEMIC SERVICES</strong><small>ACADEMIC & RESEARCH SUPPORT</small></span></a>';
const headerLinks=()=>(
 state.account?'<span class="pill">'+e(state.account.role==='root'?'NYORO · ROOT ADMIN':state.account.role==='student'?'STUDENT / RESEARCHER':state.account.role.toUpperCase())+'</span>'+
 (state.rootLens?b('Return to Root','root-lens-exit'):'')+
 (state.reviewEntryEnabled?b('Switch review workspace','review-switch'):'')+
 b('Sign out','logout'):
 [buttonRoute('Academic services','services'),buttonRoute('How IPS works','how'),
  buttonRoute('Privacy','privacy'),buttonRoute('Contact IPS','contact'),
  buttonRoute('Student / Researcher','register'),
  buttonRoute('Join our specialist network','specialist'),
  buttonRoute('Login','login','primary')].join('')
);
const tourHeaderLink=()=>state.reviewEntryEnabled?b('Company tour','tour-toggle'):'';
const header=()=>'<div class="masthead"><header class="top">'+brand()+
 '<nav aria-label="Primary navigation" class="topnav">'+tourHeaderLink()+headerLinks()+'</nav>'+
 '<details class="mobile-nav"><summary aria-label="Open navigation menu">Menu</summary>'+
 '<nav aria-label="Mobile navigation">'+tourHeaderLink()+headerLinks()+'</nav></details>'+
 '</header></div>';
const footer=()=>'<footer class="foot"><span>© IPS Academic Services · Academic & research support</span><span>'+buttonRoute('Privacy policy','privacy','quiet')+' · '+buttonRoute('Contact IPS','contact','quiet')+' · Written correspondence only</span></footer>';
const banner=()=>state.isEvaluation?'<div class="banner" role="status">REVIEW ENVIRONMENT · Fictional accounts and academic records · No payments or external messages</div>':
 state.isStaging?'<div class="banner" role="status">ISOLATED IPS PROVIDER TESTING · Approved test identities only · External written messages may be real · No payments</div>':'';
const flash=()=>state.error?'<div class="notice error" role="alert">'+e(state.error)+'</div>':state.message?'<div class="notice success" role="status">'+e(state.message)+'</div>':'';
const fictionalReviewRoles=[
 ['student','Student / Researcher','Ask for quotations, send messages, access files and support'],
 ['specialist','Specialist','Work queue, terms, availability, delivery and records'],
 ['staff','Client Relations Staff','Intake, support cases, ownership and written communication'],
 ['manager','Client Relations Manager','Enquiries, team management and escalations'],
 ['root','Nyoro · Root Admin','Entire operating system, departments, QA, finance and assisted workspaces']
];
const departmentalReviewRoles=[
 ['academic_delivery','Academic Delivery'],['specialist_network','Specialist Network'],
 ['communications','Communications'],['quality_assurance','Quality Assurance'],
 ['finance','Finance & Billing'],['governance','Governance & Security']
].flatMap(([department,label])=>[
 ['manager-'+department,label+' Manager','Department leadership and authorized queues'],
 ['staff-'+department,label+' Staff','Department tasks and scoped permissions']
]);
// Render a workroom only after the HTTP-only signed session has become
// consistently readable. A successful POST response alone is not proof that
// the browser has finished persisting the new session cookie.
async function confirmedReviewSession(role,accountId){
 let stable=0;
 for(let i=0;i<20;i++){
  try{
   const result=await api('/session');
   if(result.account?.role===role&&result.account?.id===accountId){
    if(++stable>=3)return result.account;
   }else stable=0;
  }catch{stable=0}
  await new Promise(resolve=>setTimeout(resolve,180));
 }
 throw Error('IPS could not establish a stable review session. Choose the workspace again.');
}
const reviewWorkspaceSelector=()=>state.reviewEntryEnabled&&(state.reviewSwitchOpen||(!state.account&&state.page==='home'))?
 '<section class="review-entry"'+(state.reviewSwitchOpen?' data-workspace-switch':'')+' aria-label="Fictional IPS company workspaces">'+
 '<div class="review-entry-top"><div><span class="kicker">PRIVATE OWNER REVIEW / FICTIONAL DATA</span>'+
 '<h2>Open the functioning IPS company</h2>'+
 '<p>Enter any role directly. All actions operate on the isolated review database; payments and external messages are disabled.</p></div>'+
 (state.account?b('Close role chooser','review-switch'):'')+'</div>'+
 (state.error&&(state.page==='home'||state.reviewSwitchOpen)?'<div class="notice error" role="alert" tabindex="-1" data-review-error>'+e(state.error)+'</div>':'')+
 '<div class="review-entry-grid">'+fictionalReviewRoles.map(([role,label,desc])=>
 '<button type="button" class="review-entry-role" data-action="review-enter" data-id="'+e(role)+'">'+
 '<strong>'+e(label)+'</strong><small>'+e(desc)+'</small></button>').join('')+'</div>'+
 '<details class="review-dept-roles"><summary>Inspect all seven departments</summary>'+
 '<p>Fictional department roles retain real authorization limits.</p>'+
 '<div class="review-entry-grid">'+state.reviewRoles.filter(x=>x.department).map(role=>{
 const [key,label,desc]=departmentalReviewRoles.find(([k])=>k===role.key)||
  [role.key,role.label,'Authorized fictional '+role.role+' workspace'];
 return '<button type="button" class="review-entry-role" data-action="review-enter" data-id="'+e(key)+'">'+
 '<strong>'+e(label)+'</strong><small>'+e(desc)+'</small></button>';}).join('')+'</div></details>'+
 '<p class="review-entry-caveat">Review-only access: fictional profiles and cases. This is the actual application, not a scripted tour. Real payments and real provider delivery are not active.</p>'+
 '</section>':'';
const shell=content=>{root.innerHTML=header()+banner()+reviewWorkspaceSelector()+((state.page!=='home'&&state.page!=='workspace'&&state.page!=='root-login')?'<div class="toolbar global-toolbar">'+b('← Back','back','','back-btn')+'</div>':'')+content+footer();document.title='IPS Academic Services | '+(state.account?'Private workspace':state.page==='services'?'Academic services':'Academic & Research Support')};
const intro=(tag,title,desc)=>'<div class="page-intro"><span class="kicker">'+e(tag)+'</span><h1>'+e(title)+'</h1><p>'+e(desc)+'</p></div>';
const navData=(route,name,active)=>'<button type="button" data-tab="'+e(route)+'" class="'+(active===route?'active':'')+'">'+e(name)+'</button>';
const selectService=()=>state.catalogue.services.map(s=>[s.id,s.title]);
const chooseLevel=()=>[['','Select your academic level'],...state.catalogue.levels.map(x=>[x,x])];
const privacyCheck='<div class="field full"><details class="consent-summary"><summary>How IPS uses this information</summary><p>IPS uses your verified email, private request and correspondence to coordinate legitimate academic support, protect access and reply in writing. Authorized personnel see only the cases they need. You can request access or correction through Contact IPS. The full Privacy page explains retention limitations and external services.</p></details><label class="check"><input type="checkbox" name="privacyConsent" required> I agree to IPS processing this information for the stated purpose and understand I can request a privacy review.</label></div>';
const integrityCheck='<div class="field full"><details class="consent-summary"><summary>What academic integrity means here</summary><p>IPS provides tutoring, permitted analysis, editing and research guidance. We do not invent evidence or citations, guarantee grades or supply work misrepresented as independently student-authored. Your institution’s rules apply.</p></details><label class="check"><input type="checkbox" name="integrityAcknowledged" required> I confirm that my request is legitimate academic assistance and will not misrepresent authorship.</label></div>';
async function api(endpoint,{method='GET',body,operator=false,signal}={}){
 const assistedRead=method==='GET'&&(
  /^\/operations\/direct-message$/.test(endpoint)||
  /^\/operations\/direct-message\/[^/]+\/thread$/.test(endpoint)||
  /^\/finance\/(?:my-billing|work-logs|disputes|my-compensation)$/.test(endpoint)||
  /^\/finance\/compensation\/[^/]+$/.test(endpoint));
 const assistedEndpoint=/^\/(academic|support|notifications)(\/|$)/.test(endpoint)||
  /^\/operations\/inbox$/.test(endpoint)||
  /^\/operations\/[^/]+\/(?:files|upload)$/.test(endpoint)||assistedRead;
 const assisted=!!(state.rootLens&&!operator&&assistedEndpoint);
 const response=await fetch('/api'+endpoint,{method,credentials:'same-origin',cache:'no-store',signal,
  headers:{...(body?{'Content-Type':'application/json'}:{}),
   ...(assisted?{'X-IPS-Root-Workspace-Target':state.rootLens.account.id}:{})},
  body:body?JSON.stringify(body):undefined});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||'IPS could not complete the requested action.');
 return data;
}
const PHOTO_LIBRARY='https://images.unsplash.com/photo-1629050290461-283e7bd7805f?auto=format&fit=crop&w=1400&q=82';
const PHOTO_DESK='https://images.unsplash.com/photo-1769794370964-78412732f1cd?auto=format&fit=crop&w=1100&q=80';
function academicCard(s,i){
 return '<article class="service-card"><span class="service-code">ACADEMIC SERVICE / '+String(i+1).padStart(2,'0')+'</span>'+
 '<h3>'+e(s.title)+'</h3><p>'+e(s.subtitle)+'</p><div class="card-footer">'+b('View service','service',s.id,'small quiet')+'</div></article>';
}
function home(){
 const featured=state.catalogue.services.filter(s=>['thesis-dissertation','statistics','academic-editing','research-methods','references-formatting','literature-reviews'].includes(s.id));
 shell('<main class="public-site">'+(state.message||(state.error&&!state.reviewEntryEnabled)?'<div class="section">'+flash()+'</div>':'')+
 '<section class="hero"><div class="hero-grid"><div class="hero-copy"><span class="kicker">IPS / ACADEMIC SERVICES</span>'+
 '<h1>Expert guidance for <em>your academic journey.</em></h1>'+
 '<p>Research support, thesis guidance, statistical analysis, academic editing and more. One professional team, one clear process.</p>'+
 '<div class="cta-row">'+buttonRoute('Request a quotation','quote','primary')+buttonRoute('Explore services','services')+'</div>'+
 '<div class="hero-signature"><span>Students & Researchers</span><span>Qualified Specialists</span><span>Written support</span></div></div>'+
 '<figure class="hero-photography"><img class="hero-photo" src="'+PHOTO_LIBRARY+'" alt="Photograph of an authentic historic library reading room and its bookshelves" referrerpolicy="no-referrer" fetchpriority="high">'+
 '<figcaption><span class="kicker">ACADEMIC RESEARCH & GUIDANCE</span><strong>Focused support for meaningful scholarly work.</strong></figcaption></figure></div></section>'+
 '<section class="section experience"><div class="section-head"><div><span class="kicker">THE IPS EXPERIENCE</span><h2>Professional help, without the complexity.</h2></div>'+
 '<p>Tell us what you need. Receive a written scope and quotation. Follow your academic work in one secure workspace.</p></div>'+
 '<div class="simple-flow"><div><b>01</b><strong>Send your requirements</strong><span>Service, subject and deadline</span></div><div><b>02</b><strong>Review your quotation</strong><span>Clear scope and terms</span></div><div><b>03</b><strong>Follow your work</strong><span>Updates, files and delivery</span></div></div></section>'+
 '<div class="strip"><section class="section"><div class="section-head"><div><span class="kicker">WHAT WE DO</span><h2>Academic services</h2></div>'+buttonRoute('All services','services')+'</div>'+
 '<div class="service-grid">'+featured.map(academicCard).join('')+'</div></section></div>'+
 '<section class="section photo-story"><div><span class="kicker">RESEARCH, WRITING & ANALYSIS</span><h2>Work with a team that understands academic standards.</h2><p>Support shaped around your subject and your institution’s requirements, coordinated by IPS.</p><div class="cta-row">'+buttonRoute('Get started','register','primary')+buttonRoute('Join as a Specialist','specialist')+'</div></div>'+
 '<img src="'+PHOTO_DESK+'" alt="Real photograph of a research desk with handwritten notes and study materials" loading="eager" decoding="async" referrerpolicy="no-referrer"></section>'+
 '</main>');
}
function services(){
 const cats=[['all','All services'],...state.catalogue.categories.map(x=>[x.id,x.name])];
 const rows=state.catalogue.services.filter(s=>state.category==='all'||s.category===state.category);
 shell('<main class="page wide-page">'+intro('ACADEMIC EXPERTISE','Services for every stage of academic work.',
 'Choose a service to see its scope or request a quotation.')+
 '<div class="category-tabs" role="group" aria-label="Academic service categories">'+cats.map(c=>'<button data-category="'+e(c[0])+'" class="'+(state.category===c[0]?'selected':'')+'">'+e(c[1])+'</button>').join('')+'</div>'+
 '<div class="service-grid">'+rows.map(academicCard).join('')+'</div></main>');
}
function serviceDetail(){
 const s=state.catalogue.services.find(x=>x.id===state.service);
 if(!s)return services();
 shell('<main><header class="detail-hero"><span class="kicker">ACADEMIC SERVICES / '+e(s.category.toUpperCase())+'</span><h1>'+e(s.title)+'</h1><p>'+e(s.description)+'</p>'+
 '<div class="cta-row">'+b('Request a quote for this service','request-service',s.id,'primary')+buttonRoute('Browse services','services')+'</div></header>'+
 '<div class="detail-layout"><div>'+panel('How we can help','Academic guidance tailored to your brief.',
 '<div class="small-list">'+s.deliverables.map(x=>'<div class="bullet">'+e(x)+'</div>').join('')+'</div>')+'</div>'+
 '<div>'+panel('Your brief','Include enough information for an accurate quote.',
 '<div class="small-list">'+s.questions.map(x=>'<div class="bullet">'+e(x)+'</div>').join('')+'</div><div class="action-row">'+b('Get a quotation','request-service',s.id,'primary')+'</div>')+'</div></div></main>');
}
function how(){
 shell('<main class="page wide-page">'+intro('HOW IT WORKS','A straightforward academic service.',
 'Your requirements and all subsequent messages, documents and work updates stay in one IPS case.')+
 '<div class="simple-flow long-flow">'+[
 ['1','Request','Choose your service and send your brief'],
 ['2','Review','IPS agrees scope and sends a quotation'],
 ['3','Commission','You accept and complete the agreed payment when available'],
 ['4','Delivery','We coordinate Specialists, quality assurance and secure release']
 ].map(x=>'<div><b>'+x[0]+'</b><strong>'+e(x[1])+'</strong><span>'+e(x[2])+'</span></div>').join('')+'</div>'+
 '<div class="cta-row">'+buttonRoute('Request a quotation','quote','primary')+buttonRoute('View services','services')+'</div></main>');
}
function privacy(){
 shell('<main class="page policy-page">'+intro('PRIVACY & DATA PROTECTION','Discreet academic support with accountable data handling.',
 'Your private academic work is processed to answer enquiries, coordinate permitted services and provide secure records.')+
 panel('What IPS requests','Students use a chosen private username rather than a mandatory legal name.',
 '<p>We collect verified email ownership, academic enquiries, agreed scope, correspondence, uploaded files, service decisions and essential security records. Specialists provide their professional names, qualifications and agreements. Billing details are collected only when needed for actual commissioning.</p>'+
 '<p>Authorized IPS personnel receive case-specific access according to their responsibilities. We do not offer telephone calls.</p>')+
 panel('How data is used and protected','Academic files remain inside authenticated workspaces.',
 '<p>IPS uses private sessions, role-based access, screened document uploads and logged administrative decisions. External services may include the hosting platform, database provider, verified email delivery and Telegram when you explicitly connect that channel. Telegram notices contain no academic documents or confidential case details.</p>'+
 '<p>We keep records only for operational, contractual, security and applicable legal retention needs. An authorized review is required before deleting records that must be retained.</p>')+
 panel('Your requests and rights','Access, corrections, consent concerns and lawful retention or erasure requests must reach an accountable privacy reviewer.',
 '<p>You can request a copy of your information, explain a correction or raise a privacy concern using the verified written contact form. IPS verifies your email before routing the request to Governance. The company will explain any retention exceptions in its response.</p>'+
 '<div class="case-actions">'+buttonRoute('Send a privacy or data request','contact','primary')+'</div>')+
 panel('Academic integrity and legitimate use','Guidance must preserve the student’s permitted authorship.',
 '<p>IPS offers legitimate academic guidance, editorial services, tutoring, permitted data analysis and research support. We do not fabricate data or references, guarantee grades, or misrepresent student authorship.</p>'+
 '<p>This page describes current company practices. Formal jurisdiction-specific notices, identity of the registered controller and mandatory retention periods remain subject to legal and owner verification before official production publication.</p>')+'</main>');
}
function contact(){
 state.page='contact';
 shell('<main class="page quote-page">'+intro('CONTACT IPS IN WRITING','Tell IPS what you need.',
 'If you are unsure which academic service you need, explain your request here. IPS can recommend a service in writing. Specialist appeals and privacy rights requests are also available without an account or telephone call.')+
 panel('Verified written contact','Your email is used to verify ownership and send a written response.',
 form('public-contact',
 options('Request type','category',[['general','General academic services enquiry'],
  ['specialist_appeal','Specialist application review or appeal'],
  ['privacy_request','Privacy, data access or correction'],['serious_complaint','Serious confidential complaint'],['account_compromise','Suspected unauthorized access to an IPS account']])+
 '<div class="field full" data-safe-report hidden><p>Use a different email you control if your usual inbox might be compromised. Do not send passwords, reset links, codes or private documents. This report does not change or recover any account.</p><label><input type="checkbox" name="safeReplyConfirmed"> I control this safe reply email and can receive a verification link.</label></div>'+
 field('Reply email address','email','email','you@example.com')+
 field('Subject','subject','text','What should IPS help you with?')+
 textarea('Your request','message','Describe the question or review you need. Do not include passwords or confidential documents.')+
 privacyCheck,'Send private request'))+
 panel('Already submitted a written request?','If the email did not arrive, use your reference and original email to request another link before the verification window expires.',
  form('contact-resend-verification',field('Original email','email','email','you@example.com')+
   field('Written request reference','reference','text','IPS-CONT-…'),'Resend verification link'))+'</main>');
 const selected=root.querySelector('select[name=category]');if(selected)selected.value=state.contactKind||'general';
 const mail=root.querySelector('input[name=email]');if(mail&&state.account?.email&&state.contactKind!=='account_compromise')mail.value=state.account.email;
 const contactForm=root.querySelector('form[data-form="public-contact"]');
 if(contactForm){
  const update=()=>{const privateReport=selected.value==='account_compromise';
   contactForm.querySelector('[data-safe-report]').hidden=!privateReport;
   contactForm.elements.safeReplyConfirmed.required=privateReport;
   if(privateReport&&mail.value===state.account?.email)mail.value='';};
  selected.addEventListener('change',update);update();
 }
}
function quoteFields(guest){
 const info=(state.linkedCommission&&!guest?'<input type="hidden" name="priorCommissionId" value="'+e(state.linkedCommission)+'"><p class="next-action">This is a new written scope linked to '+e(state.linkedCommission)+'. Existing accepted terms and payment status will not change.</p>':'')+
 options('Main academic service needed','serviceId',selectService())+
 '<details class="field full additional-services"><summary>Additional academic services (optional)</summary><div class="expertise-grid">'+
 selectService().map(x=>'<label class="check"><input type="checkbox" name="additionalServiceIds" value="'+e(x[0])+'"> '+e(x[1])+'</label>').join('')+
 '</div><p class="subtle">Select only relevant services. IPS reviews the combined scope before making a written offer.</p></details>'+
 '<section class="service-scoping" data-service-guidance aria-live="polite"></section>'+
 options('Your academic level','academicLevel',chooseLevel())+
 field('Academic subject / discipline','subject','text','e.g. Nursing, Economics, Psychology')+
 field('Required software or tools (optional)','requiredTools','text','e.g. SPSS, R, Python',false)+
 field('Preferred deadline','deadline','date','',false)+
 textarea('Describe the academic help you need','requirements','Share the topic, current progress, challenges and expected result')+
 textarea('University guidance or special instructions (optional)','institutionGuidance','Brief, style guide, supervisor comments or permitted support',false)+
 options('Preferred written reply','contactChannel',guest?[['email','Email']]:
 [['workspace','Private IPS workspace'],['email','Email'],
 ...(state.account?.telegramLinked&&state.catalogue.telegramBotUsername?
  [['telegram','Verified private Telegram chat']]:[])] )+integrityCheck;
 return info;
}
function quote(){
 state.page='quote';const guest=!state.account;
 shell('<main class="page quote-page">'+intro('REQUEST A QUOTATION','Tell us what you need.',
 'Choose an academic service and describe your requirements. IPS will reply in writing.')+
 panel('Your academic request','',
 (guest?'<p class="subtle">You can request and read your private written quotation without registering. IPS verifies email ownership, then sends a secure offer link when the review is complete.</p>':'')+
 (guest?'<p>Unsure which service to choose? '+buttonRoute('Ask IPS to help identify the service','contact','quiet')+'</p>':'')+
 form(guest?'guest-quote':'student-quote',
 (guest?field('Private username','username','text','Choose a username')+
 field('Email address','email','email','you@example.com'):'')+
 quoteFields(guest)+(guest?privacyCheck:''),'Send request'))+
 (guest?panel('Already requested a quotation?','Request a replacement verification email without creating a second enquiry.',
  buttonRoute('Resend quotation verification','guest-verification')+buttonRoute('Submit supporting documents','guest-reference')):'')+'</main>');
 const el=root.querySelector('select[name=serviceId]');if(el&&state.service)el.value=state.service;
 const due=root.querySelector('input[name=deadline]');if(due)due.min=new Date().toISOString().slice(0,10);
 updateServiceGuidance();
}
function guestVerificationPage(){
 state.page='guest-verification';
 shell('<main class="page quote-page">'+intro('PRIVATE QUOTATION VERIFICATION','Verify your academic enquiry',
  'Keep your original quotation reference. A delayed or expired email does not require you to submit the academic brief again.')+
  flash()+panel('Request a replacement email','IPS will only send a replacement to the original reply email, if the enquiry is still awaiting verification.',
   form('guest-confirm-resend',field('Original email','email','email','you@example.com')+
    field('Quotation reference','reference','text','IPS-Q-…'),'Resend quotation verification link'))+
  '<div class="action-row">'+buttonRoute('Return to quotation request','quote')+buttonRoute('Submit supporting documents','guest-reference')+buttonRoute('Sign in','login')+'</div></main>');
 const f=root.querySelector('form[data-form="guest-confirm-resend"]');
 if(f&&state.guestVerification){f.elements.email.value=state.guestVerification.email||'';f.elements.reference.value=state.guestVerification.reference||''}
}
function guestReferencePage(){
 state.page='guest-reference';
 const u=state.guestReferenceUpload;
 shell('<main class="page quote-page">'+intro('PRIVATE SUPPORTING DOCUMENTS','Supporting documents for your enquiry','Attach permitted academic instructions to the original verified enquiry, without opening a new account or creating a second quotation.')+flash()+
 (u?panel('Private supporting documents','Only IPS personnel authorized for this enquiry can review the files. New instructions require a fresh scope review.',
 '<p><strong>Reference:</strong> '+e(u.reference)+'</p><p><strong>Remaining uploads:</strong> '+e(u.remaining)+'</p>'+
 (u.files.length?'<ul>'+u.files.map(f=>'<li>'+e(f.filename)+'</li>').join('')+'</ul>':'<p>No supporting documents yet.</p>')+
 (u.remaining>0?form('guest-reference-upload','<label class="field full">PDF, DOCX or TXT (up to 20 MB)<input type="file" name="upload" accept=".pdf,.docx,.txt" required></label>','Upload supporting document'):'<p>The document limit has been reached. Contact IPS in writing if you need further assistance.</p>')):
 panel('Private link required',state.guestReferenceError||'Verify your original enquiry or request a new private link below.',''))+
 panel('Request another private link','IPS sends a replacement only to the original verified email while the enquiry remains eligible.',
 form('guest-reference-request',field('Original email','email','email','you@example.com')+field('Quotation reference','reference','text','IPS-Q-…'),'Email my private document link'))+
 '<div class="action-row">'+buttonRoute('Return to quotation request','quote')+buttonRoute('Contact IPS','contact')+'</div></main>');
 const f=root.querySelector('form[data-form="guest-reference-request"]');
 if(f){f.elements.email.value=state.guestVerification?.email||'';f.elements.reference.value=u?.reference||state.guestVerification?.reference||state.guestReferenceLink?.reference||''}
}
function guestOfferPage(){
 state.page='guest-offer';
 const offer=state.guestOffer;
 const main=offer?
  panel('Your reviewed written quotation',
   'This is the actual IPS academic offer associated with your verified email. No account is required to review it.',
   '<p><strong>Reference:</strong> '+e(offer.reference)+'</p>'+
   '<p><strong>Academic service:</strong> '+e(offer.serviceName)+'</p>'+
   '<p><strong>Subject:</strong> '+e(offer.subject)+'</p>'+
   (offer.requiredTools?.length?'<p><strong>Required software:</strong> '+e(offer.requiredTools.join(', '))+'</p>':'')+
   '<p><strong>Reviewed price:</strong> '+e(price(offer.priceMinor))+'</p>'+
   '<p><strong>Offer valid until:</strong> '+e(offer.expires)+'</p>'+
   '<p><strong>Included revisions:</strong> '+e(offer.revisionAllowance)+'</p>'+
   '<p><strong>Agreed delivery date:</strong> '+e(offer.deliveryDeadline||'As specified in the written terms')+'</p>'+
   '<h3>Deliverables</h3><p class="pre-wrap">'+e(offer.deliverables)+'</p>'+
   '<h3>Written terms</h3><p class="pre-wrap">'+e(offer.terms)+'</p>')+
  (offer.reviewRequested?
   panel('Your request is with IPS','Our Client Relations team has received your question about this version. IPS will respond in writing or issue a revised quotation.',''):
   panel('Need a change or clarification?','Ask the IPS team to review the quotation without opening an account.',
    form('guest-offer-changes',textarea('What should IPS clarify or change?','note',
     'Explain your question or requested scope/price adjustment (20 characters minimum)'),
     'Send my written question')))+
  panel('Your decision',
   'No payment will be collected while payment integration is pending. A verified private workspace is required only when you proceed to commissioning.',
   form('guest-offer-decline','<p>Declining closes this quotation without creating a paid job.</p>',
    'Decline this quotation')+
   '<div class="mt">'+buttonRoute('Proceed to commissioning · Create a private account','register','primary')+'</div>'):
  panel('Request another secure link',
   'The link may have expired, been replaced by a revised offer or already been answered. Enter the original reference and verified email; IPS will send a replacement only if the quotation is eligible.',
   form('guest-offer-resend',
    field('Enquiry reference','reference','text','IPS-Q-…')+
    field('Email verified for this enquiry','email','email','you@example.com'),
    'Email my private quotation link'));
 shell('<main class="page quote-page">'+intro('PRIVATE WRITTEN QUOTATION',
  'Your IPS academic offer','A clear, confidential response to your request—without compulsory registration.')+
  flash()+(state.guestOfferError?'<div class="notice error" role="alert">'+e(state.guestOfferError)+'</div>':'')+
  main+'</main>');
}
function updateServiceGuidance(){
 const id=root.querySelector('select[name=serviceId]')?.value;
 for(const field of root.querySelectorAll('input[name=additionalServiceIds]')){
  field.disabled=field.value===id;if(field.disabled)field.checked=false;
 }
 const additional=[...root.querySelectorAll('input[name=additionalServiceIds]:checked')].map(x=>x.value);
 const ids=new Set([id,...additional]);
 const services=state.catalogue.services.filter(x=>ids.has(x.id));
 const node=root.querySelector('[data-service-guidance]');if(!node)return;
 node.innerHTML=services.map(service=>'<strong>'+e(service.title)+'</strong><p>'+e(service.description)+
  '</p><ul>'+service.questions.map(q=>'<li>'+e(q)+'</li>').join('')+'</ul>').join('');
}
function auth(title,subtitle,formContent,extras=''){
 shell('<main class="auth">'+intro('SECURE IPS ACADEMIC ACCESS',title,subtitle)+flash()+
 panel('Secure sign-in','',formContent+extras)+'</main>');
}
function login(){state.page='login';auth('Welcome back','Sign in to your Student / Researcher, Specialist or authorized IPS staff workspace.',
 form('login',field('Email or Student username','email','text','Email or private username')+field('Password','password','password'),'Open my IPS workspace'),
 '<div class="action-row">'+buttonRoute('Get started','register')+buttonRoute('Forgot password?','recover')+accountSecurityLink+buttonRoute('Resend email verification','resend')+buttonRoute('Resend quotation verification','guest-verification')+buttonRoute('Pending Specialist application','applicant-access')+'</div>')}
function applicantAccess(){
 state.page='applicant-access';auth('Review your Specialist application','This restricted area lets verified pending applicants submit professional evidence. It does not grant academic job access.',
  form('applicant-access',field('Verified email','email','email','you@example.com')+field('Password','password','password'),'Open my application'),
  '<div class="action-row">'+buttonRoute('Back to sign in','login')+'</div>');
 }
 function applicantPage(){
 const a=state.application;if(!a)return applicantAccess();
 state.page='applicant';shell('<main class="page quote-page">'+intro('SPECIALIST APPLICATION','Your professional application',
  'Your email is verified. Academic assignment access requires IPS approval.')+flash()+
  panel('Credential review requests','Read any written requirements from IPS and add the requested evidence.',a.requests.length?a.requests.map(x=>'<p>'+e(x.message)+' · '+date(x.at)+'</p>').join(''):empty('No additional evidence requested yet.'))+
  panel('Professional information','Application version '+e(a.version),form('applicant-update',
   '<input type="hidden" name="version" value="'+e(a.version)+'">'+
   field('Professional qualification','qualification','text','Degree or professional training')+
   textarea('Relevant experience','experience','Describe your work',false)+
   field('Disciplines','disciplines','text','Academic fields',false)+field('Working languages','languages','text','Languages',false)+field('Software competencies (optional)','declaredTools','text','Exact tool names, comma-separated',false)+
   '<fieldset class="field full"><legend>Professional service expertise</legend>'+selectService().map(x=>'<label class="check"><input type="checkbox" name="expertise" value="'+e(x[0])+'" '+(a.expertise.includes(x[0])?'checked':'')+'> '+e(x[1])+'</label>').join('')+'</fieldset>','Save application information'))+
  panel('Private credential documents','Upload only relevant evidence you are authorized to share. Documents are available only to you and authorized IPS credential reviewers.',
   a.files.map(f=>'<p><a download href="/api/specialist/application/credentials/'+e(f.id)+'">'+e(f.filename)+'</a> · '+e(f.scanStatus)+'</p>').join('')+
   form('applicant-evidence','<input type="hidden" name="version" value="'+e(a.version)+'">'+field('Credential document (PDF, DOCX, TXT; 5 MB maximum)','upload','file','','true'),'Submit screened document'))+
  '<div class="case-actions">'+form('applicant-session-end','','End private application session')+'</div></main>');
 for(const name of ['qualification','experience','disciplines','languages']){const f=root.querySelector('[name='+name+']');if(f)f.value=a[name]||''}
 const toolField=root.querySelector('[name=declaredTools]');if(toolField)toolField.value=(a.declaredTools||[]).join(', ');
 }
 function rootLogin(){
 state.page='root-login';
 auth('Nyoro · Root Administration','Direct secure entry to IPS Academic Services company administration. Root authentication is required. Other accounts cannot use this address.',
 form('login',field('Root email address','email','email','Root account email')+field('Password','password','password','Root Admin password'),'Sign in as Nyoro Root Admin'),
 '<div class="action-row">'+buttonRoute('Recover Root password by email','recover')+accountSecurityLink+'</div>'+
 '<div class="notice mt">This URL provides a direct Root entry, not a login bypass. Root can open actual Student and Specialist workspaces after signing in.</div>');
}
function rootForbidden(){
 shell('<main class="auth">'+intro('ACCESS RESTRICTED','Nyoro Root Administration only',
 'Your current account is not the Root Admin. No Root permissions were granted.')+
 panel('Protected company workspace','Sign out of this account and authenticate as Nyoro to access the Root command centre.',
 '<div class="action-row">'+b('Sign out','logout','','primary')+'</div>')+'</main>');
}
function specialistAgreementFields(){
 const agreement=state.catalogue?.specialistAgreement;
 if(!agreement)return '<div class="notice error">The Specialist agreement is temporarily unavailable.</div>';
 return '<details class="agreement-box field full" open><summary>'+e(agreement.title)+
  ' · '+e(agreement.version)+'</summary><div class="agreement-copy">'+e(agreement.text)+'</div></details>'+
  '<input type="hidden" name="specialistAgreementVersion" value="'+e(agreement.version)+'">'+
  field('Type your full professional name to sign','specialistSignature','text','Exactly as registered')+
  '<label class="field full"><span><input type="checkbox" name="specialistAgreementAccepted" required> '+
  'I have read and accept the current IPS Specialist Confidentiality and Service Agreement.</span></label>';
}
function register(role='student'){
 state.page='register';state.service='';state.account=null;state.registerRole=role;
 const specialist=role==='specialist';
 const content=options('Account type','role',[['student','Student / Researcher'],['specialist','Academic Specialist']])+
 (specialist?field('Full professional name','fullName','text','Your actual name'):field('Your private username','username','text','Choose a username'))+
 field('Email address','email','email','you@example.com')+
 field('Secure password','password','password','8+ characters, uppercase, number and symbol')+
 field('Confirm password','confirmPassword','password','Re-enter the same secure password')+
 (specialist?field('Academic qualification','qualification','text','Degree, field or training')+
 field('Professional experience','experience','text','Relevant research or editing experience',false)+
 field('Academic disciplines (optional)','disciplines','text','Research or teaching fields',false)+
 field('Professional working languages (optional)','languages','text','Languages you can work in',false)+
 field('Software competencies (optional)','declaredTools','text','Exact tool names, comma-separated',false)+
 '<fieldset class="field full expertise-choices"><legend>Academic services you can professionally provide</legend>'+
 '<div class="expertise-grid">'+selectService().map(x=>'<label class="check"><input type="checkbox" name="expertise" value="'+e(x[0])+'"> '+e(x[1])+'</label>').join('')+
 '</div><small>Select all services that match your qualifications.</small></fieldset>':'')+
 (specialist?specialistAgreementFields():field('Academic institution (optional)','institution','text','University or institution',false))+
 privacyCheck;
 auth(specialist?'Join our academic specialist network':'Get started with IPS',
 specialist?'Qualified Specialists use their real names and must pass review before assignment.':
 'Choose a private username. Legal full names are not required simply to register.',
 form('register',content,specialist?'Submit Specialist application':'Create private IPS account'),
 '<div class="action-row">'+buttonRoute('Already registered? Sign in','login')+'</div>');
 const select=root.querySelector('select[name=role]');if(select){select.value=role;select.addEventListener('change',ev=>register(ev.target.value))}
 if(state.guestVerifiedEmail&&!specialist){const input=root.querySelector('input[name=email]');if(input)input.value=state.guestVerifiedEmail;}
}
function recovery(){state.page='recover';auth('Reset your password','Enter the registered email. IPS automatically sends a one-use recovery link.',
 form('recovery',field('Registered email','email','email','you@example.com'),'Email recovery link'))}
function resendVerification(){state.page='resend';auth('Resend your verification link','Use the same email address you registered with.',
 form('resend-verification',field('Registered email','email','email','you@example.com'),'Resend verification email'))}
function tokenForm(kind){
 const params=new URLSearchParams(location.hash.slice(1)),token=params.get(kind)||'',mail=params.get('email')||'';
 const headline=kind==='verify'?'Verify your IPS email':kind==='invite'?'Accept your IPS staff invitation':kind==='guestconfirm'?'Verify your academic enquiry':kind==='contactverify'?'Verify your IPS written request':'Set a new password';
 const contents='<input type="hidden" name="token" value="'+e(token)+'"><input type="hidden" name="email" value="'+e(mail)+'">'+
 (['guestconfirm','contactverify'].includes(kind)?'<input type="hidden" name="reference" value="'+e(params.get('ref')||'')+'">':'')+
 (['recover','invite'].includes(kind)?field('New strong password','password','password','8+ characters, uppercase, number and symbol')+field('Confirm password','confirmPassword','password'):'');
 if(kind==='guestconfirm')state.guestVerification={email:mail,reference:params.get('ref')||''};
 state.page=kind;auth(headline,'This private link expires and can only be used once.',form(kind,contents,
 kind==='guestconfirm'?'Confirm my academic enquiry':kind==='contactverify'?'Verify my written request':kind==='verify'?'Verify my email':'Secure my account'),
 kind==='guestconfirm'?'<div class="action-row">'+buttonRoute('Resend quotation verification','guest-verification')+'</div>':'');
}
function departmentsForRole(a){
 if(a.role==='student')return [['overview','Overview'],['inbox','Inbox & messages'],['notifications','Updates'],
  ['quotes','My quotations'],['commissions','My academic work'],['billing','Billing'],['support','Support'],['profile','Profile']];
 if(a.role==='specialist')return [['overview','My work'],['inbox','Inbox & messages'],['notifications','Updates'],
  ['commissions','Assignments & files'],['worklogs','Work records'],['support','Support'],['profile','Profile']];
 if(a.role==='root')return [['overview','Command centre'],['inbox','Inbox & messages'],['contacts','Public contacts'],['queues','Department queues'],['notifications','Alerts & delivery'],
  ['quotes','Enquiries'],['students','Students'],['specialists','Specialists'],
  ['commissions','Academic jobs'],['quality','Quality review'],['root-students','Student workspace'],
  ['root-specialists','Specialist workspace'],['workforce','Team & managers'],
  ['finance','Finance'],['support','Support'],['audit','Audit'],['policies','Policy register'],['reports','Reports']];
 const t=[['overview','Overview'],['inbox','Inbox & messages'],['notifications',a.department==='communications'?'Updates & delivery':'Updates'],['queues','My queue']];
 if(['client_relations','specialist_network','governance'].includes(a.department))t.push(['contacts','Public contacts']);
 t.push(['support','Support']);
 if(a.department==='client_relations')t.push(['quotes','Enquiries'],['commissions','Academic jobs'],['students','Students']);
 if(a.department==='academic_delivery')t.push(['commissions','Academic jobs']);
 if(a.department==='specialist_network')t.push(['specialists','Specialists']);
 if(a.department==='quality_assurance')t.push(['quality','Quality review']);
 if(a.department==='finance')t.push(['finance','Finance']);
 if(a.department==='governance'&&a.role==='manager')t.push(['audit','Audit'],['policies','Policy register']);
 if(a.role==='manager')t.push(['workforce','My team']);
 return t;
}
async function openRootLens(accountId){
 if(state.account?.role!=='root')throw Error('Only Nyoro Root Admin can open another academic workspace.');
 let directory=state.rootDirectory;
 if(!directory.some(p=>p.id===accountId)){
  directory=(await api('/administration/people')).people;
 }
 const selected=directory.find(p=>p.id===accountId);
 if(!selected||!['student','specialist'].includes(selected.role)||!selected.verified||selected.status!=='active'||
   (selected.role==='specialist'&&!selected.approved))throw Error('Choose an active verified academic workspace from the IPS directory.');
 state.rootLens={account:selected,directory:directory.filter(p=>p.role===selected.role&&p.verified&&p.status==='active'&&(p.role!=='specialist'||p.approved))};
 state.tab='overview';state.page='workspace';state.opened='';state.error='';state.message='';
 history.replaceState(null,'','/root');
 render();
}
function work(){
 const activeEpoch=++workEpoch;
 const a=state.rootLens?.account||state.account;
 const tabs=departmentsForRole(a);
 if(!tabs.some(x=>x[0]===state.tab))state.tab='overview';
 const title=a.role==='root'?(state.tab==='overview'?'Nyoro · Root Administration':
  (tabs.find(x=>x[0]===state.tab)?.[1]||'Company management')):a.role==='student'?
 (state.firstLogin?'Welcome to IPS':'Welcome back')+', '+(a.username||'Student / Researcher'):
 a.role==='specialist'?a.name+' · Academic Specialist':a.name+' · '+(state.catalogue.departments.find(x=>x.id===a.department)?.name||'IPS Team');
 const rootDescriptions={
  overview:'Prioritize company-wide tasks, delayed client replies, assignment capacity, QA and accountable department queues.',
  inbox:'Review private company conversations and messages requiring an informed written reply.',
  contacts:'Respond to verified guest enquiries, Specialist appeals and confidential data-rights requests.',
  queues:'Inspect assigned responsibilities, workload age, unclaimed requests and exceptions across your departments.',
  notifications:'Track actual provider acceptance, bounces, failed notices and incident-recovery decisions.',
  quotes:'Review legitimate academic scope, accountable ownership, written prices and client responses.',
  students:'Manage private Student / Researcher accounts, recovery, access and case responsibilities.',
  specialists:'Review professional eligibility, signed agreements, capacity and Specialist account status.',
  commissions:'Coordinate each academic job with named owners, deadlines, source files and permitted work.',
  quality:'Authorize documented academic QA decisions and protect unreleased client documents.',
  'root-students':'Inspect an actual Student workspace under audited Root authority without impersonating consent.',
  'root-specialists':'Inspect an approved Specialist workspace while preserving that person’s identity and professional consent.',
  workforce:'Appoint accountable department managers, invite staff and govern individual authority.',
  finance:'Distinguish accepted quotes and proposed Specialist fees from real payments and issued receipts.',
  audit:'Review recorded company decisions, permissions and security-sensitive operations.',
  reports:'Compare company workload, overdue responsibilities and recorded completions without exposing private case contents.'
 };
 const oversight=state.rootLens?'<div class="root-assist"><div><span class="kicker">NYORO ROOT ADMINISTRATION / ASSISTED WORKSPACE</span><strong>Currently viewing '+e(a.role==='student'?'Student / Researcher':'Academic Specialist')+' · '+e(a.username||a.name)+'</strong><p>Operating under Nyoro Root authority. Every assisted action is audited.</p></div><div class="root-assist-controls"><label class="field">Switch '+e(a.role==='student'?'Student':'Specialist')+' without another login<select data-root-target>'+state.rootLens.directory.map(p=>'<option value="'+e(p.id)+'"'+(p.id===a.id?' selected':'')+'>'+e(p.username||p.name)+' · '+e(p.id)+'</option>').join('')+'</select></label>'+b('Return to Nyoro Root','root-lens-exit','','primary')+'</div></div>':'';
 shell('<div class="workspace"><aside class="sidebar"><div class="nav-label">IPS ACADEMIC COMPANY</div>'+tabs.map(t=>navData(t[0],t[1],state.tab)).join('')+
 '</aside>'+
 '<main class="workmain">'+oversight+
 '<details class="workspace-mobile-menu"><summary>Workspace menu · '+e(tabs.find(t=>t[0]===state.tab)?.[1]||'Overview')+'</summary>'+
 '<nav aria-label="Workspace sections">'+tabs.map(t=>navData(t[0],t[1],state.tab)).join('')+'</nav></details>'+
 '<div class="toolbar">'+b('← Back','back','','back-btn')+'<span class="subtle">'+e(a.role==='root'?'ROOT ADMIN':a.role==='student'?'STUDENT WORKSPACE':a.role==='specialist'?'SPECIALIST WORKSPACE':'IPS TEAM')+' / '+e(state.tab.replaceAll('-',' '))+'</span></div><div class="work-title"><span class="kicker">IPS ACADEMIC SERVICES / '+e(state.tab.toUpperCase())+'</span><h1>'+e(title)+'</h1><p>'+e(a.role==='root'?(rootDescriptions[state.tab]||rootDescriptions.overview):
 a.role==='student'?'Your confidential academic support, reviewed quotations and secure work history.':
 a.role==='specialist'?'Your professional academic assignments, approvals, submissions and IPS coordination.':
 'Manage real academic-service responsibilities and clients within your approved authority.')+'</p></div>'+flash()+
 '<div id="workbody" aria-live="polite"><div class="boot">Loading real academic company records…</div></div></main></div>');
 void loadTab(activeEpoch);
}
const realActivityChart=metrics=>{
 const bars=[['Enquiries',metrics.enquiries],['Commissions',metrics.academicCommissions],['Support',metrics.support],['Alerts',metrics.alerts]].map(([label,count])=>[label,Math.max(0,Number(count)||0)]);
 const max=Math.max(1,...bars.map(x=>x[1]));
 return '<section class="panel activity-visual" aria-label="Real academic operations visualization"><span class="kicker">LIVE COMPANY ACTIVITY</span><h2>Academic operations at a glance</h2><p>Recorded counts from the actual authenticated IPS database; no fabricated performance statistics.</p>'+
 '<svg viewBox="0 0 680 224" role="img" aria-label="Bar chart of academic enquiries, commissions, support cases and private alerts">'+
 '<g stroke="#496477" stroke-width="1"><path d="M35 40H650 M35 85H650 M35 130H650 M35 175H650"/></g>'+
 bars.map(([label,count],i)=>{const x=80+i*158,h=Math.max(2,Math.round(130*count/max)),y=175-h;
 return '<rect x="'+x+'" y="'+y+'" width="61" height="'+h+'" rx="6" fill="'+(i%2?'#9fc9c1':'#d6b47b')+'"/>'+
 '<text x="'+(x+30)+'" y="'+(y-9)+'" text-anchor="middle" fill="#eeddbb" font-size="16" font-weight="700">'+count+'</text>'+
 '<text x="'+(x+30)+'" y="202" text-anchor="middle" fill="#d7e4e7" font-size="12">'+label+'</text>'}).join('')+'</svg></section>';
};
const kpi=(name,count,sub)=>'<div class="metric"><span>'+e(name)+'</span><strong>'+e(count)+'</strong><small>'+e(sub)+'</small></div>';
// Busy company inboxes remain searchable and paginated without lost keyboard focus.
const workListTools=(items,search='')=>'<div class="worklist-tools"><label class="field">Search this worklist'+
 '<input type="search" data-work-search value="'+e(search)+'" placeholder="Search case, person, service or department" autocomplete="off"></label>'+
 '<label class="field">Filter status<select data-work-status><option value="all">All statuses</option>'+
 [...new Set(items.map(x=>String(x.status||'pending')))].sort().map(x=>
 '<option value="'+e(x)+'">'+e(x.replaceAll('_',' '))+'</option>').join('')+
 '</select></label><span class="worklist-count" data-work-count aria-live="polite"></span></div>';
const workListPager=()=>'<div class="worklist-pager"><span class="worklist-count" data-work-page></span>'+
 b('Previous page','work-prev','','quiet')+b('Next page','work-next','','quiet')+'</div>';
function filterWorklist(reset=false){
 const box=root.querySelector('[data-work-search]');if(!box)return;
 if(reset)state.workPage=0;
 const term=box.value.trim().toLowerCase();
 const status=root.querySelector('[data-work-status]')?.value||'all';
 const rows=[...root.querySelectorAll('[data-work-row]')],per=14;
 const matches=rows.filter(x=>(!term||(x.dataset.workSearch||'').toLowerCase().includes(term))&&
  (status==='all'||x.dataset.workStatus===status));
 const pages=Math.max(1,Math.ceil(matches.length/per));
 state.workPage=Math.min(state.workPage,pages-1);
 const visible=new Set(matches.slice(state.workPage*per,(state.workPage+1)*per));
 for(const row of rows)row.hidden=!visible.has(row);
 const first=matches.length?state.workPage*per+1:0,last=Math.min(matches.length,(state.workPage+1)*per);
 const count=root.querySelector('[data-work-count]');
 if(count)count.textContent='Showing '+first+'–'+last+' of '+matches.length+' matching · '+rows.length+' total';
 const page=root.querySelector('[data-work-page]');
 if(page)page.textContent='Page '+(state.workPage+1)+' of '+pages;
 const prev=root.querySelector('[data-action=work-prev]'),next=root.querySelector('[data-action=work-next]');
 if(prev)prev.disabled=state.workPage===0;
 if(next)next.disabled=state.workPage>=pages-1;
}
const record=(heading,desc,id,stage,buttons='',decision='')=>'<article class="record"><div><h3>'+e(heading)+'</h3><p>'+e(short(desc))+'</p>'+(decision?'<p class="record-decision pre-wrap"><strong>Finance decision:</strong> '+e(decision)+'</p>':'')+'<small class="subtle">'+e(id)+'</small></div><aside>'+stat(stage)+buttons+'</aside></article>';
async function loadTab(activeEpoch){
 const a=state.rootLens?.account||state.account,tab=state.tab;
 const target=root.querySelector('#workbody');if(!target)return;
 const reportFocus=state.reportFocus;state.reportFocus='';
 const rootAssisted=!!state.rootLens,canSimulate=!rootAssisted||state.isEvaluation;
 try{
 let html='';
 if(tab==='overview'){
  const d=await api('/academic/dashboard'),m=d.metrics;
  const responsible=['root','manager','staff'].includes(a.role)?
   (await api('/administration/queues')).queues:[];
  const oldest=responsible.flatMap(q=>q.items.map(item=>({
   ...item,queueName:q.name,department:q.department})))
   .sort((x,y)=>new Date(x.createdAt||0)-new Date(y.createdAt||0)).slice(0,8);
  html='<div class="metrics">'+kpi('Enquiries',m.enquiries,'Academic requests')+
   kpi('Academic jobs',m.academicCommissions,'Jobs you can access')+
   kpi('Support',m.support,'Written support')+
   kpi('Updates',m.alerts,'Unread alerts')+'</div>'+
   (responsible.length?panel('Work requiring action now',
     'Genuine outstanding tasks, oldest first. Totals are read from the complete database; this preview lists the oldest records from departmental queues.',
     '<p><strong>'+e(responsible.reduce((sum,q)=>sum+q.count,0))+
     '</strong> records across accountable department queues.</p>'+
     (oldest.length?'<div class="small-list">'+oldest.map(x=>
      '<article class="inbox-row"><div><span class="kicker">'+e(x.queueName)+
      '</span><h3>'+e(x.service||'Academic request')+
      '</h3><p>'+e(x.subject||'Pending company action')+' · '+date(x.createdAt)+
      '</p></div><div>'+stat(x.stage||x.status)+'</div></article>').join('')+'</div>':
      empty('No overdue or pending departmental work in the current queue.'))+
     '<div class="case-actions">'+b('Open actionable queues','tab-queues','','primary')+'</div>'):'')+
   '<div class="ops-grid">'+
   panel(a.role==='student'?'Your next step':a.role==='specialist'?'Your assignments':'Quick workspace actions','',
    '<div class="case-actions">'+(a.role==='student'?buttonRoute('Request a quote','quote','primary')+
      b('Open my academic work','tab-commissions'):
     a.role==='specialist'?b('View assignments & files','tab-commissions','','primary')+
      b('Open inbox','tab-inbox'):
      b('Open inbox','tab-inbox','','primary')+
      b('Academic jobs','tab-commissions'))+'</div>')+
   panel('Messages & files','Find academic conversations, uploaded documents and delivery in the relevant job.',
    '<div class="case-actions">'+b('Go to inbox','tab-inbox','','primary')+
    b('Open academic jobs','tab-commissions')+'</div>')+
   (a.role==='root'?panel('People & staffing','Students and Specialists are managed separately.',
    '<div class="case-actions">'+b('Manage Students','tab-students')+
     b('Manage Specialists','tab-specialists')+b('Team','tab-workforce')+'</div>')+
    panel('Company reports','Compare department workload, overdue responsibilities and completed academic jobs.',
     '<div class="case-actions">'+b('Open Reports','tab-reports','','primary')+'</div>'):'')+'</div>';
 }else if(tab==='policies'&&!rootAssisted){
  html=await policyRegisterView(a);
 }else if(tab==='reports'&&a.role==='root'&&!rootAssisted){
  const [report,capacity]=await Promise.all([
   api('/administration/reports?days='+state.reportDays),
   api('/administration/report-capacity?days='+state.reportDays).catch(()=>null)
  ]);
  const utc=value=>new Date(value).toISOString().replace('T',' ').slice(0,16)+' UTC';
  const days=[7,30,90].map(d=>'<button type="button" class="small '+(d===report.days?'primary':'quiet')+
   '" data-action="report-period" data-id="'+d+'" aria-pressed="'+(d===report.days)+'">Last '+d+' days</button>').join('');
  const summary=(name,count,label,attention,description)=>panel(name,description,
   '<p><strong>'+e(count)+'</strong> '+e(label)+'</p><p><strong>'+e(attention.count)+'</strong> '+e(attention.label)+'</p>');
  html=panel('Completed academic jobs','Recorded Student acceptance only. This is not a payment or revenue report.',
   '<div class="case-actions" role="group" aria-label="Completion reporting period">'+days+'</div>'+
   '<p class="subtle">'+e(utc(report.since))+' to '+e(utc(report.asOf))+'</p>'+
   '<p class="report-total"><strong>'+e(report.completedInPeriod)+'</strong> accepted deliveries in this period</p>'+
   (report.completedWithoutDate?'<p>'+e(report.completedWithoutDate)+' completed jobs have no recorded completion date and are excluded from the period.</p>':'')+
   '<div class="case-actions">'+b('Refresh report','report-refresh','','small quiet')+'</div>')+
   panel('Current operating workload','Current counts across all records, not limited to the rows shown in the queues. The completion period above does not change this snapshot.',
    '<p class="subtle">Checked '+e(utc(report.asOf))+' · Categories may overlap. Do not add them to estimate unique cases.</p>'+
    '<div class="case-actions">'+b('Open actionable queues','tab-queues','','primary')+'</div>')+
   '<div class="ops-grid">'+[
    summary('Client Relations · Intake',report.intake.total,'new enquiries',{count:report.intake.overdue,label:'past the 10-minute intake target'},'Written requests waiting for first review.'),
    summary('Academic Delivery',report.delivery.total,'in the active delivery stages',{count:report.delivery.overdue,label:'past an agreed delivery date'},report.delivery.waitingAssignment+' await assignment to a Specialist.'),
    summary('Quality Assurance',report.quality.total,'waiting for quality review',{count:report.quality.overdue,label:'waiting more than 24 hours'},'Unreleased academic work awaiting independent review.'),
    summary('Client Relations · Follow-up',report.studentDecision.total,'awaiting Student decision',{count:report.studentDecision.overdue,label:'waiting more than 24 hours'},'Released documents. A late reply does not count as acceptance.'),
    summary('Student and Specialist Support',report.support.total,'open support cases',{count:report.support.overdue,label:'open and unchanged for more than 4 hours'},'Ordinary and confidential support are combined as counts only.'),
    panel('Communications','Failed, suppressed or uncertain written delivery that needs attention.',
     '<p><strong>'+e(report.communications.deliveryExceptions)+'</strong> delivery exceptions</p>')
   ].join('')+'</div>'+(
    capacity?panel('Demand, staffing and storage planning',
     'Measured activity for two equal reporting periods. This is a planning view, not a staffing promise or infrastructure forecast.',
     '<p data-ips-capacity-status="ready" class="subtle">Prior: '+e(utc(capacity.priorStart))+' to '+e(utc(capacity.currentStart))+
     ' · Current: '+e(utc(capacity.currentStart))+' to '+e(utc(capacity.asOf))+'</p>'+
     '<p><strong>'+e(capacity.demand.current)+'</strong> enquiries in the current period; <strong>'+e(capacity.demand.prior)+
     '</strong> in the prior period. Includes guest requests and requests not yet accepted.</p>'+
     (capacity.demand.unclassifiedCurrent||capacity.demand.unclassifiedPrior?
      '<p>Enquiries without a recognised service: '+e(capacity.demand.unclassifiedCurrent)+' current; '+e(capacity.demand.unclassifiedPrior)+' prior.</p>':'')+
     '<p><strong>'+e(capacity.specialistPool.openSlots)+'</strong> open declared slots across <strong>'+
     e(capacity.specialistPool.withOpenSlots)+'</strong> eligible Specialists. Run the existing case feasibility check before offering work.</p>'+
     '<details><summary>Compare demand and declared availability by service</summary>'+
     '<p class="subtle">Service rows overlap. A request can cover more than one service and a Specialist can be eligible for several. Do not add rows together.</p>'+
     '<ul>'+capacity.byService.map(s=>'<li><strong>'+e(s.name||s.id)+'</strong>: '+e(s.requests)+' current and '+
      e(s.previousRequests)+' prior enquiries; '+e(s.openSlots)+' declared slots across '+e(s.specialistsWithOpenSlots)+' Specialists.</li>').join('')+
     '</ul></details><p><strong>'+e(capacity.storage.files)+'</strong> stored files; <strong>'+e(capacity.storage.logicalBytes)+
     '</strong> logical bytes. Retained files uploaded in the current period: '+e(capacity.storage.retainedUploads.current.bytes)+
     ' bytes; prior period: '+e(capacity.storage.retainedUploads.prior.bytes)+' bytes.</p>'+
     (!capacity.storage.unmeasuredFiles&&capacity.storage.retainedUploads.current.bytes>0&&
      Number.isSafeInteger(capacity.storage.logicalBytes+capacity.storage.retainedUploads.current.bytes)?
      '<p><strong>Planning example:</strong> If the same retained upload volume is added in the next '+
       e(capacity.days)+' days and nothing is removed, logical storage would be '+
       e(capacity.storage.logicalBytes+capacity.storage.retainedUploads.current.bytes)+' bytes.</p>':'')+
     (capacity.storage.unmeasuredFiles?'<p>'+e(capacity.storage.unmeasuredFiles)+' files have no valid length and are excluded.</p>':'')+
     '<p class="subtle">Logical file bytes exclude deleted files, database overhead and backups. No provider quota, net growth or time-to-full is inferred.</p>'):
    panel('Demand, staffing and storage planning','Indicators are currently unavailable. Queue and delivery reports above are still available.','')
   );
 }else if(tab==='inbox'){
  const lookup=new URLSearchParams({page:String(state.inboxPage),
   pageSize:'50',search:state.inboxQuery});
  const d=await api('/operations/inbox?'+lookup.toString());
  if(!state.inboxQuery&&state.inboxPage===1&&!rootAssisted&&
   (a.role==='root'||(['manager','staff'].includes(a.role)&&a.department==='communications'))){
   const conversations=await api('/communications/telegram/threads');
   d.inbox.push(...conversations.threads.map(x=>({type:'telegram',id:x.accountId,
    subject:'Telegram · '+x.label,service:'Verified IPS chat'+(x.unread?' · '+x.unread+' unread':''),
    status:x.linked?'connected':'unlinked',updatedAt:x.updatedAt})));
   d.inbox.sort((x,y)=>new Date(y.updatedAt)-new Date(x.updatedAt));
  }
  if(state.opened?.startsWith('TG:'))html=await telegramDetail(state.opened.slice(3));
  else if(state.opened?.startsWith('DM-'))html=await dmDetail(state.opened,a);
  else html=panel('Inbox & conversations','Search the full authorised IPS inbox, not just recently loaded records. Telegram linked chats are shown on the newest page.',
   '<div class="case-actions">'+b('Search all company messages','inbox-search','','small primary')+
   b('Clear full search','inbox-clear','','small')+'</div>'+
   '<p class="subtle">Page '+d.page+' · '+d.total+
   ' authorised company records available across full database search. Additional verified Telegram threads appear on the newest page.</p>'+
   (d.inbox.length?workListTools(d.inbox,state.inboxQuery)+
   '<div class="small-list worklist-rows">'+d.inbox.map(x=>
    '<article class="inbox-row" data-work-row data-work-status="'+e(x.status||'pending')+
    '" data-work-search="'+e([x.type,x.id,x.service,x.subject,x.status].filter(Boolean).join(' '))+'">'+
    '<div><span class="kicker">'+e(x.type)+' · '+e(x.service||'IPS')+'</span>'+
    '<h3>'+e(x.subject||'Academic case')+'</h3><p>'+e(x.id)+' · '+date(x.updatedAt)+'</p></div>'+
    '<div class="case-actions">'+stat(x.status)+b('Open','inbox-open',x.type+'::'+x.id,'primary')+
    '</div></article>').join('')+'</div>'+workListPager():
   empty('Nothing waiting in your IPS inbox. New written correspondence will appear here.'))+
   '<div class="case-actions">'+(d.hasPrevious?b('Newer company records','inbox-prev','','small'):'')+
   (d.hasNext?b('Older company records','inbox-next','','small'):'')+'</div>');
 }else if(tab==='queues'){
  const d=await api('/administration/queues');
  const rows=d.queues.flatMap(q=>q.items.map(x=>({...x,departmentId:q.department,
   departmentName:q.name,status:x.stage||'pending'})));
  const summary='<div class="metrics">'+d.queues.map(q=>kpi(q.name,q.count,
   q.items.length<q.count?'Showing '+q.items.length+' oldest items':'All visible items')).join('')+'</div>';
  html=summary+panel('Department queues','Real total counts, responsible departments and individual tasks. Lists display the oldest 50 records per queue; do not mistake them for the full company.',
   rows.length?workListTools(rows)+
   '<div class="small-list worklist-rows">'+rows.map(x=>
    '<article class="inbox-row" data-work-row data-work-status="'+e(x.status)+
    '" data-work-search="'+e([x.departmentName,x.service,x.subject,x.id,x.stage].filter(Boolean).join(' '))+'">'+
    '<div><span class="kicker">'+e(x.departmentName)+'</span>'+
    '<h3>'+e((x.service||'Academic case')+' · '+(x.subject||'Case needing attention'))+'</h3><p>'+e(x.id)+'</p>'+
    (x.attention?'<p class="subtle">'+e(x.attention)+'</p>':'')+'</div>'+
    '<div class="case-actions">'+stat(x.status)+
    (x.type==='telegram'?b('Open conversation','queue-telegram',x.accountId,'primary'):
     x.type==='support_alert'?b('Open support follow-up','queue-support',x.supportCaseId,'primary'):
     x.type==='delivery'||x.type==='alert'?b('Review exceptions','queue-notifications',x.id,'primary'):
     x.type==='specialist'?b('Review application','queue-specialist',x.id,'primary'):
     x.type==='contact'?b('Open written request','queue-contact',x.id,'primary'):
     x.type==='support'?b(x.confidential?'Open confidential review':'Open support case','queue-support',x.id,'primary'):
     !x.ownerId&&a.role!=='root'&&a.department===x.departmentId&&
      ['academic_delivery','quality_assurance'].includes(x.departmentId)?
      b('Claim and open','queue-claim',x.id,'primary'):
      b('Open work','queue-open',x.id,'primary'))+
    '</div></article>').join('')+'</div>'+workListPager():
   empty('No pending tasks for this department.'));
 }else if(tab==='contacts'){
  const d=await api('/administration/public-contacts?page='+state.contactPage);
  const summaries=d.cases||[];
  if(state.opened){
   const item=(await api('/administration/public-contacts/'+encodeURIComponent(state.opened))).case;
   const serious=item.category==='serious_complaint',accountSecurity=item.seriousReview?.kind==='account_compromise';
   const canRespond=serious?item.assignedTo===a.id&&!(item.seriousReview?.excludedActorIds||[]).includes(a.id)&&![a.email,a.id].some(x=>typeof x==='string'&&x.toLowerCase()===item.email.toLowerCase()):a.role==='root'||item.assignedTo===a.id;
   const contactCoverage=serious?a.role==='root'&&!item.replyPending?await api('/administration/public-contacts/'+encodeURIComponent(item.id)+'/coverage'):null:['root','manager'].includes(a.role)&&item.status==='open'?
    await api('/administration/public-contacts/'+encodeURIComponent(item.id)+'/coverage'):null;
   html=panel('Verified written contact · '+item.id,
    'IPS accepted the request after the sender verified email ownership. Keep correspondence confidential and in writing.',
    '<p><strong>Category:</strong> '+e(accountSecurity?'Suspected account access':item.category.replaceAll('_',' '))+
    ' · <strong>Status:</strong> '+e(item.status)+
    ' · <strong>Responsible:</strong> '+e(item.assignedTo||'Not yet assigned')+'</p>'+
    '<p><strong>Reply email:</strong> '+e(item.email)+'</p>'+
    '<h3>'+e(item.subject)+'</h3><p>'+e(item.message)+'</p>'+
    (item.replies||[]).map(x=>'<div class="message"><small>'+date(x.at)+
     ' · IPS written reply · '+e(x.status||'historical reply')+'</small><p>'+e(x.message)+'</p></div>').join('')+
    (!serious&&item.status==='open'&&!item.assignedTo?
     b('Claim this written request','contact-claim',item.id,'primary'):'')+
    (!serious&&contactCoverage?.employees.length?'<details class="optional-root-tools"><summary>Transfer this written request</summary>'+
     form('contact-handoff','<input type="hidden" name="contactId" value="'+e(item.id)+'">'+
      options('Responsible employee','assigneeId',contactCoverage.employees.map(x=>[x.id,x.name+' · '+x.role]))+
      textarea('Reason','reason','Document why this correspondence changes owner'),'Transfer responsibility')+'</details>':'')+
    (serious?panel(accountSecurity?'Independent account security review':'Independent serious complaint review',accountSecurity?'A verified safe reply address is not proof of ownership of the affected account. This report cannot change passwords or sessions.':'Preserve the verified original report. Only an unimplicated assigned reviewer may determine and communicate the outcome.',
     '<p><strong>Investigation:</strong> '+e(item.seriousReview?.reviewStatus||'pending')+'</p>'+
     (item.seriousReview?.outcome?'<p><strong>Recorded outcome:</strong> '+e(item.seriousReview.outcome.summary)+'</p>':'<p>No investigation conclusion is recorded.</p>')+
     (a.role==='root'&&contactCoverage?.employees.length?form('contact-allocate-complaint',
      '<input type="hidden" name="contactId" value="'+e(item.id)+'">'+
      options('Independent reviewer','assigneeId',contactCoverage.employees.map(x=>[x.id,x.name+' · '+x.role]))+
      field('Implicated account reference (if identified)','implicatedActorId','text','Account ID',false)+
      textarea('Conflict assessment','reason','Document why the selected reviewer is independent')+
      '<label class="field"><input type="checkbox" name="conflictChecked" required> I checked the selected reviewer is not the complainant or an implicated participant.</label>',
      'Allocate independent complaint reviewer'):'')+
     (canRespond&&!item.replyPending?form('contact-serious-review','<input type="hidden" name="contactId" value="'+e(item.id)+'"><input type="hidden" name="reviewVersion" value="'+e(item.seriousReview?.outcome?.version||0)+'">'+
      textarea('Reviewed facts, reasoned outcome and next steps','summary','Record the actual reviewed facts; do not presume an allegation is proven'),'Record complaint outcome'):'')+
     (item.seriousReview?.reviewStatus==='reviewed'?'<p class="subtle">The investigation outcome is recorded separately from written delivery. Send an appropriate factual response below; provider acceptance is not evidence that the sender read it.</p>':'')
    ):'')+
    (item.category==='general'?panel('Academic service classification','A recommendation does not approve an academic scope or create a quotation. Reply separately in writing.',
     (item.classification?'<p><strong>Current decision:</strong> '+e(item.classification.decision.replaceAll('_',' '))+' · '+e(item.classification.serviceName||item.classification.serviceId||'No service selected')+'</p><p>'+e(item.classification.reason)+'</p>':'<p>No service classification has been recorded.</p>')+
     (item.classificationHistory||[]).map(x=>'<div class="message"><small>Decision '+e(x.version)+' · '+date(x.at)+' · '+e(x.by)+'</small><p>'+e(x.decision.replaceAll('_',' '))+' · '+e(x.serviceName||x.serviceId||'No service selected')+' · '+e(x.reason)+'</p></div>').join('')+
     (canRespond&&!item.replyPending&&['open','replied'].includes(item.status)?form('contact-classify',
      '<input type="hidden" name="contactId" value="'+e(item.id)+'"><input type="hidden" name="classificationVersion" value="'+e(item.classification?.version||0)+'">'+
      options('Classification outcome','decision',[['clarification_needed','Further clarification needed'],['recommend_service','Recommend an academic service'],['outside_scope','Outside permitted IPS services']])+
      options('Recommended service (only for a recommendation)','serviceId',[['','No service selected'],...selectService()])+
      textarea('Classification reasoning','reason','Explain the recommendation or what needs clarification'),'Record service classification'):'')
    ):'')+
    (item.category==='privacy_request'&&(a.role==='root'||a.role==='manager'&&a.department==='governance'&&canRespond)?panel('Privacy review','A written decision is separate from delivery. This action never erases any record.',
     (item.privacyReview?'<p>'+e(item.privacyReview.decision==='received_record_ready'?'Reviewed IPS correspondence ready':item.privacyReview.decision)+' · '+e(item.privacyReview.summary)+'</p>':'')+
     form('privacy-review','<input type="hidden" name="contactId" value="'+e(item.id)+'"><input type="hidden" name="reviewVersion" value="'+e(item.privacyReview?.version||0)+'">'+
      options('Review outcome','decision',[
       ['further_review','Further review required'],
       ...(item.accountRequest&&['access','portability'].includes(item.rightType)?[['copy_ready','Approve limited profile and submitted briefs copy']]:[]),
       ...(item.rightType==='erasure'?[['retention_assessment','Record retention assessment (no deletion)']]:[])
      ])+textarea('Account-holder-facing outcome','summary','Explain the reviewed decision, scope and next steps')+
      field('Internal evidence reference (required for retention assessment)','evidence','text','Reviewed retention evidence reference',false),'Record reviewed outcome')):'')+
    (item.category==='privacy_request'&&item.rightType==='access'&&item.accountRequest&&
     (a.role==='root'||a.role==='manager'&&a.department==='governance'&&canRespond)?privacyRecordPanel(item,a):'')+
    (item.category==='privacy_request'&&item.rightType==='erasure'&&item.accountRequest&&
     item.privacyReview?.decision==='retention_assessment'&&
     (a.role==='root'||a.role==='manager'&&a.department==='governance'&&canRespond)?retentionPlanPanel(item,a):'')+
    (state.catalogue.accountClosureRehearsal&&a.role==='root'&&item.rightType==='closure'&&item.accountRequest?
     panel('Fictional account closure', 'Closing stops workspace access. It does not erase any records. Use verified Contact IPS to exercise data rights after closure.',
      item.closureOutcome?'<p>Workspace closed; business records retained.</p>':
      item.status==='open'?form('privacy-close-retained','<input type="hidden" name="contactId" value="'+e(item.id)+'">'+
       textarea('Closure decision and reason','reason','Confirm which business obligations were resolved')+
       field('Internal evidence reference','evidence','text','Evidence for the approved decision')+
       '<label class="field"><input type="checkbox" name="reviewed" required> I reviewed consent, existing obligations, and the retained records.</label>',
       'Close fictional account and retain records'):''):'')+
    (item.replyNeedsResolution&&a.role==='root'?form('contact-delivery-resolution',
     '<input type="hidden" name="contactId" value="'+e(item.id)+'">'+
     textarea('Delivery investigation and safe next action','reason','Document the verified provider exception and follow-up decision'),'Review exception without resending'):'')+
    (item.replyPending?'<p class="next-action">A written response is recorded and awaiting delivery reconciliation. Do not resend it.</p>':canRespond&&(!accountSecurity||item.seriousReview.reviewStatus==='reviewed')?form('contact-reply',
      '<input type="hidden" name="contactId" value="'+e(item.id)+'">'+
      '<input type="hidden" name="requestId" value="'+e(crypto.randomUUID())+'">'+
      textarea('Written response','message',
       'Write a factual reply without copying confidential documents into email'),
      'Queue reply to verified sender'):(serious?'<p>Only the assigned independent reviewer may respond.</p>':'<p>Claim this request before responding on behalf of IPS.</p>'))+
    '<div class="case-actions">'+b('← Back to written contacts','contact-close')+'</div>');
  }else html=panel('Public written contacts',
   'Verified guest enquiries, Specialist appeals, data-rights requests and independently allocated serious complaints belong to accountable departments.',
   '<p>'+e(d.total)+' matching written requests · Page '+e(d.page)+'</p>'+
   (summaries.length?summaries.map(x=>
    record(x.subject,x.category.replaceAll('_',' ')+' · '+x.email+
     ' · '+(x.assignedTo?'Assigned':'Needs owner'),x.id,x.status,
     b('Open request','contact-open',x.id,'small primary'))).join(''):
    empty('No verified written requests assigned to this department.'))+
   '<div class="case-actions">'+(d.hasPrevious?b('Previous requests','contact-prev'):'')+
   (d.hasNext?b('More requests','contact-next'):'')+'</div>');
 }else if(tab==='quotes'){
  if(state.opened)html=await quoteDetail((await api('/academic/quotes/'+encodeURIComponent(state.opened))).quote,a);
  else {const d=await api('/academic/quotes');html=(a.role==='student'?panel('New academic request','',
   '<div class="case-actions">'+(canSimulate?buttonRoute('Request a quotation','quote','primary'):'')+
   (!rootAssisted?form('claim-quote',field('Existing enquiry reference','reference','text','IPS-Q-…'),'Link existing enquiry'):'')+
   '</div>'):'')+
   panel('Find a retained enquiry','Open an authorized enquiry by its exact reference, including older records outside the recent list.',form('open-academic-reference','<input type="hidden" name="recordKind" value="quote">'+field('Enquiry reference','reference','text','IPS-Q-…'),'Retrieve retained quotation'))+
   panel(a.role==='student'?'Your quotations':'Academic enquiries','Review scope, quotation and messages in one record.',
    d.quotes.length?'<div class="small-list">'+d.quotes.map(q=>
     record(q.subject+' · '+q.serviceName,q.requirements,q.id,q.status,
      (a.role==='student'&&q.status==='offered'&&canSimulate?
       b('Review written quotation','quote-detail',q.id,'primary'):
       b(q.status==='received'&&['root','manager'].includes(a.role)?
          'Review enquiry':q.status==='scoped'&&['root','manager'].includes(a.role)?
          'Prepare quotation':'Open enquiry',
        'quote-detail',q.id,'primary')))).join('')+'</div>':
     empty('No academic enquiries yet.'))+
    '';}
 }else if(tab==='commissions'||tab==='quality'){
  if(state.opened)html=await commissionDetail((await api('/academic/commissions/'+encodeURIComponent(state.opened))).commission,a);
  else {const d=await api('/academic/commissions');
  const items=tab==='quality'?d.commissions.filter(x=>['qa_pending','correction_requested','client_delivery'].includes(x.status)):d.commissions;
  html=(a.role==='specialist'&&!rootAssisted?(
   await api('/academic/assignment-offers')).offers.map(o=>
    panel('New Specialist assignment offer','Review the permitted scope, your fee and delivery time before committing your capacity.',
     '<p><strong>'+e(o.serviceName)+'</strong> · '+e(o.subject)+'</p>'+
     (o.requiredTools?.length?'<p><strong>Required software:</strong> '+e(o.requiredTools.join(', '))+'</p>':'')+
     '<p><strong>Agreed fee if accepted:</strong> '+price(o.feeMinor)+
     ' · <strong>Deadline:</strong> '+e(o.deadline||'To be agreed')+'</p>'+
     '<p>'+e(o.deliverables)+'</p><p><strong>Terms:</strong> '+e(o.terms)+'</p>'+
     form('assignment-decision',
      '<input type="hidden" name="commissionId" value="'+e(o.id)+'">'+
      '<input type="hidden" name="offerVersion" value="'+e(o.offerVersion)+'">'+
      options('Your response','decision',[['accept','Accept assignment and stated fee'],['decline','Decline without a penalty']])+
      field('Reason if declining','reason','text','Provide a brief reason when declining',false),
      'Send my decision'))).join(''):'')+
   panel('Find a retained academic job','Open an authorized job by its exact reference, including completed records outside the recent list.',form('open-academic-reference','<input type="hidden" name="recordKind" value="commission">'+field('Academic job reference','reference','text','IPS-A-…'),'Retrieve retained job'))+
   panel(tab==='quality'?'Quality review':'Academic jobs',
   'Open any job to manage its messages, instructions, assigned work and files.',
   items.length?'<div class="small-list">'+items.map(p=>record(
     p.subject+' · '+p.serviceName,
     'Updated '+date(p.updatedAt),p.id,p.status,
     b('Open job','commission-open',p.id,'primary')+
     (a.role==='root'&&!state.rootLens?rootTakeoverButton(p):''))).join('')+'</div>':
     empty('No academic jobs in this view.'))+
   '';}
 }else if(['students','specialists','root-students','root-specialists','workforce'].includes(tab)){
  if(state.directoryTab!==tab){
   state.directoryTab=tab;state.directoryPage=1;
   state.directoryQuery='';state.directoryStatus='all';
  }
  const role=tab==='root-students'||tab==='students'?'student':
    tab==='root-specialists'||tab==='specialists'?'specialist':'employee';
  const lookup=new URLSearchParams({page:String(state.directoryPage),pageSize:'100'});
  if(role!=='employee')lookup.set('role',role);
  if(state.directoryQuery)lookup.set('search',state.directoryQuery);
  if(state.directoryStatus!=='all')lookup.set('status',state.directoryStatus);
  const d=await api('/administration/people?'+lookup.toString());
  const people=d.people.filter(p=>role==='employee'?['manager','staff'].includes(p.role):p.role===role);
  state.rootDirectory=people;
  const rootLensList=tab==='root-students'||tab==='root-specialists';
  const invite=['root','manager'].includes(a.role)&&tab==='workforce'?
   panel(a.role==='root'?'Create a department manager':'Invite department staff','',
    form('staff-invite',field('Full professional name','name')+
    field('Verified work email','email','email')+
    (a.role==='root'?options('Department','department',state.catalogue.departments.map(x=>[x.id,x.name])):''),
    'Email invitation')):'';
  const labels={student:'Students / Researchers',specialist:'Academic Specialists',employee:'Managers & staff'};
  html=invite+panel(rootLensList?'Select a workspace':labels[role],
   rootLensList?'Open the actual workspace under Nyoro’s accountable Root session.':'Separate people directories with straightforward management.',
   '<div class="directory-toolbar"><label class="field">Search<input type="search" data-directory-search placeholder="Name, username or email" value="'+e(state.directoryQuery)+'" autocomplete="off"></label>'+
   '<label class="field">Status<select data-directory-status>'+
   [['all','All statuses'],['active','Active'],['pending_review','Pending approval'],['suspended','Suspended'],['disabled','Offboarded'],['rejected','Rejected'],['invited','Invited']].map(([value,label])=>
    '<option value="'+e(value)+'"'+(state.directoryStatus===value?' selected':'')+'>'+e(label)+'</option>').join('')+'</select></label></div>'+
   '<div class="case-actions">'+b('Search directory','directory-apply','','small primary')+
   b('Clear search','directory-clear','','small')+'</div>'+
   '<p class="subtle">Showing '+people.length+' of '+d.total+
   ' matching accounts · Page '+d.page+'.</p>'+
   (people.length?'<div class="table-wrap"><table class="table directory-table"><thead><tr><th>Account</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+
   people.map(p=>'<tr data-directory-row data-status="'+e(p.status)+'" data-search="'+e((p.username||p.name||'')+' '+p.email)+'"><td><b>'+e(p.username||p.name||'Private account')+'</b><small>'+e(p.email)+'</small></td>'+
   '<td>'+e(p.role==='student'?'Student / Researcher':p.role==='specialist'?'Specialist':p.role)+'</td>'+
   '<td>'+stat(p.verified?p.status:'unverified')+
   (p.role==='specialist'?'<small>'+e(p.specialistAgreementVersion===state.catalogue.specialistAgreement.version?
    'Agreement signed':'Agreement required')+'</small>':'')+'</td><td><div class="actions">'+
   (a.role==='root'&&['student','specialist'].includes(p.role)&&p.verified&&p.status==='active'?
    b('Open workspace','root-lens-open',p.id,'small primary'):'')+
   (a.role==='root'?b('Message','person-message',p.id,'small'):'')+
   (!rootLensList&&canApprove(a,p)?b('Review application','person-manage',p.id,'small primary'):'')+
   (!rootLensList&&a.role==='staff'&&canRecover(a,p)?
    b('Send reset link','person-recover',p.id,'small'):'')+
   (!rootLensList&&!canApprove(a,p)&&
    (a.role==='root'||a.role==='manager'&&(canRecover(a,p)||canSuspend(a,p)||
      p.role==='staff'&&p.managerId===a.id||p.role==='specialist'&&a.department==='specialist_network'))?
    b('Manage','person-manage',p.id,'small'):'')+
   '</div></td></tr>').join('')+'</tbody></table></div>':empty('No accounts found.'))+
   '<div class="case-actions">'+(d.hasPrevious?b('Previous accounts','directory-prev','','small'):'')+
   (d.hasNext?b('Next accounts','directory-next','','small'):'')+'</div>')+
   '';
  if(a.role==='root'&&state.opened?.startsWith('DMTO:'))html=directCompose(state.opened.slice(5),people);
  if(state.opened?.startsWith('PERSON:')){
   const selected=d.people.find(p=>p.id===state.opened.slice(7));
   if(selected)html=await peopleManagementDetail(selected,a,d.people);
   else html=panel('Account unavailable','This person is no longer in the current directory result.',
    '<div class="case-actions">'+b('← Back to directory','close-case','','primary')+'</div>');
  }
 }else if(tab==='support'){
  if(state.opened)html=await supportDetail((await api('/support/'+encodeURIComponent(state.opened))).ticket);
  else {const d=await api('/support');html=(a.role!=='root'&&canSimulate?
   panel('Ask IPS for help or report a complaint','Sensitive complaints go directly to independent review rather than the ordinary support queue.',
   supportRequestForm(a)):'')+
   panel('Support conversations','Recent conversations. Find older authorized records through Inbox & messages.',d.tickets.length?'<div class="small-list">'+d.tickets.map(t=>
    record(t.subject,t.replies?.at(-1)?.message,t.id,t.status,b('Open conversation','support-open',t.id))).join('')+'</div>':
    empty('No support cases yet.'))+
   '';}
 }else if(tab==='profile'){
  html=panel('Account & preferences','',
   '<p><strong>'+e(a.username||a.name)+'</strong> · '+e(a.email)+'</p>'+
   (rootAssisted?'<p>Nyoro is operating this workspace. Passwords and personal preferences remain account-holder controlled.</p>':
   form('contact-preference',options('Reply method','contactPreference',
    [['workspace','IPS workspace'],['email','Email'],
     ...(a.telegramLinked?[['telegram','Telegram (verified)']]:[])]),'Save changes')+
   '<div class="case-actions">'+buttonRoute('Email me a password reset link','recover')+'</div>'));
  if(a.role==='student'&&!rootAssisted){
   html+=panel('Optional academic institution','You can leave this blank. It is not required for quotations or registration.',
    form('academic-details','<label class="field"><span>Institution</span><input name="institution" maxlength="200" value="'+e(a.institution||'')+'"></label>','Save academic details'));
  }
  if(!rootAssisted&&['student','specialist'].includes(a.role)){
   const bot=state.catalogue.telegramBotUsername;
   html+=panel('Private Telegram updates',
    'Only a Telegram chat you link through the IPS bot can receive notifications. Full academic details stay in IPS.',
    '<p>'+e(a.telegramLinked?'Your private bot chat is connected.':'Telegram is not connected to this account.')+'</p>'+
    (bot?'<div class="action-row">'+(a.telegramLinked?b('Disconnect Telegram','telegram-unlink'):
      b('Connect my Telegram chat','telegram-link'))+
      b('Refresh connection status','telegram-refresh','','quiet')+'</div>'+
      (state.telegramLinkUrl&&!a.telegramLinked?'<p><a href="'+e(state.telegramLinkUrl)+
       '" target="_blank" rel="noopener noreferrer">Open IPS Telegram bot and confirm this one-use link</a></p>':''):
     '<p>Telegram connection is not yet enabled. IPS workspace and email remain available.</p>'));
  }
  if(!rootAssisted&&['student','specialist'].includes(a.role)){
   const rights=await api('/profile/privacy-requests');
   html+=panel('Privacy and account data',
    'Ask IPS to provide, correct, restrict or review deletion of your personal records. IPS reviews retention obligations before any deletion.',
    (rights.requests.length?'<div class="small-list">'+rights.requests.map(r=>
     record('Data request · '+e(r.type),date(r.createdAt),
      r.reference,r.status)+(r.review?'<p class="muted">'+e(r.review.summary)+'</p>':'')+
     (r.retention?'<p class="muted">'+e(retentionPlanSummary(r.retention))+'</p>':'')+
     (['copy_ready','authored_record_ready','received_record_ready'].includes(r.review?.decision)?form('privacy-copy','<input type="hidden" name="reference" value="'+e(r.reference)+'">'+
      (r.review.decision==='copy_ready'?field('Copy page','page','number','1',false):'')+
      field('Confirm current password','password','password','','true'),r.review.decision==='copy_ready'?
       'Download my approved profile and briefs copy':'Download my approved personal record'):'')).join('')+'</div>':'')+
    form('privacy-request',
     '<input type="hidden" name="requestId" value="'+e('PRIV-'+crypto.randomUUID())+'">'+
     options('Request type','type',[
      ['access','Access my information'],['correction','Correct my information'],
      ['erasure','Review account/data deletion'],['portability','Copy of my records'],
      ['restriction','Restrict processing'],['objection','Object to a particular use']])+
     textarea('Further information','details','Explain what information needs attention if relevant',false),
     'Send private data request')+
    (state.catalogue.accountClosureRehearsal&&a.closureRehearsal?
      panel('Close this fictional workspace','Request reviewed closure, not deletion. Signed-out data requests remain available through Contact IPS.',
       form('privacy-request-closure','<input type="hidden" name="requestId" value="'+e('PRIV-'+crypto.randomUUID())+'">'+
        textarea('Reason to close the workspace','reason','Explain the reason for this fictional rehearsal')+
        field('Confirm current password','password','password','')+
        '<label class="field"><input type="checkbox" name="retained" required> I request closure and understand that existing business records will be retained.</label>',
        'Request fictional account closure')):''));

  }
  if(a.role==='specialist'&&!rootAssisted){
   const agreement=state.catalogue.specialistAgreement;
   html+=panel('Specialist confidentiality agreement',
    'Your service obligations are retained with their exact signed version.',
    a.specialistAgreementVersion===agreement.version?
     '<p>Current agreement accepted: <strong>'+e(agreement.version)+'</strong></p>':
     form('specialist-agreement',specialistAgreementFields(),'Accept current agreement'));
   const eligibility=await api('/specialist/expertise-change');
   html+=panel('Approved professional expertise','New services require professional credential review. Accepted assignments remain unchanged.',
    '<p>Approved: '+e(eligibility.expertise.map(id=>state.catalogue.services.find(s=>s.id===id)?.title||id).join(', '))+'</p>'+
    '<p>Approved software: '+e((eligibility.approvedTools||[]).join(', ')||'None recorded')+'</p>'+
    (eligibility.proposal?'<p>'+e(eligibility.proposal.status)+' · '+e(eligibility.proposal.reviewNote||eligibility.proposal.reason)+'</p>':'')+
    (eligibility.proposal?.status==='pending'?'':form('expertise-change',
     '<fieldset class="field full"><legend>Requested services</legend>'+selectService().map(x=>'<label class="check"><input type="checkbox" name="expertise" value="'+e(x[0])+'" '+(eligibility.expertise.includes(x[0])?'checked':'')+'> '+e(x[1])+'</label>').join('')+'</fieldset>'+
     '<label class="field full">Requested software competencies (comma-separated)<input name="tools" value="'+e((eligibility.approvedTools||[]).join(', '))+'"></label>'+
     textarea('Qualification evidence and reason','reason','Explain the professional evidence supporting your requested change'),'Request professional review')));
   const availability=await api('/specialist/availability');
   html+=panel('Availability & assignments',
    'Keep your capacity accurate so IPS can offer assignments you can deliver responsibly.',
    '<p>Current status: <strong>'+e(availability.availabilityStatus.replaceAll('_',' '))+
    '</strong> · Active assignments: '+e(availability.activeAssignments)+
    ' / '+e(availability.maxConcurrentCases)+
    ' · Declared turnaround: '+e(availability.turnaroundDays)+' days</p>'+
    form('specialist-availability',
     options('New availability','availabilityStatus',
      [['available','Available for academic work'],['limited','Limited availability'],['unavailable','Unavailable for new assignments']])+
     field('Maximum concurrent assignments (1–8)','maxConcurrentCases','number','e.g. 2',false)+
     field('Normal turnaround in days (1–60)','turnaroundDays','number','e.g. 7',false),
     'Update my availability'));
  }
 }else if(tab==='billing'){
  const [result,disputes]=await Promise.all([api('/finance/my-billing'),api('/finance/disputes')]);
  html=panel('Your academic billing','Your accepted academic quotations are recorded here. No payment, invoice or receipt has been issued.',
   result.records.length?'<div class="small-list">'+result.records.map(bill=>
    record('Accepted academic quotation · '+price(bill.amountMinor),
     'Payment gateway not enabled · This is not an invoice or receipt',
     bill.commissionId,bill.state)).join('')+'</div>':
    empty('Accepted academic quotations will appear here. You have no issued invoices or receipts.'))+
   panel('Written billing concerns','Contact IPS privately about a billing record.',
    disputes.disputes.length?'<div class="small-list">'+disputes.disputes.map(d=>
     record('Billing concern',d.reason,d.id,d.status,'',d.decisionNote)).join('')+'</div>':'')+
   (result.records.length&&!rootAssisted?
    panel('Open a billing concern','No payments are currently processed, so there are no refunds to initiate.',
    form('billing-dispute',
     options('Academic commission','commissionId',result.records.map(x=>[x.commissionId,x.commissionId]))+
     textarea('Explain the issue','reason','Provide the relevant private academic billing concern'),
     'Send to IPS Finance')):'');
 }else if(tab==='worklogs'){
  const [logs,jobs,fees]=await Promise.all([api('/finance/work-logs'),api('/academic/commissions'),api('/finance/my-compensation')]);
  const active=jobs.commissions.filter(p=>p.specialistId===a.id&&p.paymentStatus!=='not_collected');
  html=panel('Specialist work records','Record genuine work against an assigned academic commission. Finance will review it; no payout is available.',
   logs.logs.length?'<div class="small-list">'+logs.logs.map(log=>
    record('Time record · '+e(log.minutes)+' minutes',log.summary+' · '+log.workDate,
     log.id,log.status,'',log.decisionNote)).join('')+'</div>':empty('No time records submitted.'))+
    (!rootAssisted&&active.length?
     panel('Submit work time','Submissions are auditable, and repeated requests are idempotent.',
      form('work-log',
       '<input type="hidden" name="requestId" value="'+e(crypto.randomUUID())+'">'+
       options('Assigned academic job','commissionId',active.map(x=>[x.id,x.id]))+
       field('Date of work','workDate','date')+
       field('Minutes worked (5–960)','minutes','number','e.g. 90')+
       textarea('Describe the actual work','summary','Describe the academic guidance, corrections or analysis completed'),
       'Submit work record')):'')+
    panel('Specialist compensation terms','Your current and historical fee agreements remain available, including after a job is transferred. No automatic payout occurs.',
     fees.proposals.length?fees.proposals.map(p=>
      '<article class="record"><div><h3>'+e(p.commissionId)+'</h3><p>Agreed or proposed amount: '+price(p.proposedFeeMinor)+
      ' · '+(p.assignmentVersion?'Assignment version '+e(p.assignmentVersion):'Proposal version '+e(p.proposalVersion))+'</p><p>'+e(p.reason)+'</p></div><aside>'+stat(p.status)+'</aside></article>'+
      (p.status==='proposed'&&!rootAssisted?form('compensation-respond',
       '<input type="hidden" name="commissionId" value="'+e(p.commissionId)+'">'+
       '<input type="hidden" name="proposalVersion" value="'+e(p.proposalVersion)+'">'+
       options('Decision','decision',[['accept','Accept these exact written terms'],['decline','Decline these terms']]),
       'Record fee decision'):'')).join(''):empty('No compensation proposal has been offered yet.'));
 }else if(tab==='finance'){
  const d=await api('/finance/overview');
  const t=d.totals;
  const canTransferFinance=x=>a.role==='root'&&x.status==='reviewing'&&x.assignedTo&&d.reviewers?.some(r=>r.id!==x.assignedTo);
  const canReferFinance=x=>a.role==='manager'&&a.department==='finance'&&x.status==='reviewing'&&x.assignedTo===a.id&&x.mayReview;
  html='<div class="metrics">'+kpi('Accepted quote value',price(t.acceptedQuoteValueMinor),'Not collected')+
   kpi('Awaiting payment',t.awaitingPaymentIntegration,'Gateway disabled')+
   kpi('Money collected',price(t.collectedAmountMinor),'Verified settlements only')+
   kpi('Receipts',t.issuedReceipts,'Nothing issued')+'</div>'+
   panel('Accepted quotation billing','Real accepted quotation values, not revenue, invoices or successful transactions.',
    d.billing.length?'<div class="small-list">'+d.billing.map(bill=>
      record('Billing preparation · '+price(bill.amountMinor),
       'Student account '+bill.studentId+' · '+bill.commissionId,
       bill.id,bill.state)).join('')+'</div>':
     empty('No accepted academic billing records yet.'))+
   panel('Specialist time & review','Every work entry must be approved by Root or authorized Finance management.',
    d.workLogs.length?'<div class="small-list">'+d.workLogs.map(log=>
      '<article class="record"><div><h3>'+e(log.minutes)+' minutes · '+e(log.commissionId)+'</h3>'+
       '<p>'+e(log.summary)+' · '+e(log.workDate)+'</p><small>'+e(log.id)+'</small></div><aside>'+
       stat(log.status)+(log.status==='submitted'&&a.role!=='staff'?
        b('Review','worklog-review',log.id):'')+
       '</aside></article>'+
       (state.opened===log.id&&log.status==='submitted'&&a.role!=='staff'?
        form('worklog-decision',
         '<input type="hidden" name="workLogId" value="'+e(log.id)+'">'+
         options('Finance decision','decision',[['approve','Approve documented work'],['reject','Reject with reason']])+
         textarea('Review reason','note','Document your assessment of this work record'),
         'Save work review'):'')).join('')+'</div>':
     empty('No Specialist work records for review.'))+
   panel('Proposed Specialist compensation','Proposals require a documented, agreed fee; no payout is executed.',
    d.compensation.length?'<div class="small-list">'+d.compensation.map(c=>
      record('Specialist compensation · '+price(c.proposedFeeMinor),
       c.commissionId+' · '+c.specialistId+(c.assignmentVersion?' · assignment version '+c.assignmentVersion:''),c.recordId||c.commissionId,c.status)).join('')+'</div>':
     empty('No compensation has been proposed yet.'))+
   (a.role!=='staff'?panel('Offer Specialist compensation','Only assigned jobs are eligible for a written fee proposal.',
    form('compensation-propose',
     field('Assigned commission ID','commissionId','text','IPS-A-…')+
     field('Proposed fee in PLN','feePLN','number','e.g. 200')+
     textarea('Reason and fee terms','reason','Explain specialist compensation terms and scope'),
     'Propose Specialist fee')):'')+
   panel('Billing concerns','No refund can be processed while payments are not enabled.',
    d.disputes.length?'<div class="small-list">'+d.disputes.map(dispute=>
     '<article class="record"><div><h3>'+e(dispute.commissionId)+'</h3><p>'+
     e(dispute.reason)+'</p><small>'+e(dispute.status==='resolved_without_settlement'?'Review closed':
      dispute.assignedTo===a.id?'Assigned to you':dispute.assignedTo?'Assigned to another Finance reviewer':'Awaiting an eligible Finance reviewer')+
     '</small></div><aside>'+stat(dispute.status)+
     (dispute.mayReview?b('Review','finance-dispute-open',dispute.id):'')+
     (canTransferFinance(dispute)?b('Transfer this concern','finance-handover-open',dispute.id):'')+
     (canReferFinance(dispute)?b('Refer suspected fraud','finance-fraud-open',dispute.id):'')+
     '</aside></article>'+
     (state.opened===dispute.id&&dispute.mayReview?
      form('billing-review','<input type="hidden" name="disputeId" value="'+e(dispute.id)+'">'+
       options('Finance outcome','decision',[['reviewing','Continue investigation'],['resolved_without_settlement','Resolve without financial settlement']])+
       textarea('Written decision','note','Record the facts, applicable terms, and resolution'),
       'Save billing review'):'')+
     (state.opened==='transfer:'+dispute.id&&canTransferFinance(dispute)?form('billing-handover',
      '<input type="hidden" name="disputeId" value="'+e(dispute.id)+'"><input type="hidden" name="expectedAssignedTo" value="'+e(dispute.assignedTo)+'">'+
      options('Receiving Finance manager','replacementId',d.reviewers.filter(r=>r.id!==dispute.assignedTo).map(r=>[r.id,r.name]))+
      textarea('Reason for transferring this concern','reason','Document why this existing Finance responsibility is moving'),
      'Transfer only this billing concern'):'')+
     (state.opened==='fraud:'+dispute.id&&canReferFinance(dispute)?form('billing-fraud-referral',
      '<input type="hidden" name="disputeId" value="'+e(dispute.id)+'">'+
      textarea('Observed facts','reason','Describe facts for Governance. Do not copy passwords, payment credentials, or unsupported accusations.')+
      '<label class="field"><input type="checkbox" name="preserveAndRefer" required> Preserve the exact billing record for independent review. This is not a finding of fraud.</label>',
      'Send confidential Governance referral'):'')).join('')+'</div>':
     empty('No billing concerns require attention.'));
 }else if(tab==='audit'){
  const d=await api('/administration/audit');
  html=panel('Audit trail','Every company action, including Root intervention, is attributable.',
   d.events.length?'<div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Role</th><th>Action</th><th>Case / account</th></tr></thead><tbody>'+
   d.events.map(x=>'<tr><td>'+date(x.at)+'</td><td>'+e(x.actorRole)+'</td><td>'+e(x.action.replaceAll('_',' '))+'</td><td>'+e(x.ref)+'</td></tr>').join('')+'</tbody></table></div>':
   empty('No events recorded.'));
 }else if(tab==='notifications'){
  const d=await api('/notifications');
  html=panel(a.role==='root'?'Company alerts':'Updates','',
   d.notifications.length?'<div class="small-list">'+d.notifications.map(n=>
   record(n.message,date(n.createdAt),n.id,n.kind,n.read||rootAssisted?'':b('Mark read','notification-read',n.id))).join('')+'</div>':
   empty('No updates.'));
  if(a.role==='root'||['manager','staff'].includes(a.role)&&a.department==='communications'){
   const delivery=await api('/operations/delivery-status',{operator:true});
   const totals=delivery.counts;
   html+=panel('Written delivery operations','Non-sensitive email and Telegram delivery status. Ordinary notices follow current channel consent; verification and explicit correspondence have separate authority.',
    '<div class="metrics">'+kpi('Pending',totals.pending||0,'Waiting to send')+
    kpi('Sending',totals.sending||0,'In progress')+
    kpi('Provider accepted',totals.provider_accepted||0,'Not yet verified delivered')+
    kpi('Sandbox',totals.synthetic_dispatched||0,'Synthetic only')+
    kpi('Delivered',totals.delivered||0,'Confirmed by recipient server')+
    kpi('Delayed',totals.delayed||0,'Provider retry in progress')+
    kpi('Bounced',totals.bounced||0,'Hard delivery failure')+
    kpi('Complaints',totals.complained||0,'Consent review required')+
    kpi('Suppressed',totals.suppressed||0,'Address suppressed')+
    kpi('Uncertain',totals.delivery_uncertain||0,'Do not resend automatically')+
    kpi('Failed',totals.failed||0,'Action needed')+
    kpi('Cancelled',totals.cancelled||0,'Consent or destination review')+'</div>'+
    (delivery.exceptions.length?'<div class="small-list">'+delivery.exceptions.map(x=>
     record('Undelivered IPS notification',x.kind+' · attempted '+x.attempts+' times',x.id,x.status,
      x.retryAllowed?b('Retry delivery','delivery-retry',x.id,'small'):
       '<small>Do not retry automatically; review consent and destination.</small>')).join('')+'</div>':
     '<p>No written delivery exceptions.</p>'));
  }
 }
 const current=root.querySelector('#workbody');
 if(activeEpoch===workEpoch&&current===target){
   current.innerHTML=html;filterWorklist();
   current.dataset.loadedAccount=a.id;current.dataset.loadedTab=tab;
   if(tab==='reports'&&reportFocus)current.querySelector(reportFocus)?.focus();
  }
 }catch(err){const current=root.querySelector('#workbody');if(activeEpoch===workEpoch&&current===target){
  current.innerHTML='<div class="notice error" role="alert">'+e(err.message)+'</div>';
  current.dataset.loadFailed='true';
 }}
}
function privacyRecordPanel(item,actor){
 const staged=state.privateRecordPreview,version=item.privacyReview?.version||0;
 const r=staged?.caseId===item.id&&staged.actorId===actor.id&&staged.reviewVersion===version?staged.record:null;
 const id='<input type="hidden" name="contactId" value="'+e(item.id)+'">';
 const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+e(value)+'">';
 const header='Review one exact account-authored record or an IPS message or text document addressed to this account. Raw documents and unrelated correspondence are not included.';
 return panel('Review an exact personal record',header,
  form('privacy-record-preview',id+options('Record type','kind',[
   ['workroom_message','Academic workroom message'],['enquiry_message','Enquiry message'],
   ['direct_reply','Direct reply to IPS'],['enquiry_file','File submitted with an enquiry'],
   ['workroom_file','File submitted in a workroom'],
   ['received_direct_message','Direct message IPS sent to this account'],
   ['received_text_document','Text document IPS delivered to this account']])+
   field('Exact record reference','reference','text','Use the exact original reference'),'Preview owned record')+
  (r?panel('Selected private record · '+r.reference,'Review the original before approving a disclosure.',
   (r.fileMetadataOnly?'<p>File metadata only: '+e(r.mime)+' · '+e(r.bytes??'size not recorded')+
    '. The original filename and file content will not be exported.</p>':
    '<p class="pre-wrap">'+e(r.body)+'</p><p>Enter only a safe, exact excerpt. Leave out third-party details, or choose further review if a single excerpt is not sufficient.</p>')+
   form('privacy-record-approve',id+hidden('kind',r.kind)+hidden('reference',r.reference)+hidden('sourceVersion',r.version)+
    hidden('reviewVersion',version)+(r.fileMetadataOnly?'':textarea('Exact excerpt approved for account holder','excerpt','Paste only the reviewed excerpt'))+
    textarea('Account-holder-facing outcome','summary','Explain what is included and what still needs review')+
    field('Internal evidence reference','evidence','text','Exact reviewed source evidence')+
    '<label class="field"><input type="checkbox" name="checked" required> I reviewed the exact record and excluded third-party details.</label>',
    'Approve this exact record copy')):''));
}
const retentionPlanSummary=value=>value?.state==='hold_active'?'A hold is active. The records stay in place.':
 value?.state==='review_scheduled'?'Eligibility review scheduled for '+value.reviewDate+' UTC. No disposal is authorized.':
 'Records remain retained. No disposal is authorized.';
function retentionPlanPanel(item,actor){
 const retained=item.privacyRetention,held=retained?.state==='hold_active',isRoot=actor.role==='root';
 const opts=held?(isRoot?[['release_hold','Record approved release of hold']]:[]):
  [['place_hold','Place a hold'],...(isRoot?[['schedule_review','Schedule an eligibility review']]:[])];
 const id='<input type="hidden" name="contactId" value="'+e(item.id)+'"><input type="hidden" name="version" value="'+e(retained?.version||0)+'">';
 return panel('Retention plan and hold','This records decisions only. It does not close an account, delete documents, or authorize disposal.',
  '<p>'+e(retentionPlanSummary(retained))+'</p>'+
  (opts.length?form('privacy-retention-plan',id+options('Retention plan action','action',opts)+
   textarea('Reason for this decision','reason','Explain the reason and any approval basis')+
   field('Internal policy or hold evidence','evidence','text','Approved source reference')+
   (!held&&isRoot?field('Eligibility review date in UTC, if scheduling','reviewDate','date','',false)+
    '<label class="field"><input type="checkbox" name="policyChecked"> For a scheduled review, I checked this date against approved policy evidence.</label>':''),
   'Record retention plan change'):''));
}
async function policyRegisterView(actor){
 const apiPath='/administration/policies';
 const draftForm=(key,version)=>form('company-policy-draft',
  (key?'<input type="hidden" name="key" value="'+e(key)+'">':field('Policy reference','key','text','lowercase-with-hyphens'))+
  '<input type="hidden" name="expectedVersion" value="'+e(version)+'">'+
  field('Draft title','title')+textarea('Exact proposed text','body','Write the internal policy text')+
  textarea('Reason for the proposed change','reason','Explain the operating purpose'),'File new draft');
 if(!state.opened.startsWith('POL:')){
  const result=await api(apiPath);
  return panel('Internal policy versions','Review and record written decisions without changing site content, permissions, retention, or any live setting.',
   result.policies.length?'<div class="small-list">'+result.policies.map(x=>record(x.title,
    x.key+' · Version '+x.version+(x.draftPending?' · Draft pending':'')+
    (x.currentApprovedVersion?' · Last approved v'+x.currentApprovedVersion:''),x.key,'',
    b('Open policy','open-company-policy',x.key,'primary'))).join('')+'</div>'+
    (result.total>result.policies.length?'<p>Only the first '+e(result.policies.length)+' policies are listed.</p>':''):
    empty('No policy versions have been filed in this environment.'))+
   panel('Propose an internal policy','Never put client files, secrets, or private case information in a policy draft.',draftForm('',0));
 }
 const {policy}=await api(apiPath+'/'+encodeURIComponent(state.opened.slice(4)));
 const latest=policy.entries.at(-1), pending=!latest.decision;
 const decisionForm=pending&&actor.role==='root'?form('company-policy-decision',
  '<input type="hidden" name="policyKey" value="'+e(policy.key)+'"><input type="hidden" name="version" value="'+e(latest.version)+
  '"><input type="hidden" name="sourceSha256" value="'+e(latest.sourceSha256)+'">'+
  options('Decision','decision',[['','Choose a decision'],['approve','Approve this exact internal version'],['return','Return without approval']])+
  textarea('Reason for the decision','reason','Record the written approval or return reason')+
  '<label class="field"><input type="checkbox" name="reviewedExactText" required> I reviewed the exact version shown above.</label>',
  'Record policy decision'):'';
 return '<div class="case-actions">'+b('← Back to policy register','close-case')+'</div>'+
  panel(latest.title,'Reference '+policy.key+' · Version '+latest.version+
   (pending?' · Awaiting review':' · '+latest.decision)+
   (policy.currentApprovedVersion?' · Last approved version '+policy.currentApprovedVersion:' · No approved version'),
   '<div class="policy-version-text">'+e(latest.body)+'</div><p><strong>Draft rationale:</strong> '+e(latest.reason)+
   '</p><p class="subtle policy-hash">Exact text SHA-256: '+e(latest.sourceSha256)+'</p>'+decisionForm)+
  panel('Version history','Earlier drafts and decisions remain visible to authorized governance roles.',
   '<div class="small-list">'+[...policy.entries].reverse().map(v=>{
    const d=policy.decisions.find(y=>y.version===v.version);
    return '<details><summary>Version '+e(v.version)+' · '+e(v.title)+' · '+e(v.decision||'pending')+
     '</summary><div class="policy-version-text">'+e(v.body)+'</div><p>Proposed rationale: '+e(v.reason)+
     '</p>'+(d?'<p>Decision rationale: '+e(d.reason)+'</p>':'')+'<p class="subtle policy-hash">SHA-256: '+e(v.sourceSha256)+'</p></details>';
   }).join('')+'</div>')+
  (!pending?panel('Propose the next version','The approved version stays on record until a separate exact new version is approved.',draftForm(policy.key,latest.version)):'');
}
function directCompose(id,people){
 const p=people.find(x=>x.id===id);if(!p)return '';
 return '<div class="mt"><div class="toolbar">'+b('← Back to people','close-case')+'</div>'+panel('Write to '+(p.username||p.name),'Send a private IPS message or academic document.',
 form('direct-message','<input type="hidden" name="recipientId" value="'+e(id)+'">'+
 textarea('Message','body','Your message to this account'),'Send message')+
 form('direct-file','<input type="hidden" name="recipientId" value="'+e(id)+'">'+
 field('Attach PDF, DOCX or TXT (5 MB max)','upload','file','','true'),
 'Send private document'))+'</div>';
}
async function dmDetail(id,a){
 const all=await api('/operations/direct-message');
 const m=all.messages.find(x=>x.id===id);
 if(!m)return '';
 const thread=await api('/operations/direct-message/'+encodeURIComponent(id)+'/thread');
 return '<div class="mt"><div class="toolbar">'+b('← Back to inbox','close-case')+'</div>'+panel('Private IPS conversation','',
  '<div class="messages">'+thread.messages.map(t=>'<div class="message"><small>'+
   e(t.fromRole||'IPS')+' · '+date(t.createdAt)+'</small><p>'+e(t.body||'')+'</p>'+
   (t.attachmentId?'<p><a href="/api/operations/direct-file/'+e(t.attachmentId)+'" download>Download attached document</a></p>':'')+
   '</div>').join('')+'</div>'+
   form('direct-reply','<input type="hidden" name="messageId" value="'+e(id)+'">'+
    textarea('Reply','body','Write your reply'),'Send reply'))+'</div>';
}
async function telegramDetail(accountId){
 const d=await api('/communications/telegram/threads/'+encodeURIComponent(accountId));
 return '<div class="mt"><div class="toolbar">'+b('← Back to inbox','close-case')+'</div>'+
 panel('Verified Telegram conversation · '+d.label,
  'Messages here are private company records. Telegram replies must not disclose academic briefs, identities, prices, credentials or attachments.',
  '<div class="messages">'+(d.messages.length?d.messages.map(m=>
   '<article class="message"><small>'+e(m.direction==='inbound'?'Verified account · Telegram':'IPS operator · Telegram')+
   ' · '+date(m.createdAt)+' · '+e(m.status)+'</small><p>'+e(m.body)+'</p></article>').join(''):
   empty('No messages recorded yet.'))+'</div>'+
  '<div class="case-actions">'+b('Mark incoming messages read','telegram-read',accountId)+'</div>'+
  (d.linked?form('telegram-reply','<input type="hidden" name="accountId" value="'+e(accountId)+'">'+
    '<input type="hidden" name="requestId" value="'+e(crypto.randomUUID())+'">'+
    textarea('Non-sensitive written Telegram reply','body','For academic details please sign in to your secure IPS workspace.')+
    '<label class="field full"><span><input type="checkbox" name="privacyConfirmed" required> I confirm this reply contains no confidential case, identity, payment or document information.</span></label>',
    'Queue Telegram reply'):
   '<p>This Telegram chat is no longer linked. Previous correspondence is retained for authorized review only.</p>'))+'</div>';
}
async function peopleManagementDetail(p,a,people){
 const r=await api('/administration/people/'+encodeURIComponent(p.id)+'/history');
 const note='<p>Historical company records are preserved. No employee can view or set account passwords, and Nyoro cannot be deleted.</p>';
 const id='<input type="hidden" name="personId" value="'+e(p.id)+'">';
 const reason=textarea('Written governance reason','reason','Explain the business need and approved authority');
 const isManagedStaff=p.role==='staff'&&(a.role==='root'||a.role==='manager'&&p.managerId===a.id);
 const managesWorkforce=isManagedStaff||a.role==='root'&&p.role==='manager';
 const coverage=managesWorkforce?await api('/administration/people/'+encodeURIComponent(p.id)+'/workload'):null;
 const authority=a.role==='root'&&managesWorkforce&&p.status==='suspended'&&p.verified?
  await api('/administration/people/'+encodeURIComponent(p.id)+'/workforce-change'):null;
 const specialistContinuity=p.role==='specialist'&&(a.role==='root'||a.role==='manager'&&a.department==='specialist_network')?
  await api('/administration/people/'+encodeURIComponent(p.id)+'/specialist-continuity'):null;
 const reviewer=canApprove(a,p);
 const dossier=p.role==='specialist'&&p.verified&&(a.role==='root'||a.role==='manager'&&a.department==='specialist_network')?
  (await api('/administration/people/'+encodeURIComponent(p.id)+'/application')).application:null;
 const managerChoices=people.filter(x=>x.role==='manager'&&x.department===p.department&&
  x.status==='active'&&x.verified&&x.id!==p.managerId).map(x=>[x.id,x.name||x.email]);
 const history=r.history.length?'<div class="small-list">'+r.history.map(h=>
  record(h.action.replaceAll('_',' '),h.actorRole+' · '+date(h.at),h.id,'recorded')+
  (h.change?.from&&h.change?.to?'<p class="subtle">'+
    e(h.change.from.role+' · '+h.change.from.department+' → '+h.change.to.role+' · '+h.change.to.department)+
    '<br>'+e(h.change.reason)+'</p>':'')).join('')+
  '</div>':empty('No recorded governance actions for this account yet.');
 return panel('Manage IPS person · '+(p.username||p.name||p.id),
  e(p.role)+' · '+e(p.status)+' · '+e(p.department||'Academic account'),
  '<div class="case-actions">'+b('← Back to directory','close-case')+'</div>'+note+
  (dossier?panel('Professional evidence and application','Current application version '+e(dossier.version),
   '<p><strong>Qualification:</strong> '+e(dossier.qualification)+'</p><p><strong>Experience:</strong> '+e(dossier.experience)+'</p>'+
   '<p><strong>Disciplines:</strong> '+e(dossier.disciplines)+' · <strong>Languages:</strong> '+e(dossier.languages)+'</p>'+
   '<p><strong>Agreement:</strong> '+e(dossier.agreementVersion)+'</p>'+
   '<p><strong>Expertise:</strong> '+e(dossier.expertise.join(', '))+'</p>'+
   '<p><strong>Declared software:</strong> '+e((dossier.declaredTools||[]).join(', ')||'None')+'</p><p><strong>Approved software:</strong> '+e((dossier.approvedTools||[]).join(', ')||'None')+'</p>'+
   dossier.files.map(f=>'<p><a download href="/api/administration/people/'+e(p.id)+'/application/credentials/'+e(f.id)+'">'+e(f.filename)+'</a> · '+e(f.scanStatus)+'</p>').join('')+
   dossier.requests.map(r=>'<p>Requested evidence: '+e(r.message)+' · '+date(r.at)+'</p>').join('')+
   (reviewer?form('specialist-request-credentials',id+'<input type="hidden" name="version" value="'+e(dossier.version)+'">'+textarea('Required evidence','message','Specify the credential or clarification needed'),'Request additional evidence'):'')):'')+
  (dossier&&p.status==='pending_review'&&(dossier.credentialConcern||dossier.files.length)?panel('Confidential credential concern',
   'Record what could not be verified and preserve the original document. An open concern is not a finding and blocks an application decision.',
   (dossier.credentialConcern?'<p><strong>Status:</strong> '+e(readableStatus(dossier.credentialConcern.status))+' · '+e(dossier.credentialConcern.fileId)+'</p><p>'+e(dossier.credentialConcern.reason)+'</p>':'')+
   (dossier.credentialConcern?.finding?'<p><strong>Independent finding:</strong> '+e(readableStatus(dossier.credentialConcern.finding))+'</p><p>'+e(dossier.credentialConcern.note)+'</p>':'')+
   (a.role==='manager'&&a.department==='specialist_network'&&dossier.files.length&&dossier.credentialConcern?.status!=='pending'?
    form('specialist-credential-concern',id+'<input type="hidden" name="applicationVersion" value="'+e(dossier.version)+'">'+
     options('Exact credential evidence','fileId',dossier.files.map(f=>[f.id,f.filename]))+
     textarea('Private verification concern','reason','Record the discrepancy or evidence gap without asserting misconduct.'),'Place credential review hold'):'')+
   (a.role==='root'&&dossier.credentialConcern?.status==='pending'?
    form('specialist-credential-concern-review',id+'<input type="hidden" name="applicationVersion" value="'+e(dossier.version)+'">'+
     '<input type="hidden" name="concernId" value="'+e(dossier.credentialConcern.id)+'">'+
     '<p><a download href="/api/administration/people/'+e(p.id)+'/application/credentials/'+e(dossier.credentialConcern.fileId)+'">Retrieve exact credential for independent review</a></p>'+
     options('Independent finding','finding',[['not_substantiated','Concern not substantiated'],['unable_to_verify','Credential could not be verified']])+
     textarea('Private finding rationale','note','Document the specific independent checks and their limits.')+
     '<label class="field"><input type="checkbox" name="checked" required> I reviewed the original credential, not an applicant summary.</label>',
     'Record independent credential finding'):'')):'')+
  (dossier?.expertiseProposal?.status==='pending'&&p.status==='active'?panel('Review proposed professional expertise','New eligibility must be reviewed before allocation. Accepted work remains intact.',
   '<p>'+e(dossier.expertiseProposal.expertise.join(', '))+'</p><p>'+e(dossier.expertiseProposal.reason)+'</p><p>Proposed software: '+e((dossier.expertiseProposal.tools||[]).join(', ')||'None')+'</p>'+
   form('expertise-review',id+'<input type="hidden" name="proposalId" value="'+e(dossier.expertiseProposal.id)+'">'+
    options('Decision','decision',[['approve','Approve verified expertise'],['decline','Decline proposed change']])+
    textarea('Credential review explanation','reviewNote','Record the evidence checked and reason')+
    '<label class="check field full"><input type="checkbox" name="credentialEvidenceReviewed"> I independently checked the relevant professional evidence.</label>','Record expertise decision')):'')+
  (reviewer&&dossier.credentialConcern?.status!=='pending'?form('specialist-review',id+'<input type="hidden" name="applicationVersion" value="'+e(dossier.version)+'">'+
   options('Application decision','decision',[['approve_specialist','Approve after credential review'],['reject_specialist','Reject with written explanation']])+
   textarea('Credential evidence and decision explanation','reviewNote',
    'Record the actual credential checks, academic experience and reason for approval or refusal')+
   '<label class="field full"><span><input type="checkbox" name="credentialEvidenceReviewed"> I personally verified professional credential evidence (mandatory for approval).</span></label>',
   'Record Specialist review'):'')+
  (coverage?panel('Workload and continuity','Transfer live responsibilities before absence, permanent departure or management changes.',
   '<p>'+e(coverage.total)+' active responsibilities · '+e(coverage.reports)+' reporting staff</p>'+
   '<div class="small-list">'+Object.entries(coverage.counts).map(([kind,count])=>
    record(kind.replace(/([A-Z])/g,' $1'),String(count)+' active','',count?'Coverage required':'Clear')).join('')+'</div>'+
   (coverage.total&&coverage.choices.length?form('people-handover',id+
    options('Authorized coverage employee','replacementId',coverage.choices.map(x=>[x.id,x.name+' · '+x.role]))+
    reason,'Transfer active responsibilities'):'')+
   (coverage.total&&!coverage.choices.length?'<p>Appoint an eligible same-department replacement before transferring these duties.</p>':'')+
   (coverage.reports?'<p>Reassign reporting staff before permanently offboarding this manager.</p>':'')):'')+
  (authority?panel('Review department or role change',
   'Root only. The existing identity and audit record stay intact. The employee stays suspended until a separate reactivation.',
   coverage.total||coverage.reports?'<p>Transfer active responsibilities and reporting staff before changing authority.</p>':
   !authority.destinations.length?'<p>No eligible workforce destinations are available.</p>':
   form('people-workforce-change',id+'<input type="hidden" name="revision" value="'+e(authority.revision)+'">'+
    options('New workforce authority','destination',[['','Select a role and department'],...authority.destinations.map(x=>[x.key,x.label])])+
    reason+'<label class="field full"><span><input type="checkbox" required name="reviewedCoverage"> I reviewed active work and reporting coverage.</span></label>',
    'Record authority change')):'')+
  (specialistContinuity?panel('Specialist availability and continuity',
   'Pause new offers without cancelling accepted work, agreed fees, records or confidential files.',
   '<p><strong>Availability:</strong> '+e(specialistContinuity.availability)+
   ' · '+e(specialistContinuity.activeCount)+' active commissions · '+e(specialistContinuity.offerCount)+' unaccepted offers'+
   ' · '+e(specialistContinuity.reservedSlots)+' reserved slots</p>'+
   (specialistContinuity.status==='active'&&p.approved?form('specialist-pause',id+reason,'Pause new allocations and withdraw pending offers'):'')+
   '<div class="small-list">'+[...specialistContinuity.commissions,...specialistContinuity.offers].map(job=>
    record('Academic obligation',job.deadline||'Reviewed timeline',job.id,job.status,
     a.role==='root'?b('Open job','continuity-job',job.id,'small primary'):'')).join('')+'</div>'+
   (specialistContinuity.mayOffboard?form('people-offboard',id+reason,'Offboard Specialist and retain records'):
    '<p class="subtle">Resolve or transfer accepted work and clear pending offers before permanent departure. Finance records are retained.</p>')):'')+
  '<details class="optional-admin-tools account-security-tools"><summary>Account access and security actions</summary>'+
   '<p>Only use these when needed. IPS records each access or status change; passwords are never shown to staff.</p>'+
   (a.role==='root'&&managesWorkforce&&p.status==='active'?
    '<p>To change this employee’s department or role, suspend the account first and review workload coverage.</p>':'')+
   (p.status==='invited'&&managesWorkforce?'<div class="case-actions">'+b('Reissue secure invitation','person-reinvite',p.id,'small')+'</div>':'')+
   (canRecover(a,p)?'<div class="case-actions">'+b('Email password reset link','person-recover',p.id,'small')+'</div>':'')+
   (canSuspend(a,p)?'<div class="case-actions">'+b('Suspend account','person-suspend',p.id,'small danger')+'</div>':'')+
   (p.status==='suspended'&&a.role==='root'?'<div class="case-actions">'+b('Reactivate account','person-reactivate',p.id,'small')+'</div>':'')+
   (a.role==='root'||isManagedStaff?form('person-session-revoke',id+reason,'Revoke all sessions'):'')+
   (managesWorkforce&&p.status!=='disabled'&&!coverage.total&&!coverage.reports?
    form('people-offboard',id+reason,'Offboard employee without deleting records'):'')+
   (a.role==='root'&&p.role==='staff'&&managerChoices.length?
    form('people-reassign',id+options('New departmental manager','managerId',managerChoices)+reason,
     'Reassign employee'):'')+
  '</details>'+
  (state.personDecision?.id===p.id?panel(state.personDecision.decision==='suspend'?'Confirm account suspension':'Confirm account reactivation',
   state.personDecision.decision==='suspend'?'Existing sessions will lose access. The account and its records are retained.':
    'Only the current reviewed role and department will regain access. Previous sessions remain revoked.',
   form('people-account-decision',id+'<input type="hidden" name="decision" value="'+e(state.personDecision.decision)+'">',
    state.personDecision.decision==='suspend'?'Confirm suspension':'Confirm reactivation')+
    '<div class="case-actions">'+b('Cancel account decision','person-cancel-decision')+'</div>'):'')+
  panel('Recorded account management history','Actions are attributed to authorized IPS personnel.',history));
}
function canRecover(a,p){return p.verified&&p.status==='active'&&
 (a.role==='root'||(a.role==='manager'&&p.role==='staff'&&p.managerId===a.id)||
 (['manager','staff'].includes(a.role)&&
 ((a.department==='client_relations'&&p.role==='student')||(a.department==='specialist_network'&&p.role==='specialist'))))}
function canApprove(a,p){return p.role==='specialist'&&p.status==='pending_review'&&p.verified&&
 (a.role==='root'||(a.role==='manager'&&a.department==='specialist_network'))}
function canSuspend(a,p){return p.status==='active'&&(a.role==='root'||(a.role==='manager'&&p.role==='staff'&&p.managerId===a.id))}
const privateFileLink=(href,file,label='Download ↓')=>'<a href="'+e(href)+'" download="'+e(file.filename)+'" data-ips-private-download="'+e(file.sha256||'')+'">'+e(label)+'</a>';
async function downloadPrivateFile(link){
 if(link.getAttribute('aria-busy')==='true')return;
 const parent=link.closest('.file-item')||link.parentElement;
 let note=parent.querySelector('[data-private-download-status]');
 if(!note){note=document.createElement('span');note.dataset.privateDownloadStatus='';parent.append(note);}
 link.setAttribute('aria-busy','true');
 note.className='subtle';note.setAttribute('role','status');note.textContent='Checking the private document…';
 const lens=state.rootLens,accountId=state.account?.id;
 try{
  const response=await fetch(link.href,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000),
   headers:lens?{'X-IPS-Root-Workspace-Target':lens.account.id}:{}});
  if(response.status===401||response.status===403||response.status===404)
   throw Error('This private download is not available to your current account. Sign in with the authorized account or contact IPS.');
  if(!response.ok||!response.headers.get('Content-Disposition')?.startsWith('attachment;'))
   throw Error('Private document storage is currently unavailable. No file was saved. Retry here or use Report download issue if it continues.');
  const bytes=await response.arrayBuffer();
  const expected=link.dataset.ipsPrivateDownload;
  if(/^[a-f0-9]{64}$/i.test(expected)){
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   if(digest!==expected.toLowerCase())
    throw Error('The private document could not be verified. No file was saved. Use Report download issue to contact IPS.');
  }
  if(!link.isConnected||state.rootLens!==lens||state.account?.id!==accountId)return;
  const url=URL.createObjectURL(new Blob([bytes],{type:response.headers.get('Content-Type')||'application/octet-stream'}));
  const save=document.createElement('a');save.href=url;save.download=link.download;document.body.append(save);
  save.click();save.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  note.textContent='Private download started.';
 }catch(error){
  if(!link.isConnected)return;
  note.className='notice error';note.setAttribute('role','alert');
  note.textContent=error instanceof Error&&/^(This private |Private document |The private document )/.test(error.message)?error.message:
   'Private document download was interrupted. No file was saved. Retry here or use Report download issue if it continues.';
 }finally{link.removeAttribute('aria-busy');}
}
async function quoteDetail(q,a){
 if(!q)return '';
 const [d,docs]=await Promise.all([
  api('/academic/quotes/'+encodeURIComponent(q.id)+'/messages'),
  api('/academic/quotes/'+encodeURIComponent(q.id)+'/files')]);
 const manager=state.account?.role==='root'||['root','manager','staff'].includes(a.role);
 const thread='<div class="messages">'+(d.messages.length?d.messages.map(m=>
  '<article class="message"><small>'+e(m.actorRole==='root'?'Nyoro · IPS':m.actorRole==='student'?'Student / Researcher':'IPS team')+
  ' · '+date(m.createdAt)+'</small><p>'+e(m.body)+'</p></article>').join(''):
  empty('No messages yet. Your reply will appear here.'))+'</div>';
 const chat=form('quote-message',
  '<input type="hidden" name="quoteId" value="'+e(q.id)+'">'+
  (manager?options('Recipient','audience',[['student','Student / Researcher'],['internal','Internal IPS note']]):'')+
  textarea('Write a reply','body','Ask a question or reply in writing'),'Send message');
 const docRows=(docs.files||[]).map(f=>'<article class="file-item"><div><strong>'+
  e(f.filename)+'</strong><small>'+e(f.audience==='internal'?'Internal IPS document':'Academic enquiry document')+
  ' · '+date(f.createdAt)+'</small></div>'+privateFileLink('/api/academic/quote-files/'+encodeURIComponent(f.id),f)+
  (a.role==='student'&&!state.rootLens?b('Report download issue','support-context','quote::'+q.id+'::document_download::'+f.id,'small'):'')+'</article>').join('');
 const docsPanel=panel('Supporting documents','Attach your instructions, institution guidelines or reference drafts before the quotation is agreed.',
  '<div class="file-tray">'+(docRows||empty('No supporting documents yet.'))+'</div>'+
  form('quote-upload','<input type="hidden" name="quoteId" value="'+e(q.id)+'">'+
   (manager?options('Document audience','audience',[['student','Student / Researcher'],['internal','IPS internal']]):'')+
   field('PDF, DOCX or TXT (up to 20 MB)','upload','file','','true'),
   'Upload document'));
 const authorizedQuoteManager=!state.rootLens&&
  (a.role==='root'||a.role==='manager'&&a.department==='client_relations');
 let capacityPanel='';
 if(authorizedQuoteManager&&['received','scoped','offered','expired'].includes(q.status)){
  const {feasibility:f}=await api('/academic/quotes/'+encodeURIComponent(q.id)+'/feasibility',{operator:true});
  capacityPanel=panel('Academic feasibility review','Current declared capacity is advisory. Verify discipline, specific software competence, scope and timing before issuing written terms.',
   '<div data-feasibility-summary><p><strong>Eligible with open capacity:</strong> '+e(f.availableCount)+'</p>'+
   (f.requiredTools?.length?'<p>Required reviewed software: '+e(f.requiredTools.join(', '))+'</p>':'')+
   (f.deadline?'<p><strong>Requested or agreed date:</strong> '+e(f.deadline)+
    ' · '+e(f.calendarDaysRemaining)+' calendar day(s) remaining</p>'+
    '<p><strong>Normal turnaround fits:</strong> '+e(f.normalTurnaroundFits)+'</p>':'<p>No fixed date requested.</p>')+
   (f.earliestNormalDays!==null?'<p>Earliest declared normal turnaround: '+e(f.earliestNormalDays)+' day(s).</p>':'')+
   (!f.availableCount||f.deadline&&f.normalTurnaroundFits===0?
    '<p class="next-action">Confirm a viable alternative or negotiate scope and timing. Do not promise unavailable capacity.</p>':'')+
   '<p class="subtle">Estimates are not reserved slots or Specialist consent. The review note and written terms must reflect actual feasibility.</p></div>');
 }
 const briefVersion='<input type="hidden" name="scopeRevision" value="'+e(q.scopeRevision??0)+'">';
 const today=new Date().toISOString().slice(0,10);
 const quoteDateField=(label,name,value)=>'<label class="field">'+e(label)+
  '<input type="date" name="'+e(name)+'" min="'+e(today)+'" value="'+e(value||'')+'"></label>';
 const quoteRevisionField=value=>'<label class="field">Included revision rounds<select name="revisionAllowance">'+
  Array.from({length:6},(_,n)=>'<option value="'+n+'"'+(n===(value??1)?' selected':'')+'>'+n+'</option>').join('')+
  '</select></label>';
 const clarificationActions=a.role==='student'&&q.status==='clarify'&&(!state.rootLens||state.isEvaluation)?
  panel('Clarification requested by IPS','Send your updated instructions back into the academic scope review queue.',
   form('quote-resubmit',
    '<input type="hidden" name="quoteId" value="'+e(q.id)+'">'+briefVersion+
    textarea('Your academic clarification','clarification','Explain exactly what IPS requested and what you need')+
    textarea('Revised requirements (optional)','requirements','Replace the original brief if its scope changed',false)+
    '<label class="field full">Required software (comma-separated)<input name="requiredTools" value="'+e((q.requiredTools||[]).join(', '))+'"></label>',
    'Resubmit for academic scope review')):'';
 const decisionActions=a.role==='student'&&q.status==='offered'&&(!state.rootLens||state.isEvaluation)?
  '<div class="case-actions">'+quoteDecisionButton('Accept quotation','quote-accept',q,'primary')+
   quoteDecisionButton('Decline quotation','quote-decline',q)+'</div>':'';
 const adminActions=authorizedQuoteManager&&q.status==='received'?
  panel('Review academic scope','',
   form('scope',briefVersion+options('Decision','decision',[['approved','Approve appropriate support'],
    ['clarify','Ask for clarification'],['declined','Decline scope']])+
    textarea('Review note','note','Explain the permitted academic scope'),
    'Record review',' data-id="'+e(q.id)+'"')):authorizedQuoteManager&&q.status==='scoped'?
  panel('Send written quotation','',
   form('offer',briefVersion+field('Reviewed amount (PLN)','pricePLN','number','250.00')+
    textarea('Academic deliverables','deliverables','Describe the permitted work')+
    textarea('Quotation terms','terms','Scope, deadlines and revisions')+
    quoteRevisionField(1)+quoteDateField('Agreed delivery date (if fixed)','deliveryDeadline',q.deadline)+
    quoteDateField('Offer valid until (UTC)','expires',''),
    'Send quotation',' data-id="'+e(q.id)+'"')):'';
 const authorizedIntake=!state.rootLens&&(a.role==='root'||a.role==='manager'&&a.department==='client_relations');
 let ownershipPanel='';
 if(!state.rootLens&&['root','manager','staff'].includes(a.role)&&
  (a.role==='root'||a.department==='client_relations')){
  const claimable=!q.assignedTo&&['received','clarify','scoped'].includes(q.status);
  const current='<p><strong>Responsible:</strong> '+e(q.assignedTo||'Not yet assigned')+'</p>';
  if(authorizedIntake){
   const people=(await api('/administration/people',{operator:true})).people.filter(p=>
    ['manager','staff'].includes(p.role)&&p.department==='client_relations'&&p.status==='active');
   const history=await api('/academic/quotes/'+encodeURIComponent(q.id)+'/ownership',{operator:true});
   const trail=history.history.length?
    '<div class="small-list">'+history.history.slice(-5).reverse().map(h=>
     '<p><strong>'+e(h.action)+' → '+e(h.to)+'</strong><small> · '+date(h.at)+
      '</small>'+(h.reason?'<span>'+e(h.reason)+'</span>':'')+'</p>').join('')+'</div>':'';
   ownershipPanel='<details class="optional-admin-tools"><summary>Change responsible person or view assignment history</summary>'+
    '<p>Reviews automatically assign an unowned enquiry to the reviewer. Only open this when you need to delegate or transfer responsibility.</p>'+
    current+
    (['received','clarify','scoped','offered','offer_delivery_failed'].includes(q.status)&&people.length?
     form('quote-assign',
      '<input type="hidden" name="quoteId" value="'+e(q.id)+'">'+
      options('Responsible Client Relations employee','assigneeId',people.map(p=>[p.id,p.name||p.email]))+
      textarea('Optional handoff note','reason','Only if additional context is useful',false),
      'Assign responsibility'):'')+trail+'</details>';
  }else ownershipPanel=(claimable&&a.role==='staff'?
   '<div class="case-actions quick-owner-action">'+b('Take this enquiry','quote-claim',q.id,'primary')+
   '<span class="subtle">The system records that you accepted responsibility.</span></div>':'')+
   '<p class="subtle">Responsible: '+e(q.assignedTo||'Not yet assigned')+'</p>';
 }
 const revisionActions=authorizedQuoteManager&&['offered','expired'].includes(q.status)?
  panel('Revise written quotation','Preserve every earlier amount, scope and expiry. The Student must review this new version.',
   form('quote-revise',
    '<input type="hidden" name="quoteId" value="'+e(q.id)+'">'+
    '<input type="hidden" name="offerVersion" value="'+e(q.offerVersion)+'">'+
    '<label class="field">Revised amount in PLN<input name="pricePLN" type="number" step="0.01" min="0.01" required value="'+e((q.priceMinor/100).toFixed(2))+'"></label>'+
    '<label class="field full">Revised academic deliverables<textarea name="deliverables" required>'+e(q.deliverables||'')+'</textarea></label>'+
    '<label class="field full">Revised quotation terms<textarea name="terms" required>'+e(q.terms||'')+'</textarea></label>'+
    quoteRevisionField(q.revisionAllowance)+quoteDateField('Agreed delivery date (if fixed)','deliveryDeadline',q.deliveryDeadline??q.deadline)+
    quoteDateField('Valid until (UTC date)','expires',q.expires>=today?q.expires:'')+
    textarea('Reason for revision','reason','Document what changed from the previous offer'),
    'Issue revised quotation')):'';
 const summary='<div class="case-summary"><div class="kicker">ENQUIRY / '+e(q.id)+'</div><h3>'+
   e(q.subject)+'</h3><p>'+e(q.requirements)+'</p>'+
   (q.priorCommissionId?'<p><strong>Linked previous job:</strong> '+e(q.priorCommissionId)+' · '+e(q.engagementType==='returning_engagement'?'New engagement':'Additional scope')+'. Separate written acceptance is required; earlier terms are unchanged.</p>':'')+'<div class="separator"></div>'+
   '<div class="case-flow"><span>'+e(q.academicLevel)+'</span><span>'+e(q.serviceName)+'</span>'+
   stat(q.status)+'</div>'+(q.requiredTools?.length?'<p><strong>Required software:</strong> '+e(q.requiredTools.join(', '))+'</p>':'')+'<p><strong>Requested deadline:</strong> '+e(q.deadline||'To be agreed')+'</p>'+
   (q.offerVersion?'<p><strong>Quotation version:</strong> '+e(q.offerVersion)+'</p>'+
    '<p><strong>Agreed delivery date:</strong> '+e((q.deliveryDeadline??q.deadline)||'As specified in the written terms')+'</p>'+
    '<p><strong>Included revision rounds:</strong> '+e(q.revisionAllowance??1)+'</p>':'')+
   (q.status==='accepted'&&q.commissionProjectionPending?'<p class="next-action">Your acceptance is recorded. IPS is preparing the academic commission; no payment has been collected.</p>':'')+
   (q.expires?'<p><strong>Offer valid until (UTC):</strong> '+e(q.expires)+'</p>':'')+
   (q.scopeNote?'<p><strong>Reviewed scope:</strong> '+e(q.scopeNote)+'</p>':'')+
   (q.deliverables?'<p><strong>Deliverables:</strong> '+e(q.deliverables)+'</p>':'')+
   (Number.isInteger(q.priceMinor)?'<p><strong>Written quotation:</strong> '+price(q.priceMinor)+'</p>':'')+
   (q.terms?'<p><strong>Terms:</strong> '+e(q.terms)+'</p>':'')+
   decisionActions+'<div class="case-actions">'+b('← Back to quotations','close-case')+
   (a.role==='student'&&!state.rootLens?b('Ask about this quotation','support-context','quote::'+q.id+'::'+(q.offerVersion?'quotation_dispute':'quotation_delay'),'quiet'):'')+'</div></div>';
 return '<section class="mt"><div class="section-head"><h2>Enquiry & written conversation</h2></div>'+
 '<div class="case-layout"><div>'+summary+capacityPanel+clarificationActions+adminActions+
 (q.status==='received'&&authorizedQuoteManager?
  '<p class="subtle next-step-hint">Review the scope above. IPS will assign you responsibility automatically.</p>':'')+
 docsPanel+revisionActions+ownershipPanel+
 '</div><section class="case-chat"><h3>Messages</h3>'+thread+chat+'</section></div></section>';
}
async function researchWorkroom(p,a){
 const owner=a.role==='student'&&p.studentId===a.id;
 if(state.rootLens||!(owner||a.role==='root'||a.role==='specialist'&&p.specialistId===a.id))return '';
 const endpoint='/operations/'+encodeURIComponent(p.id)+'/research-data';
 const {files,mayShare}=await api(endpoint);
 const hidden=(name,value)=>'<input type="hidden" name="'+e(name)+'" value="'+e(value)+'">';
 const check=(name,label,required=true)=>'<label class="check"><input type="checkbox" name="'+e(name)+'"'+(required?' required':'')+'> '+e(label)+'</label>';
 const rows=files.map(f=>'<article class="file-item"><div><strong>'+e(f.filename)+'</strong><p>'+
  (f.shared?'Shared with the current assigned Specialist':'Restricted; not shared with a Specialist')+
  '</p><small>'+e(f.sha256.slice(0,12))+'</small></div><aside><a download href="/api'+endpoint+'/'+encodeURIComponent(f.id)+'">Download restricted extract ↓</a></aside></article>'+
  (owner&&(mayShare&&!f.shared||f.priorGrant)?form('research-access',
   hidden('commissionId',p.id)+hidden('fileId',f.id)+hidden('sha256',f.sha256)+hidden('grantRevision',f.grantRevision)+
   hidden('decision',f.priorGrant?'revoke':'share')+
   (f.priorGrant?'':check('authorizeShare','I am authorized to share this exact minimized extract with the current assigned Specialist.')),
   f.priorGrant?'Remove Specialist access':'Share with assigned Specialist'):'')).join('');
 return panel('Restricted research material','For participant-related work, upload only a permitted, de-identified minimum extract. Never upload identifying data, consent forms, or the re-identification key. Ordinary case attachments and messages are not for participant data.',
  (rows||empty('No restricted research material is available to this account.'))+
  (owner&&!['completed','cancelled','closed'].includes(p.status)?form('research-upload',
   hidden('commissionId',p.id)+field('Choose minimized UTF-8 TXT (512 KB maximum)','upload','file','','true')+
   check('researchMinimized','I removed identifiers and included only the minimum needed. No re-identification key is attached.')+
   check('researchPermission','I have permission to use this de-identified extract for the agreed work.'),
   'Save privately without sharing'):''));
}
async function commissionDetail(p,a){
 if(!p)return '';
 const [msgData,fileData]=await Promise.all([
  api('/academic/commissions/'+encodeURIComponent(p.id)+'/messages'),
  api('/operations/'+encodeURIComponent(p.id)+'/files')]);
 const rootFileData=state.rootLens&&state.account?.role==='root'?await api('/operations/'+encodeURIComponent(p.id)+'/files',{operator:true}):null;
 const isRoot=state.account?.role==='root';
 const specialist=a.role==='specialist'&&p.specialistId===a.id;
 const student=a.role==='student'&&p.studentId===a.id;
 const assisted=!!state.rootLens,canSimulate=!assisted||state.isEvaluation;
 const directRoot=isRoot&&!assisted;
 const canAllocate=directRoot||a.role==='manager'&&a.department==='academic_delivery';
 const canQuality=directRoot||a.role==='manager'&&a.department==='quality_assurance';
 const operator=directRoot||['manager','staff'].includes(a.role);
 let actions='';
 const coverage=p.specialistCoverageRequest;
 const acceptedCoverage=['specialist_assigned','correction_requested','student_revision_requested'].includes(p.status)&&p.specialistId&&Number.isSafeInteger(p.assignmentVersion)&&p.acceptedAssignment?.version===p.assignmentVersion;
 if(specialist&&!assisted&&acceptedCoverage){
  actions+=panel('Deadline and capacity concern','If you cannot meet the accepted scope, inform IPS early. Reporting a concern does not change the contractual date or remove the assignment.',
   (coverage?.specialistId===a.id?'<p>'+stat(coverage.status)+' '+e(coverage.source==='ips_delivery'?'IPS delivery concern: ':'Your reported concern: ')+e(coverage.reason)+'</p>'+(coverage.resolutionNote?'<p>'+e(coverage.resolutionNote)+'</p>':''):'')+
   (coverage?.status==='pending'?'':form('specialist-coverage','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="assignmentVersion" value="'+e(p.assignmentVersion)+'">'+
    textarea('Capacity or deadline concern','reason','Explain the risk and a viable recovery proposal'),'Report concern to IPS')));
 }
 if(canAllocate&&!assisted&&coverage?.status==='pending')
  actions+=panel('Specialist coverage request','The accepted client terms and Specialist obligation remain unchanged until authorized action.',
   '<p>'+e(coverage.source==='ips_delivery'?'Documented IPS escalation: ':'Specialist report: ')+e(coverage.reason)+'</p>'+form('coverage-review','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="requestId" value="'+e(coverage.id)+'">'+
    textarea('Written continuation plan','note','Document the feasible plan without unilaterally changing agreed terms'),'Record continuation plan'));
 if(canAllocate&&!assisted&&acceptedCoverage&&coverage?.status!=='pending')
  actions+=panel('Escalate a progress concern','Record actual follow-up and suspected non-response. IPS will review the existing obligation; this does not remove the Specialist or change the deadline.',form('coverage-escalate','<input type="hidden" name="commissionId" value="'+e(p.id)+'"><input type="hidden" name="assignmentVersion" value="'+e(p.assignmentVersion)+'"><input type="hidden" name="expectedSpecialistId" value="'+e(p.specialistId)+'">'+textarea('Documented contact and progress concern','reason','Record written follow-up and the progress risk observed'),'Escalate to IPS review'));
 if(directRoot&&acceptedCoverage)
  actions+='<details class="optional-root-tools"><summary>Replace assigned Specialist</summary>'+
   form('specialist-reallocate','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="expectedStatus" value="'+e(p.status)+'">'+
    '<input type="hidden" name="expectedAssignmentVersion" value="'+e(p.assignmentVersion)+'">'+
    '<input type="hidden" name="expectedSpecialistId" value="'+e(p.specialistId)+'">'+
    textarea('Replacement reason','reason','Record the need for new qualified coverage')+
    '<label class="check"><input type="checkbox" name="confirmedAssignmentChange" required> Confirm release of this exact assignment; preserve the former accepted fee and records.</label>',
    'Return to allocation for replacement')+'</details>';
 const holdable=['awaiting_payment_integration','ready_for_assignment','specialist_assigned','root_in_progress','qa_pending','client_delivery','correction_requested','student_revision_requested'];
 if(!assisted&&(a.role==='root'||a.role==='manager'&&['client_relations','academic_delivery','quality_assurance'].includes(a.department))&&(holdable.includes(p.status)||p.status==='on_hold'))
  actions+='<details class="optional-root-tools"><summary>'+(p.status==='on_hold'?'Review and resume paused work':'Pause work for documented review')+'</summary>'+
   form('commission-hold','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="decision" value="'+(p.status==='on_hold'?'resume':'pause')+'">'+
    '<input type="hidden" name="expectedStatus" value="'+e(p.status)+'">'+
    '<input type="hidden" name="holdId" value="'+e(p.operationalHold?.id||'')+'">'+
    textarea('Reason and operational review','reason','Document why work is being paused or the issue has been resolved'),
    p.status==='on_hold'?'Resume original stage':'Pause academic work')+'</details>';
 if(student&&!assisted)actions+=panel('Additional or future academic support','A new reviewed written scope will not change this accepted contract.',
  '<div class="case-actions">'+b('Request linked additional scope','linked-engagement',p.id,'small')+'</div>');
 if(!assisted&&['root','manager'].includes(a.role)){
  const coverage=await api('/operations/'+encodeURIComponent(p.id)+'/coverage');
  if(coverage.choices.length)actions+='<details class="optional-root-tools"><summary>Department responsibility and handoff</summary>'+
   coverage.choices.map(c=>panel(c.department.replaceAll('_',' '),'Current owner: '+(c.ownerId||'Unassigned'),
    c.employees.length?form('department-handoff','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
     '<input type="hidden" name="department" value="'+e(c.department)+'">'+
     options('Responsible employee','assigneeId',c.employees.map(x=>[x.id,x.name+' · '+x.role]))+
     textarea('Handoff reason','reason','Document the individual case transfer'),'Transfer this responsibility'):
     empty('No eligible replacement in this department.'))).join('')+'</details>';
 }
 if(isRoot&&state.isEvaluation&&!state.rootLens&&
    p.status==='awaiting_payment_integration'&&
    String(p.subject||'').startsWith('[IPS-TOUR] '))
  actions+=panel('Fictional tour commissioning — no payment',
   'Restricted to this isolated review. This explicitly simulates the missing payment integration. It does NOT charge a customer or verify a payment.',
   '<div class="case-actions">'+b('Advance fictional tour only','tour-fictional-commission',p.id,'primary')+'</div>');
 if(canAllocate&&p.status==='ready_for_assignment'){
  const avail=await api('/operations/available-specialists?commissionId='+encodeURIComponent(p.id));
  const f=avail.feasibility;
  actions+=panel('Assign an academic Specialist','',
   avail.specialists.length?form('assignment-offer',
    '<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    options('Approved Specialist','specialistId',avail.specialists.map(s=>[s.id,s.name+' · '+s.availableSlots+' open slot(s) · '+s.turnaroundDays+'d turnaround']))+
    field('Proposed Specialist fee (PLN)','feePLN','number','e.g. 150')+
    textarea('Assignment scope and commercial terms','terms','Define permitted work, deadline, revision terms and fee'),
    'Send assignment offer'):empty('No approved Specialist currently covers the entire scope with available capacity.'));
  if(f&&(!f.availableCount||f.deadline&&f.normalTurnaroundFits===0))
   actions+=panel('Allocation exception','Current capacity or normal turnaround does not fit the scope. Escalate a documented recovery plan; no accepted terms change automatically.',
    form('allocation-escalate','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
     textarea('Capacity concern and proposed recovery','reason','Record the problem, alternative coverage or written deadline discussion'),'Escalate allocation to Root'));
 }
 if(canAllocate&&p.status==='awaiting_specialist_acceptance')
  actions+=panel('Pending Specialist offer','Withdrawal leaves the commission available for a new allocation and does not change accepted fees.',
   p.assignmentOffer&&Number.isSafeInteger(p.assignmentOffer.version)?
    '<p><strong>Current offer:</strong> '+e(p.assignmentOffer.specialistId)+' · version '+e(p.assignmentOffer.version)+
    ' · '+e((p.assignmentOffer.feeMinor/100).toFixed(2))+' PLN</p><p>'+e(p.assignmentOffer.terms)+'</p>'+
    form('assignment-withdraw','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
     '<input type="hidden" name="offerVersion" value="'+e(p.assignmentOffer.version)+'">'+
     '<input type="hidden" name="offeredSpecialistId" value="'+e(p.assignmentOffer.specialistId)+'">'+
     textarea('Reason for withdrawal','reason','Document the availability or scope change'),'Withdraw unaccepted offer'):
    empty('The pending offer could not be verified. Refresh before changing the assignment.'));
 const pendingReview=(fileData.files||[]).find(f=>f.id===p.pendingFileId);
 const releasedReview=(fileData.files||[]).find(f=>f.id===p.releasedFileId);
 const reviewDocument=f=>'<p class="muted">Decision document: <strong>'+e(f.filename)+'</strong> · '+e(f.id)+'</p>';
 const qaFindingLabels={referencing_style:'Incorrect referencing style',unverifiable_reference:'Unverifiable reference',suspected_fabricated_findings:'Possible fabricated findings — investigate',plagiarism_concern:'Possible plagiarism — investigate',outside_agreed_scope:'Outside agreed academic scope',document_formatting:'Document formatting'};
 const findingLabel=k=>qaFindingLabels[k]||k;
 const findingText=ks=>(ks||[]).map(k=>e(findingLabel(k))).join(' · ');
 const qaTrail=(p.qaReviewHistory||[]).map(r=>'<article class="message"><small>'+date(r.at)+' · '+e(r.decision.replaceAll('_',' '))+' · '+e(r.fileId)+' · '+e(r.sha256?.slice(0,12)||'')+'</small>'+
  (r.findings?.length?'<p><strong>Findings:</strong> '+findingText(r.findings)+'</p>':'')+
  (r.resolvedFindings?.length?'<p><strong>Reviewed corrections:</strong> '+findingText(r.resolvedFindings)+'</p>':'')+'<p>'+e(r.note)+'</p></article>').join('');
 if((canQuality||specialist)&&qaTrail)actions+=panel('Document-specific quality review history','Each recorded review belongs to the exact submitted artifact. Concerns require human assessment and are not automatic misconduct findings.',qaTrail);
 if(!assisted&&(specialist||directRoot&&p.fulfilmentMode==='root')&&p.status==='qa_pending'&&pendingReview)
  actions+='<details class="optional-root-tools"><summary>Withdraw a mistaken draft</summary>'+
   reviewDocument(pendingReview)+form('withdraw-draft','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="fileId" value="'+e(pendingReview.id)+'">'+
    textarea('Private reason','reason','Explain why this draft should not be reviewed')+
    '<label class="check"><input type="checkbox" name="confirmed" required> Confirm withdrawal of this exact draft from review. This does not affect an earlier approved delivery.</label>',
    'Withdraw draft before review')+'</details>';
 if(canQuality&&p.status==='qa_pending'&&pendingReview)
  actions+=panel(p.fulfilmentMode==='root'?'Root-supervised release review':'Academic quality review',
   p.fulfilmentMode==='root'?'If Nyoro prepared this deliverable, the release is recorded as a supervised exception—not independent QA.':'Approve or request corrections before Student delivery.',
   reviewDocument(pendingReview)+form('quality','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="fileId" value="'+e(pendingReview.id)+'">'+
    options('Decision','decision',[['approve','Approve for release'],['return_for_correction','Request corrections']])+
    '<fieldset class="field full"><legend>Findings requiring correction or investigation (optional)</legend>'+
     Object.entries(qaFindingLabels).map(([k,label])=>'<label class="check"><input type="checkbox" name="qaFinding" value="'+e(k)+'"> '+e(label)+'</label>').join('')+'</fieldset>'+
    (p.qaOpenFindings?'<p class="next-action"><strong>Outstanding findings:</strong> '+findingText(p.qaOpenFindings.kinds)+'</p>'+
     '<input type="hidden" name="priorReviewFileId" value="'+e(p.qaOpenFindings.lastReviewFileId)+'">'+
     '<label class="check field full"><input type="checkbox" name="findingsResolved"> I reviewed the corrected artifact and verified each outstanding finding is resolved (approval only).</label>':'')+
    textarea('Review note','note','Document the evidence, required corrections or how previous findings were resolved'),
    'Record QA decision'));
 if(directRoot&&p.status==='client_delivery'&&releasedReview)
  actions+='<details class="optional-root-tools"><summary>Withdraw a mistaken delivery</summary>'+
   reviewDocument(releasedReview)+form('recall-delivery','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="fileId" value="'+e(releasedReview.id)+'">'+
    textarea('Private reason','reason','Record the correction needed; do not copy private document contents')+
    '<label class="check"><input type="checkbox" name="confirmed" required> Confirm withdrawal of this exact file from the Student workspace. Copies already downloaded cannot be removed.</label>',
    'Withdraw delivery and return to correction')+'</details>';
 if(student&&p.lastDeliveryRecallAt&&!p.releasedFileId)
  actions+=panel('A delivery is being corrected','IPS removed the file from this workspace and will send an updated delivery after quality review. This does not use a revision round.','');
 if(student&&canSimulate&&p.status==='client_delivery'&&releasedReview)
  actions+=panel('Review delivered work','The approved file is ready to download.',
   reviewDocument(releasedReview)+form('student-decision','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    '<input type="hidden" name="fileId" value="'+e(releasedReview.id)+'">'+
    options('Decision','decision',[['accept',assisted?'Simulate Student acceptance':'Accept completed support'],
     ['request_revision',assisted?'Simulate revision request':'Request revision']])+
    textarea('Revision details, if needed','note','What needs adjusting?',false),
    assisted?'Record fictional Student simulation':'Send my decision'));
 const fileRows=(fileData.files||[]).map(f=>'<article class="file-item"><div><strong>'+e(f.filename)+
   '</strong><small>'+e((f.purpose||'academic file').replaceAll('_',' '))+' · Uploaded '+date(f.createdAt)+
   ' · '+e(f.sha256?.slice(0,12)||'')+'</small></div>'+
   privateFileLink('/api/academic/files/'+encodeURIComponent(f.id),f)+
   ((student||specialist)&&!assisted?b('Report download issue','support-context','commission::'+p.id+'::document_download::'+f.id,'small'):'')+
   (student&&!assisted&&[p.releasedFileId,...(p.releasedFileHistory||[])].includes(f.id)?b('Dispute quality','support-context','commission::'+p.id+'::quality_dispute::'+f.id,'small'):'')+
   (student&&!assisted&&[p.releasedFileId,...(p.releasedFileHistory||[])].includes(f.id)?b('Report an authorship concern','support-context','commission::'+p.id+'::authorship_dispute::'+f.id,'small'):'')+
   (specialist&&!assisted&&((p.qaReviewHistory||[]).some(r=>r.fileId===f.id&&r.decision==='return_for_correction')||p.pendingFileId===f.id&&p.qaDecision==='return_for_correction')?b('Contest QA judgment','support-context','commission::'+p.id+'::quality_dispute::'+f.id,'small'):'')+'</article>').join('');
 if(student&&!assisted&&(p.status==='awaiting_payment_integration'||p.status==='on_hold'&&p.operationalHold?.previousStatus==='awaiting_payment_integration'))
  actions+=panel('Accepted quotation · commissioning not yet open',
   'You have not been charged. IPS will not begin paid work before verified commissioning. You may withdraw this request without a refund process because no payment was collected.',
   form('withdraw-unpaid',
    '<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
    textarea('Reason for withdrawal','reason','Tell IPS why you no longer want to proceed'),
    'Withdraw unpaid request'));
 const canDeliver=(directRoot&&p.fulfilmentMode==='root'||specialist&&canSimulate)&&['specialist_assigned','root_in_progress','correction_requested','student_revision_requested'].includes(p.status)&&p.paymentStatus!=='not_collected';
 const canReference=directRoot||canSimulate&&(student||specialist);
 const purposes=canDeliver&&canReference?[['deliverable','Deliverable for QA'],['reference','Supporting document']]:
   canDeliver?[['deliverable','Deliverable for QA']]:[['reference','Supporting document']];
 const upload=(canReference||canDeliver)?panel('Upload a document',
  'Private PDF, DOCX or TXT references and Specialist deliverables · up to 20 MB per document.',
  form('case-upload','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
   '<input type="hidden" name="previousPendingFileId" value="'+e(p.pendingFileId||'')+'">'+
   options('File type','purpose',purposes)+
   field('Choose file','upload','file','','true'),'Upload document')):'';
 const timeline=['Academic scope and quotation','Commission/payment verification',
  p.managedBy?'Root work allocation':'Specialist assignment',
  'Academic quality assurance','Secure final delivery'];
 const current=(p.milestones||[]).findIndex(m=>m.status==='pending'||m.status==='blocked');
 const flow='<div class="case-flow">'+timeline.map((name,i)=>
  '<span class="'+(current===i?'current':'')+'">'+e(name.split(' ').slice(0,3).join(' '))+'</span>').join('')+'</div>';
 const conversation='<div class="messages">'+(msgData.messages.length?msgData.messages.map(m=>
  '<article class="message"><small>'+e(m.actorRole==='root'?'Nyoro · IPS':m.actorRole==='student'?'Student / Researcher':
    m.actorRole==='specialist'?'Academic Specialist':'IPS team')+' · '+e(m.audience)+
    ' · '+date(m.createdAt)+'</small><p>'+e(m.body)+'</p></article>').join(''):
    empty('No correspondence yet. Start with a short message.'))+'</div>'+
  form('commission-message','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
   ((operator||assisted)?options('Send to','audience',
      [['student','Student / Researcher'],['specialist','Assigned Specialist'],['shared','Both']]):'')+
   textarea('Message','body','Write a message about this job'),'Send message');
 if(isRoot&&!state.rootLens){
  if(p.status==='root_in_progress'){
   const [sourceData,supplierDocs]=await Promise.all([
    api('/operations/'+encodeURIComponent(p.id)+'/outsourcing',{operator:true}),
    api('/operations/'+encodeURIComponent(p.id)+'/external-files',{operator:true})]);
   const arrangement=sourceData.privateFulfilment;
   const authorized=arrangement?.activationStatus==='authorized';
   const files=supplierDocs.files||[];
   const fileRows=files.length?'<div class="file-tray">'+files.map(f=>
    '<article class="file-item"><div><strong>'+e(f.filename)+'</strong>'+
     '<small>'+e(f.kind.replaceAll('_',' '))+' · SHA-256 '+e(f.sha256.slice(0,14))+
     ' · '+date(f.createdAt)+'</small></div>'+
     '<div class="case-actions"><a href="/api/operations/external-files/'+encodeURIComponent(f.id)+
     '" download>Download privately ↓</a>'+
     (f.kind==='supplier_return'&&f.status==='private'&&authorized?
      b('Submit for QA','external-qa',p.id+'::'+f.id,'small'):'')+'</div></article>').join('')+
    '</div>':empty('No supplier files stored in the Root-only vault yet.');
   actions+='<details class="optional-root-tools"'+(arrangement?.mode==='private_external'?' open':'')+
    '><summary>Optional: use an external academic provider</summary>'+
    '<p>Skip this if IPS is handling the work directly. Only Nyoro can access third-party agreements and files.</p>'+
    panel('Private external sourcing & document vault',
    'When a third party is involved, verify confidentiality, consent and academic-integrity requirements before using their work.',
    '<p><strong>Arrangement:</strong> '+e(arrangement?.providerReference||'Not yet registered')+
    ' · '+e(authorized?'Authorized and recorded':'Not yet authorized')+'</p>'+
    form('root-outsourcing','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
      field('External provider reference','provider','text','Private name or reference')+
      textarea('Private brief','instructions','Instructions and minimum necessary academic scope'),
      'Record or update private sourcing')+
    (arrangement?.mode==='private_external'&&!authorized?
     form('root-outsourcing-authorize','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
      field('Signed NDA / contract reference','agreementReference','text','Identifiable executed agreement')+
      field('Permitted client disclosure / consent reference','clientDisclosureReference','text','Relevant terms or authorization')+
      '<label class="check"><input type="checkbox" name="confidentialityChecked" required> Confidentiality obligations verified</label>'+
      '<label class="check"><input type="checkbox" name="academicIntegrityChecked" required> Permitted academic assistance independently reviewed</label>'+
      '<label class="check"><input type="checkbox" name="minimumNecessaryDataOnly" required> Supplier receives only minimum necessary personal data</label>',
      'Authorize private sourcing'):'')+
    (arrangement?.mode==='private_external'?
      form('root-external-file','<input type="hidden" name="commissionId" value="'+e(p.id)+'">'+
       options('Document type','kind',[['agreement','NDA or contract'],['instructions','Private work instructions'],
        ['supplier_return','Supplier returned work for QA'],['qa_reference','Private QA reference']])+
       field('Upload Root-only document (up to 5 MB)','upload','file','','true'),
       'Store in private vault'):'')+files)+'</details>';
  }
 }
 const nextStage={
  awaiting_payment_integration:'Commissioning cannot begin before secure payment setup. You may withdraw this unpaid request.',
  ready_for_assignment:'IPS Academic Delivery must offer the permitted work to an eligible Specialist.',
  awaiting_specialist_acceptance:'An approved Specialist is reviewing the offered scope, fee and deadline.',
  specialist_assigned:'The accepted Specialist prepares the agreed academic work and securely submits it.',
  root_in_progress:'You are managing this job. Upload the completed document for academic quality review. External sourcing is optional.',
  qa_pending:'An accountable IPS quality reviewer must verify the submitted work before release.',
  correction_requested:'The responsible Specialist or IPS coordinator must correct QA findings.',
  student_revision_requested:p.fulfilmentMode==='root'?'Nyoro must address the Student’s permitted revision request.':'The Specialist must address the Student’s permitted revision request.',
  client_delivery:'The Student reviews the approved delivery and may accept or request an included revision.',
  on_hold:'IPS has paused work for a documented review. Existing terms, files and payment status are retained.',
  completed:'The Student accepted delivery. The academic work history remains available.',
  cancelled:'This request was withdrawn or closed without a completed commission.'
 };
 const overview='<div class="case-summary"><span class="kicker">ACADEMIC JOB / '+e(p.id)+'</span>'+
  '<h3>'+e(p.subject)+'</h3><p>'+e(p.requirements)+'</p>'+
  (p.priorCommissionId&&a.role!=='specialist'?'<p><strong>Linked previous job:</strong> '+e(p.priorCommissionId)+' · '+e(p.engagementType==='returning_engagement'?'New engagement':'Additional scope')+'. Separate accepted scope and payment record.</p>':'')+
  '<div class="case-actions">'+stat(p.status)+
   '<span class="pill">'+e(p.serviceName)+'</span></div>'+
  (p.requiredTools?.length?'<p><strong>Required software:</strong> '+e(p.requiredTools.join(', '))+'</p>':'')+
  '<p class="next-action"><strong>What happens next:</strong> '+e(nextStage[p.status]||'IPS will confirm the next permitted action in writing.')+'</p>'+flow+
  '<p><strong>Last updated:</strong> '+date(p.updatedAt)+'</p>'+
  '<p><strong>Included revision rounds:</strong> '+e(p.revisionAllowance??1)+
   ' · <strong>Revision requests used:</strong> '+e(p.revisionCount||0)+'</p>'+
  '<p><strong>Delivery:</strong> '+e(p.deadline||'As agreed in your quotation')+'</p>'+
  '<p><strong>Company responsibility:</strong> '+e(p.managedBy?'Nyoro · IPS Root':
    p.specialistId?'Assigned IPS Specialist':'IPS Academic Delivery')+'</p>'+
  (isRoot&&!state.rootLens&&rootCanTakeOver(p)?
   '<div class="case-actions quick-owner-action">'+rootTakeoverButton(p)+
   '<span class="subtle">'+e(p.status==='awaiting_specialist_acceptance'?
     'The pending Specialist offer will be withdrawn and its recipient notified.':
     p.specialistId?'This replaces the current Specialist and notifies them.':
     'One action: Nyoro becomes responsible for this job.')+'</span></div>':'')+
  (isRoot&&p.status==='root_in_progress'&&p.managedBy?
   '<p class="next-action"><strong>You manage this job.</strong> Upload the deliverable below; quality review follows automatically.</p>':'')+
  (p.qaMode==='root_supervised_exception'?'<p><strong>Quality record:</strong> IPS Root-supervised release exception</p>':'')+
  '<div class="case-actions">'+b('← Back to jobs','close-case')+
   b('Open inbox','tab-inbox')+(specialist&&!assisted?b('Report job access issue','support-context','commission::'+p.id+'::assignment_access','quiet'):'')+'</div></div>';
 return '<section class="mt"><div class="section-head"><div><span class="kicker">SINGLE JOB WORKSPACE</span>'+
  '<h2>Work, messages & delivery</h2></div></div>'+
  '<div class="case-layout"><div>'+overview+
   panel('Files & delivery','All permitted supporting files and released work are here.',
    '<div class="file-tray">'+(fileRows||empty('No documents yet. Upload a file below.'))+'</div>')+
   (await researchWorkroom(p,a))+
   (rootFileData?panel('Root-only documents','Drafts, QA-rejected versions and internal files visible only to Nyoro.',
    '<div class="file-tray">'+rootFileData.files.filter(f=>!fileData.files.some(x=>x.id===f.id)).map(f=>
     '<article class="file-item"><strong>'+e(f.filename)+'</strong><a download href="/api/academic/files/'+e(f.id)+'">Download as Root ↓</a></article>').join('')+'</div>'):'')+
   upload+actions+'</div><section class="case-chat"><h3>Job messages</h3>'+
   '<p>Communication stays attached to the academic job.</p>'+conversation+'</section></div></section>';
}
const incidentReviewOptions={
 incident_internal_access:['Suspected unauthorized internal access','access_review','Restricted access and preserved the access trail'],
 incident_wrong_recipient:['Information went to the wrong recipient','delivery_stopped','Stopped further case delivery and preserved the delivery trail'],
 incident_impersonation:['Phishing or IPS impersonation','trusted_channel','Moved case handling to the verified workspace and preserved the report'],
 incident_privacy_exposure:['Suspected privacy exposure','exposure_restricted','Restricted further exposure and preserved the relevant record']
};
const supportReviewCategories=[['employee_conduct','Employee conduct complaint'],['specialist_conduct','Specialist conduct complaint'],['confidentiality','Confidentiality concern'],['suspected_fraud','Suspected fraud or misconduct'],['serious_complaint','Serious complaint'],['higher_level_review','Higher-level independent review'],...Object.entries(incidentReviewOptions).map(([id,[label]])=>[id,label])];
const supportContextCategories=[['assignment_access','Assigned job access problem'],['document_download','Document download problem'],['quotation_delay','Quotation delay'],['quotation_dispute','Disputed quotation'],['quality_dispute','Dispute a released academic document'],['authorship_dispute','Authorship concern about a released document']];
const supportArtifactReview=c=>['quality_dispute','authorship_dispute'].includes(c);
function supportRequestForm(a){
 const d=state.supportDraft?.ownerId===a.id?state.supportDraft:{};
 const direct=['student','specialist'].includes(a.role),categories=[
  ...(direct?[['academic_service','Academic service or access assistance'],...supportContextCategories.filter(x=>a.role==='student'?x[0]!=='assignment_access':!x[0].startsWith('quotation_')&&x[0]!=='authorship_dispute')]:[]),
  ...supportReviewCategories];
 if(a.role==='specialist'){
  const i=categories.findIndex(x=>x[0]==='quality_dispute');if(i>=0)categories[i]=['quality_dispute','Contest a QA judgment on my submitted work'];
 }
 const category=d.category||categories[0][0],linked=supportContextCategories.some(x=>x[0]===category),optionalEvidence=direct&&category==='suspected_fraud';
 const kind=d.kind||(category.startsWith('quotation_')?'quote':(category==='assignment_access'||supportArtifactReview(category))?'commission':'');
 const pick=(label,name,items,value)=>'<label class="field">'+e(label)+'<select name="'+e(name)+'">'+items.map(x=>'<option value="'+e(x[0])+'"'+(x[0]===value?' selected':'')+'>'+e(x[1])+'</option>').join('')+'</select></label>';
 const valueField=(label,name,value,placeholder,required=false)=>'<label class="field">'+e(label)+'<input name="'+e(name)+'" value="'+e(value||'')+'" placeholder="'+e(placeholder)+'"'+(required?' required':'')+'></label>';
 return form('support',pick('Type of request','category',categories,category)+
  '<div class="field full" data-support-context'+(linked||optionalEvidence?'':' hidden')+'><p class="subtle">Link the exact record from your verified account. For suspected fraud an owned record and accessible document reference are optional evidence. No private authorization is bypassed.</p>'+
  pick('Record type','recordKind',[['','Choose record type'],['quote','Quotation'],['commission','Academic job']],kind)+
  valueField('Record reference','recordReference',d.reference,'IPS-Q-… or IPS-A-…',linked)+
  '<div data-support-document'+((category==='document_download'||supportArtifactReview(category))||optionalEvidence?'':' hidden')+'>'+valueField('Document reference','documentReference',d.fileId,'Exact file reference',(category==='document_download'||supportArtifactReview(category)))+'</div></div>'+
  '<p class="subtle">For a security incident, describe the concern without copying passwords, unsafe links, private document contents or another person’s data.</p>'+
  valueField('Subject','subject',d.subject,'Briefly describe the issue',true)+
  textarea('Message','message','Describe the issue, including the actual error or concern'),'Send message');
}
function updateSupportContextFields(formNode){
 const container=formNode.querySelector('[data-support-context]');if(!container)return;
 const category=formNode.elements.category.value,linked=supportContextCategories.some(x=>x[0]===category),optionalEvidence=category==='suspected_fraud'&&['student','specialist'].includes((state.rootLens?.account||state.account)?.role);
 container.hidden=!(linked||optionalEvidence);formNode.elements.recordReference.required=linked;formNode.elements.recordKind.required=linked;
 if(category.startsWith('quotation_'))formNode.elements.recordKind.value='quote';
 if((category==='assignment_access'||supportArtifactReview(category)))formNode.elements.recordKind.value='commission';
 const doc=(category==='document_download'||supportArtifactReview(category));formNode.querySelector('[data-support-document]').hidden=!(doc||optionalEvidence);
 formNode.elements.documentReference.required=doc;
}
async function supportDetail(t){
 if(!t)return '<p>This support case is not available in your authorized list.</p>';
 const a=state.rootLens?.account||state.account,company=['root','manager','staff'].includes(a.role);
 const restricted=!!t.independentReview,owner=a.id===t.ownerId,owned=!!t.assignedTo&&t.assignedTo===a.id;
 const excluded=t.independentReview?.excludedActorIds||[];
 const reviewer=restricted&&owned&&!owner&&!excluded.includes(a.id)&&(a.role==='root'||a.role==='manager'&&a.department===(t.independentReview?.category==='quality_dispute'?'quality_assurance':'governance'));
 const canOwn=!restricted&&company&&(a.role==='root'||a.department==='client_relations')&&!owner;
 let assignment='';
 if(t.status==='open'&&restricted&&a.role==='root'){
  const r=await api('/administration/people?role=manager&pageSize=100',{operator:true});
  const people=[{id:a.id,name:'Nyoro Root Admin'},...r.people.filter(p=>p.department===(t.independentReview?.category==='quality_dispute'?'quality_assurance':'governance')&&p.status==='active')]
   .filter(p=>p.id!==t.ownerId&&!excluded.includes(p.id)&&(!(t.financeReferral||t.securityIncident)||p.id!==a.id));
  assignment=panel('Allocate independent reviewer','Review the reported conflict before assigning. The complainant and implicated participants may not investigate.',
   people.length?form('support-assign','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+
    options('Independent reviewer','assigneeId',people.map(p=>[p.id,p.name||p.id]))+
    field('Implicated account reference (if identified)','implicatedActorId','text','Account ID',false)+
    textarea('Conflict assessment and reason','reason','Explain why this reviewer is independent of the reported issue')+
    '<label class="field"><input type="checkbox" name="conflictChecked" required> I checked that this reviewer is not the complainant or an implicated participant.</label>',
    'Assign independent reviewer'):'<p>No independent reviewer is currently available. Keep the case open for authorized independent handling.</p>');
 }else if(t.status==='open'&&canOwn){
  const claim=!t.assignedTo?b('Take responsibility','support-claim',t.id,'primary'):'';
  let transfer='';
  if(a.role==='root'||a.role==='manager'&&a.department==='client_relations'){
   const r=await api('/administration/people?role=staff&pageSize=100',{operator:true});
   const people=r.people.filter(p=>p.department==='client_relations'&&p.status==='active');
   transfer=people.length?form('support-assign',
    '<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+
    options('Responsible Client Relations employee','assigneeId',people.map(p=>[p.id,p.name||p.email]))+
    textarea('Optional handoff note','reason','Only if additional context is needed',false),'Assign support owner'):'';
  }
  assignment=(claim?'<div class="case-actions quick-owner-action">'+claim+'<span class="subtle">You can also reply directly; IPS will record responsibility automatically.</span></div>':'')+
   (transfer?'<details class="optional-admin-tools"><summary>Change responsible employee</summary><p>Ownership history is recorded automatically.</p>'+transfer+'</details>':'');
 }
 const incident=t.securityIncident,incidentKind=incidentReviewOptions[t.independentReview?.category];
 const incidentStatus={reported:'Awaiting containment review',containment_recorded:'Containment recorded',review_recorded:'Independent review recorded',notice_review_pending:'Authorized notification review pending',notice_decided:'Authorized notification decision recorded'};
 const incidentPanel=incident?panel('Confidential security incident','Follow-up stays inside the verified workspace. This case does not send an external notice or revoke access in another system.',
  '<p><strong>Incident status:</strong> '+e(incidentStatus[incident.status])+'</p>'+
  (incident.trail?.length?'<div class="messages">'+incident.trail.map(step=>'<div class="message"><small>'+e(readableStatus(step.kind))+' · '+date(step.at)+'</small>'+
   (step.reportSha256?'<p>Report digest: '+e(step.reportSha256)+'</p>':'')+(step.action?'<p>'+e(incidentKind?.[2])+'</p>':'')+
   (step.result?'<p>'+e(readableStatus(step.result))+(step.notice?' · '+e(readableStatus(step.notice)):'')+'</p>':'')+
   (step.note?'<p>'+e(step.note)+'</p>':'')+'</div>').join('')+'</div>':'')+
  (reviewer&&t.status==='open'&&incident.status==='reported'&&incidentKind?
   form('support-incident-containment','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+
    '<input type="hidden" name="action" value="'+e(incidentKind[1])+'">'+
    '<p><strong>Action to verify:</strong> '+e(incidentKind[2])+'</p>'+
    textarea('Private evidence note','note','Record the safe reference and the action actually verified. Do not copy sensitive contents.')+
    '<label class="field"><input type="checkbox" name="recordChecked" required> I checked the relevant record and verified the stated containment action.</label>','Record verified containment'):'')+
  (a.role==='root'&&incident.status==='notice_review_pending'&&!excluded.includes(a.id)?
   form('support-incident-notice-review','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+
    options('Authorized notification determination','finding',[['','Choose a determination'],['no_notice_determined','No external notice determined'],['separate_authorized_action_required','Separate authorized action required']])+
    textarea('Private notification rationale','note','Record the decision and the next responsible action without sensitive contents.'),'Record authorized decision'):'')):'';
 const canRespond=t.status==='open'&&(restricted?(owner||reviewer&&(!incident||incident.status==='containment_recorded')):(!company||a.role==='root'||owned||canOwn&&!t.assignedTo));
 const canReopen=t.status==='closed'&&t.securityIncident?.status!=='notice_review_pending'&&(a.role==='root'||owner||(restricted?reviewer:a.role==='manager'&&a.department==='client_relations'));
 const reopen=canReopen?panel('Need more assistance?','Continue this same support case without creating a duplicate request.',
   form('support-reopen','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+textarea('What still needs attention?','reason','Explain what is unresolved or has changed.'),'Reopen support case')):'';
 const canDiagnose=t.status==='open'&&t.supportContext&&(owner||(restricted?reviewer:a.role==='root'||owned&&canOwn));
 const linked=t.supportContext?panel('Linked academic record','These checks use the reporting account’s actual authority and, for document issues, verify stored bytes. They do not grant access or amend accepted terms.',
  '<p><strong>Reference:</strong> '+e(t.supportContext.reference)+'</p>'+
  (t.supportContext.fileId?'<p><strong>Document:</strong> '+e(t.supportContext.fileId)+'</p>':'')+
  (t.supportContext.filedJudgment?'<p><strong>Original QA judgment:</strong> '+e(t.supportContext.filedJudgment.note)+'</p>':'')+
  (t.supportContext.filedOfferVersion!==undefined?'<p><strong>Quotation version at filing:</strong> '+e(t.supportContext.filedOfferVersion)+'</p>':'')+
  (t.latestDiagnosis?'<div class="message"><small>Last checked '+date(t.latestDiagnosis.at)+'</small><p>'+e(t.latestDiagnosis.summary)+'</p></div>':'<p>No current diagnostic check has been recorded.</p>')+
  (canDiagnose?b('Check linked record','support-diagnose',t.id,'primary'):'')+
  (reviewer&&t.status==='open'&&supportArtifactReview(t.independentReview?.category)?'<p><a download href="/api/support/'+encodeURIComponent(t.id)+'/review-document">Download exact disputed document ↓</a></p>':'')+
  (owner&&!state.rootLens&&!['record_access_unavailable','assignment_no_longer_current','account_access_unavailable'].includes(t.latestDiagnosis?.code)?'<div class="action-row">'+b('Return to linked record','support-record',t.supportContext.kind+'::'+t.supportContext.reference,'quiet')+'</div>':'')):'';
 const canEscalate=!restricted&&(owner||a.role==='root'||a.role==='manager'&&a.department==='client_relations'&&owned);
 const escalation=canEscalate?panel('Request independent review','The original case and conversation will be preserved and transferred out of the ordinary handling team.',
  form('support-escalate','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+options('Reason for independent review','category',supportReviewCategories)+
   textarea('Explain the concern','reason','Describe the unresolved concern and any person involved'),'Request independent review')):'';
 return '<div class="mt"><div class="toolbar">'+b('← Back to support','close-case')+'</div>'+
  panel('Support case '+t.id,restricted?'Confidential independent complaint review. The previous handling team cannot access or decide this investigation.':'Written assistance, case ownership and resolution history.',
  '<p><strong>Status:</strong> '+e(readableStatus(t.status))+' · <strong>Responsible:</strong> '+e(t.assignedTo||(restricted?'Independent review allocation pending':'IPS Client Relations queue'))+'</p>'+
  (restricted?'<p><strong>Review type:</strong> '+e(incidentKind?.[0]||t.independentReview.category.replaceAll('_',' '))+'</p>':'')+
  (t.financeReferral?'<p><strong>Original billing concern:</strong> '+e(t.financeReferral.disputeId)+'</p>':'')+
  (t.financeReferral?.billingRecordId&&(reviewer||a.role==='root')?
   '<p><strong>Preserved billing record:</strong> '+e(t.financeReferral.billingRecordId)+
   ' · '+e(price(t.financeReferral.amountMinor))+' · '+e(readableStatus(t.financeReferral.paymentStatus))+
   ' · '+e(t.financeReferral.receiptIssued?'Receipt recorded':'No receipt issued')+'</p>':'')+
  (t.fraudPreservation||t.evidencePreserved?'<p><strong>Original evidence preserved:</strong> '+e((t.fraudPreservation||t.evidencePreserved).id)+' · '+e((t.fraudPreservation||t.evidencePreserved).sha256)+' · allegation not determined</p>':'')+
  '<div class="messages">'+(t.replies||[]).map(r=>'<div class="message"><small>'+e(r.role)+' · '+date(r.at)+'</small><p>'+e(r.message)+'</p></div>').join('')+'</div>'+
  (canRespond?form('support-reply','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+textarea('Private reply','message','Write the next helpful response'),'Send secure reply')+
   (restricted?(reviewer?form('support-review-resolve','<input type="hidden" name="ticketId" value="'+e(t.id)+'">'+textarea('Investigation outcome and next steps','outcome','Write only what is safe to share with the reporter. Do not presume misconduct.')+
     (incident?options('Incident finding','incidentResult',[['','Choose a finding'],['not_substantiated','Report not substantiated'],['contained','Exposure contained']])+
      options('External notification decision','incidentNotice',[['','Choose a decision'],['not_required_in_review','Not required in this review'],['referred_to_authorized_owner','Refer notification decision to the authorized owner']])+
      textarea('Private decision rationale','incidentDecisionNote','Record the evidence-based reasoning without including secrets. This records a decision only.'):'')+
     (t.supportContext?.disputeMode==='qa_judgment'?options('Independent determination','judgmentDisposition',[['uphold','Uphold original QA judgment'],['refer_for_fresh_review','Refer for a fresh authorized QA review'],['insufficient_evidence','Insufficient evidence to conclude']]):'')+
     (t.independentReview.category==='authorship_dispute'?options('Authorship finding','authorshipDisposition',[['insufficient_evidence','Insufficient evidence to conclude'],['attribution_concern_documented','Documented attribution concern; record next steps'],['attribution_concern_not_supported','The reviewed evidence does not support the attribution concern']]):'')+
     (t.financeReferral?options('Finance referral outcome','fraudDisposition',[['insufficient_evidence','Insufficient evidence to conclude'],['further_investigation_required','Refer for further authorized investigation'],['no_supporting_evidence','No supporting evidence found']])+
      '<input type="hidden" name="reviewedFinanceEvidenceSha256" value="'+e(t.fraudPreservation?.sha256||'')+'">'+
      '<label class="field"><input type="checkbox" name="financeEvidenceReviewed" required> I reviewed the preserved Finance evidence. No settlement action will be taken.</label>':'')+
     (supportArtifactReview(t.independentReview.category)?'<input type="hidden" name="reviewedFileId" value="'+e(t.supportContext.fileId)+'"><input type="hidden" name="reviewedFileSha256" value="'+e(t.supportContext.filedFileSha256)+'"><label class="field"><input type="checkbox" name="artifactReviewed" required> I reviewed the exact disputed document and recorded digest.</label>':''),'Conclude independent review'):''):
    '<div class="action-row">'+b('Resolve support case','support-close',t.id)+'</div>'):
   t.status==='closed'?'<p>This case was closed. Reopen it if something remains unresolved.</p>':'<p>The case awaits its authorized reviewer.</p>'))+
   incidentPanel+linked+reopen+assignment+escalation+'</div>';
}

function render(){
 if(!state.catalogue){root.textContent='IPS Academic Services is loading…';return}
 if(state.rootEntry&&state.account&&state.account.role!=='root')return rootForbidden();

 const params=new URLSearchParams(location.hash.slice(1));
 for(const k of ['verify','recover','invite','guestconfirm','contactverify'])if(params.has(k)){tokenForm(k);return}
 if(state.page==='guest-offer'){guestOfferPage();return}
 if(state.page==='guest-reference'){guestReferencePage();return}
 if(state.rootEntry&&!state.account&&!['recover','recovery'].includes(state.page))return rootLogin();
 if(state.account&&!['quote','services','service','how','privacy','contact','recover','resend','guest-verification'].includes(state.page))return work();
 switch(state.page){case 'services':services();break;case 'service':serviceDetail();break;
 case 'how':how();break;case 'privacy':privacy();break;case 'contact':contact();break;case 'quote':quote();break;case 'guest-verification':guestVerificationPage();break;
 case 'login':login();break;case 'applicant-access':applicantAccess();break;case 'applicant':applicantPage();break;case 'recover':case 'recovery':recovery();break;case 'resend':resendVerification();break;
 case 'register':register(state.registerRole==='specialist'?'specialist':'student');break;
 case 'specialist':register('specialist');break;case 'recovery':recovery();break;
 default:home();}
}
async function filePayload(formNode){
 const file=formNode.querySelector('input[name=upload]')?.files?.[0];
 if(!file)throw Error('Choose an academic PDF, DOCX or TXT file.');
 if(file.size<12||file.size>5*1024*1024)throw Error('The file must be smaller than 5 MB.');
 const ext=file.name.toLowerCase().split('.').pop();
 const mime={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt:'text/plain'}[ext];
 if(!mime)throw Error('Only PDF, DOCX and TXT documents can be uploaded.');
 const contents=await new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);
  reader.onerror=()=>reject(Error('Could not read the selected file.'));reader.readAsDataURL(file);
 });
 return {filename:file.name,mime,data:contents};
}
async function uploadAcademicReferenceBinary(endpoint,file,audience='student',extraHeaders={}){
 if(!file||file.size<12||file.size>20*1024*1024)
  throw Error('Choose a PDF, DOCX or TXT document no larger than 20 MB.');
 const ext=file.name.split('.').pop()?.toLowerCase()||'';
 const accepted={pdf:'application/pdf',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt:'text/plain'};
 if(!accepted[ext])throw Error('Academic reference documents must be PDF, DOCX or TXT.');
 const result=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',
  headers:{'Content-Type':'application/octet-stream',
   'X-IPS-File-Name':encodeURIComponent(file.name),
   'X-IPS-File-Type':accepted[ext],
   'X-IPS-File-Audience':audience,
   ...(!extraHeaders['X-IPS-Guest-Reference-Token']&&state.rootLens&&state.isEvaluation?
    {'X-IPS-Root-Workspace-Target':state.rootLens.account.id}:{}),...extraHeaders},
  body:file});
 const response=await result.json().catch(()=>({}));
 if(!result.ok)throw Error(response.error||'IPS could not store the private academic document.');
 return response;
}
async function uploadAcademicBinary(commissionId,file,previousPendingFileId=''){
 if(!file||file.size<12||file.size>20*1024*1024)
  throw Error('Choose a genuine PDF, DOCX or TXT document under 20 MB.');
 const ext=file.name.split('.').pop()?.toLowerCase()||'';
 const types={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt:'text/plain'};
 if(!types[ext])throw Error('Use PDF, DOCX or TXT for academic deliverables.');
 const path='/academic/commissions/'+encodeURIComponent(commissionId);
 const confirmLostReceipt=async()=>{
  try{
   const {commission}=await api(path,{signal:AbortSignal.timeout(6000)});
   if(commission?.id!==commissionId||commission.status!=='qa_pending'||
      !commission.pendingFileId||commission.pendingFileId===previousPendingFileId)return null;
   const {files}=await api(path+'/files',{signal:AbortSignal.timeout(6000)});
   const stored=files?.find(x=>x.id===commission.pendingFileId&&x.filename===file.name&&x.byteLength===file.size);
   if(!stored?.sha256)return null;
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())))
    .map(x=>x.toString(16).padStart(2,'0')).join('');
   return digest===stored.sha256?{submissionId:stored.id,checksum:digest,receiptRecovered:true}:null;
  }catch{return null}
 };
 let res,result;
 try{
 res=await fetch('/api'+path+'/submission-binary',{
  method:'POST',credentials:'same-origin',cache:'no-store',
  headers:{'Content-Type':'application/octet-stream',
   'X-IPS-File-Name':encodeURIComponent(file.name),
   'X-IPS-File-Type':types[ext],
   ...(state.rootLens?.account?.role==='specialist'&&state.isEvaluation?
    {'X-IPS-Root-Workspace-Target':state.rootLens.account.id}:{})},
  body:file
 });
 result=await res.json();
 if(res.ok&&!result.submissionId)throw Error('Incomplete upload receipt');
 }catch{
  // An interrupted response can follow a committed upload. Confirm the
  // exact bytes in the authorized workroom instead of resending blindly.
  const recovered=await confirmLostReceipt();
  if(recovered)return recovered;
  throw Error('Connection interrupted. IPS could not confirm this upload. Your file selection is still here. If the connection is back, check the job’s files before retrying.');
 }
 if(!res.ok)throw Error(result.error||'IPS could not safely store your academic document.');
 return result;
}
async function submit(name,formNode){
 const data={};new FormData(formNode).forEach((v,k)=>{if(k==='expertise'||k==='additionalServiceIds'||k==='qaFinding'){if(!data[k])data[k]=[];data[k].push(v)}else if(v instanceof File)data[k]=v;else data[k]=v});
 for(const c of ['privacyConsent','integrityAcknowledged','specialistAgreementAccepted'])if(formNode.querySelector('[name="'+c+'"]'))data[c]=!!formNode.querySelector('[name="'+c+'"]').checked;
 const id=formNode.dataset.id||data.commissionId||'';
 if(name==='login'){const r=await api('/auth/login',{method:'POST',body:data});if(state.rootEntry&&r.account.role!=='root'){await api('/auth/logout',{method:'POST'});throw Error('This address is restricted to Nyoro Root Administration. Use the standard IPS login for other accounts.')}state.account=r.account;state.rootLens=null;state.firstLogin=!!r.account.firstLogin;state.page='workspace';state.tab='overview';state.opened='';return 'Signed in securely.'}
 if(name==='register'){
  if(data.password!==data.confirmPassword)throw Error('Confirm password must match the password exactly.');
  const r=await api('/auth/register',{method:'POST',body:data});state.page='login';return r.message;
 }
 if(name==='guest-quote'||name==='student-quote'){
  // Keep the same request identity for a retry of the same form payload.
  // An intentional change of instructions starts a different request.
  const signature=JSON.stringify(data);
  if(formNode.ipsIntakeSignature!==signature){
   formNode.ipsIntakeSignature=signature;formNode.ipsIntakeRequestId=crypto.randomUUID();
  }
  data.requestId=formNode.ipsIntakeRequestId;
 }
 if(name==='guest-quote'){
  const r=await api('/academic/guest-quote',{method:'POST',body:data});
  state.guestVerification={email:data.email,reference:r.reference};
  state.page=r.confirmationRequired?'guest-verification':'login';
  return r.confirmationRequired?'Your private academic enquiry '+r.reference+' needs email confirmation. '+r.message:
   'Your private academic enquiry '+r.reference+' is already verified.';
 }
 if(name==='guest-confirm-resend'){
  const r=await api('/academic/guest-confirm/resend',{method:'POST',body:data});
  state.guestVerification={email:data.email,reference:data.reference};state.page='guest-verification';
  return r.message;
 }
  if(name==='guest-offer-resend'){
  await api('/academic/guest-offer/resend',{method:'POST',body:data});
  return 'If IPS has an eligible verified quotation under that email, a fresh private link has been queued.';
 }
 if(name==='guest-offer-changes'){
  if(!state.guestOfferLink||!state.guestOffer)throw Error('Open the current private offer from your IPS email first.');
  await api('/academic/guest-offer/request-changes',{method:'POST',body:{
   ...state.guestOfferLink,note:data.note}});
  state.guestOffer.reviewRequested=true;
  return 'IPS received your request. A responsible team member will review and respond in writing.';
 }
 if(name==='guest-offer-decline'){
  if(!state.guestOfferLink||!state.guestOffer)throw Error('Open the current private offer first.');
  await api('/academic/guest-offer/decline',{method:'POST',body:state.guestOfferLink});
  state.guestOffer=null;state.guestOfferLink=null;state.guestOfferError='';
  state.page='home';
  return 'Your quotation was declined and closed. No payment was collected.';
 }
 if(name==='public-contact'){
  state.contactKind=data.category;
  const r=await api('/public/contact',{method:'POST',body:{...data,safeReplyConfirmed:data.safeReplyConfirmed==='on'}});
  state.page='contact';return (r.verificationDispatched?'IPS issued a one-use email verification link for request ':'Email delivery could not be confirmed for request ')+r.reference+'. '+r.message;
 }
 if(name==='contact-resend-verification'){
  const r=await api('/public/contact/resend-verification',{method:'POST',body:data});return r.message;
 }
 if(name==='contactverify'){
  const r=await api('/public/contact/verify',{method:'POST',body:data});
  history.replaceState(null,'',location.pathname+location.search);
  state.page='home';return r.message;
 }
 if(name==='student-quote'){const r=await api('/academic/quotes',{method:'POST',body:data});state.linkedCommission='';state.page='workspace';state.tab='quotes';return 'IPS received your academic enquiry '+r.quote.id+'. A qualified team member will review its scope.'}
 if(name==='guest-reference-request'){
  const r=await api('/academic/guest-reference/request',{method:'POST',body:data});
  state.guestReferenceLink=null;state.guestReferenceUpload=null;state.guestReferenceError='';
  state.guestVerification={email:data.email,reference:data.reference};state.page='guest-reference';return r.message;
 }
 if(name==='guest-reference-upload'){
  const link=state.guestReferenceLink,file=formNode.querySelector('input[name=upload]')?.files?.[0];
  if(!link||!file||!state.guestReferenceUpload)throw Error('Choose a supporting document using a valid private link.');
  const sig=JSON.stringify([file.name,file.size,file.lastModified]);
  if(formNode.ipsGuestFileSignature!==sig){formNode.ipsGuestFileSignature=sig;formNode.ipsGuestFileRequest=crypto.randomUUID()}
  const r=await uploadAcademicReferenceBinary('/api/academic/guest-reference/'+encodeURIComponent(link.reference)+'/file',file,'student',{'X-IPS-Guest-Reference-Token':link.token,'X-IPS-Guest-Reference-Request':formNode.ipsGuestFileRequest});
  if(!state.guestReferenceUpload.files.some(x=>x.id===r.file.id)){state.guestReferenceUpload.files.push(r.file);state.guestReferenceUpload.remaining=Math.max(0,state.guestReferenceUpload.remaining-1)}
  return 'Supporting document securely attached to your original enquiry. No new quotation was created.';
 }
 if(name==='guestconfirm'){
  const result=await api('/academic/guest-confirm',{method:'POST',body:data});history.replaceState(null,'',location.pathname+location.search);
  state.guestVerifiedEmail=data.email;state.guestVerification={email:data.email,reference:data.reference};
  state.guestReferenceLink=null;state.guestReferenceUpload=null;state.guestReferenceError='';
  if(result.guestReference){state.guestReferenceLink={reference:result.guestReference.reference,token:result.guestReference.token};await loadGuestReferenceView();state.page='guest-reference'}else state.page='home';
  return result.message;
 }
 if(name==='verify'){const r=await api('/auth/verify',{method:'POST',body:data});history.replaceState(null,'',location.pathname+location.search);if(r.account){state.account=r.account;state.page='workspace';state.firstLogin=true;state.tab='overview'}else state.page='login';return r.reviewRequired?'Your specialist email is verified. IPS must approve your professional application.':'Your email is verified. Welcome to IPS.'}
 if(name==='recovery'){await api('/auth/recovery/request',{method:'POST',body:data});state.page=state.account?'workspace':'login';if(state.account)state.tab='profile';return 'If this account is verified, a one-use recovery link is being emailed now.'}
 if(name==='resend-verification'){const r=await api('/auth/resend-verification',{method:'POST',body:data});state.page='login';return r.message}
 if(name==='recover'||name==='invite'){if(data.password!==data.confirmPassword)throw Error('Passwords do not match.');
  const r=await api(name==='recover'?'/auth/recovery/complete':'/auth/invitation/accept',{method:'POST',body:data});history.replaceState(null,'',location.pathname+location.search);if(r.account){state.account=r.account;state.page='workspace';state.tab='overview'}else state.page='login';return 'Your private IPS account credentials were updated successfully.'}
 if(name==='quote-upload'){
  const file=formNode.querySelector('input[name=upload]')?.files?.[0];
  if(file?.size>5*1024*1024){
   await uploadAcademicReferenceBinary('/api/academic/quotes/'+
    encodeURIComponent(data.quoteId)+'/files-binary',
    file,data.audience||'student');
   return 'Your large academic document is securely attached to this enquiry.';
  }
  const payload=await filePayload(formNode);
  await api('/academic/quotes/'+encodeURIComponent(data.quoteId)+'/files',
   {method:'POST',operator:state.account?.role==='root',body:{...payload,audience:data.audience||'student'}});
  return 'Supporting academic document attached to this enquiry.';
 }
 if(name==='quote-message'){
  await api('/academic/quotes/'+encodeURIComponent(data.quoteId)+'/messages',
   {method:'POST',operator:state.account?.role==='root',body:{body:data.body,audience:data.audience||'student'}});
  return 'Message added to the academic enquiry.';
 }
 if(name==='research-upload'){
  const file=formNode.querySelector('input[name=upload]')?.files?.[0];
  if(!file?.name.toLowerCase().endsWith('.txt')||file.size>512*1024)throw Error('Choose a minimized plain-text file up to 512 KB.');
  await uploadAcademicReferenceBinary('/api/operations/'+encodeURIComponent(data.commissionId)+'/research-data',file,'student',{
   'X-IPS-Research-Classification':'deidentified','X-IPS-Research-Minimized':String(data.researchMinimized==='on'),
   'X-IPS-Research-Permission':String(data.researchPermission==='on')});
  return 'Restricted extract saved. It has not been shared with the Specialist.';
 }
 if(name==='research-access'){
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/research-data/'+encodeURIComponent(data.fileId)+'/access',{
   method:'POST',body:{decision:data.decision,sha256:data.sha256,grantRevision:Number(data.grantRevision),authorizedSharing:data.authorizeShare==='on'}});
  return data.decision==='share'?'Restricted extract shared only with this accepted Specialist assignment.':
   'Specialist access removed. Previously downloaded copies cannot be recalled.';
 }
 if(name==='case-upload'){
  const chosen=formNode.querySelector('input[name=upload]')?.files?.[0];
  if(data.purpose==='reference'&&chosen?.size>5*1024*1024){
   await uploadAcademicReferenceBinary('/api/operations/'+
    encodeURIComponent(data.commissionId)+'/upload-reference-binary',chosen);
   return 'Your large academic reference is securely attached to this workroom.';
  }
  if(data.purpose==='deliverable'&&state.account?.role==='root'&&!state.rootLens){
   const file=formNode.querySelector('input[name=upload]')?.files?.[0];
   await uploadAcademicReferenceBinary('/api/operations/'+
    encodeURIComponent(data.commissionId)+'/upload-deliverable-binary',file);
   return 'Nyoro’s private academic document is submitted for governed quality review.';
  }
  if(data.purpose==='deliverable'&&
   (state.account?.role==='specialist'||state.rootLens?.account?.role==='specialist')){
   const file=formNode.querySelector('input[name=upload]')?.files?.[0];
   const saved=await uploadAcademicBinary(data.commissionId,file,data.previousPendingFileId);
   return saved.receiptRecovered?'Connection recovered. IPS confirmed your exact file is already awaiting quality review; no duplicate was sent.':
    'Document securely submitted for independent IPS quality review.';
  }
  const payload=await filePayload(formNode);
  const operator=!!state.rootLens&&!state.isEvaluation;
  const result=await api('/operations/'+encodeURIComponent(data.commissionId)+'/upload',
   {method:'POST',operator,body:{...payload,purpose:data.purpose}});
  return result.needsQa?'Deliverable uploaded. IPS quality review is next.':'Reference uploaded and available to authorized participants.';
 }
 if(name==='root-outsourcing'){
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/outsourcing',
   {method:'POST',operator:true,body:{provider:data.provider,instructions:data.instructions}});
  return 'Root-only external sourcing saved. IPS remains responsible for academic QA and client delivery.';
 }
 if(name==='root-outsourcing-authorize'){
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/outsourcing/authorize',
   {method:'POST',operator:true,body:{
    agreementReference:data.agreementReference,
    clientDisclosureReference:data.clientDisclosureReference,
    confidentialityChecked:!!formNode.querySelector('[name=confidentialityChecked]:checked'),
    academicIntegrityChecked:!!formNode.querySelector('[name=academicIntegrityChecked]:checked'),
    minimumNecessaryDataOnly:!!formNode.querySelector('[name=minimumNecessaryDataOnly]:checked')}});
  return 'Root recorded confidentiality, academic-integrity and permission authorization for this supplier.';
 }
 if(name==='root-external-file'){
  const payload=await filePayload(formNode);
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/external-files',
   {method:'POST',operator:true,body:{...payload,kind:data.kind}});
  return 'Supplier document saved into Nyoro’s separate, auditable private vault.';
 }
 if(name==='telegram-reply'){
  await api('/communications/telegram/threads/'+encodeURIComponent(data.accountId)+'/reply',
   {method:'POST',body:{body:data.body,requestId:data.requestId,
    privacyConfirmed:!!formNode.querySelector('[name=privacyConfirmed]:checked')}});
  return 'Telegram reply queued. Provider delivery and recipient reading are not yet confirmed.';
 }
 if(name==='work-log'){
  await api('/finance/work-logs',{method:'POST',body:{commissionId:data.commissionId,
   workDate:data.workDate,minutes:Number(data.minutes),summary:data.summary,requestId:data.requestId}});
  return 'Your genuine academic time record is submitted for Finance review. No payout has been issued.';
 }
 if(name==='commission-hold'){
  const r=await api('/operations/'+encodeURIComponent(data.commissionId)+'/hold',{method:'POST',body:{decision:data.decision,reason:data.reason,expectedStatus:data.expectedStatus,holdId:data.holdId}});
  return r.status==='on_hold'?'Academic work paused. Existing agreed terms and records remain intact.':'Academic work resumed at its prior authorized stage.';
 }
 if(name==='department-handoff'){
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/handoff',{method:'POST',body:{department:data.department,assigneeId:data.assigneeId,reason:data.reason}});
  state.opened='';return 'Department responsibility transferred without changing the agreed academic work.';
 }
 if(name==='contact-allocate-complaint'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/allocate-complaint',{method:'POST',body:{assigneeId:data.assigneeId,reason:data.reason,implicatedActorId:data.implicatedActorId||'',conflictChecked:data.conflictChecked==='on'}});
  return 'Independent complaint reviewer allocated. No allegation has been determined.';
 }
 if(name==='contact-serious-review'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/serious-review',{method:'POST',body:{reviewVersion:Number(data.reviewVersion),summary:data.summary}});
  return 'Complaint outcome recorded; written delivery remains a separate action.';
 }
 if(name==='contact-handoff'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/handoff',{method:'POST',body:{assigneeId:data.assigneeId,reason:data.reason}});
  return 'Written correspondence responsibility transferred.';
 }
 if(name==='compensation-respond'){
  await api('/finance/compensation/'+encodeURIComponent(data.commissionId)+'/respond',{method:'POST',body:{decision:data.decision,proposalVersion:Number(data.proposalVersion)}});
  return 'Your decision on the displayed fee terms is recorded. No payment has occurred.';
 }
 if(name==='compensation-propose'){
  await api('/finance/compensation/'+encodeURIComponent(data.commissionId)+'/propose',{
   method:'POST',body:{feeMinor:Math.round(Number(data.feePLN)*100),reason:data.reason}});
  return 'Specialist fee proposal recorded. The Specialist must acknowledge it; no payout has been issued.';
 }
 if(name==='worklog-decision'){
  await api('/finance/work-logs/'+encodeURIComponent(data.workLogId)+'/decision',
   {method:'POST',body:{decision:data.decision,note:data.note}});
  state.opened='';
  return 'Specialist work record reviewed with an auditable Finance decision. No payout was issued.';
 }
 if(name==='billing-fraud-referral'){
  const r=await api('/finance/disputes/'+encodeURIComponent(data.disputeId)+'/fraud-referral',
   {method:'POST',body:{reason:data.reason,preserveAndRefer:data.preserveAndRefer==='on'}});
  remember();state.tab='support';state.opened=r.ticket.id;
  return 'Confidential Finance referral recorded for independent Governance.';
 }
 if(name==='billing-handover'){
  await api('/finance/disputes/'+encodeURIComponent(data.disputeId)+'/handover',
   {method:'POST',body:{replacementId:data.replacementId,expectedAssignedTo:data.expectedAssignedTo,reason:data.reason}});
  state.opened='';
  return 'The named billing concern was transferred. Its original written review remains intact.';
 }
 if(name==='billing-review'){
  await api('/finance/disputes/'+encodeURIComponent(data.disputeId)+'/review',
   {method:'POST',body:{decision:data.decision,note:data.note}});
  state.opened='';
  return 'Billing concern reviewed without creating a financial settlement.';
 }
 if(name==='withdraw-unpaid'){
  await api('/academic/commissions/'+encodeURIComponent(data.commissionId)+'/withdraw',
   {method:'POST',body:{reason:data.reason}});
  state.opened='';
  return 'Your unpaid academic request was withdrawn. No payment or refund was involved.';
 }
 if(name==='billing-dispute'){
  await api('/finance/disputes',{method:'POST',body:{commissionId:data.commissionId,reason:data.reason}});
  return 'Your private billing concern was sent to IPS Finance.';
 }
 if(name==='company-policy-draft'){
  const r=await api('/administration/policies',{method:'POST',
   body:{key:data.key,title:data.title,body:data.body,reason:data.reason,expectedVersion:Number(data.expectedVersion)}});
  state.opened='POL:'+r.policy.key;
  return 'Internal policy draft filed. Nothing was activated or published.';
 }
 if(name==='company-policy-decision'){
  await api('/administration/policies/'+encodeURIComponent(data.policyKey)+'/decision',{method:'POST',
   body:{version:Number(data.version),sourceSha256:data.sourceSha256,decision:data.decision,
    reason:data.reason,reviewedExactText:data.reviewedExactText==='on'}});
  return 'Internal policy decision saved. Nothing was activated or published.';
 }
 if(name==='direct-message'){
  await api('/operations/direct-message',{method:'POST',operator:true,body:data});
  return 'Private message sent to this IPS account.';
 }
 if(name==='direct-file'){
  const payload=await filePayload(formNode);
  await api('/operations/direct-message/file',
   {method:'POST',operator:true,body:{...payload,recipientId:data.recipientId}});
  return 'Document sent securely to this account’s IPS inbox.';
 }
 if(name==='direct-reply'){
  await api('/operations/direct-message/'+encodeURIComponent(data.messageId)+'/reply',
   {method:'POST',operator:true,body:{body:data.body}});
  return 'Private reply recorded.';
 }
 if(name==='open-academic-reference'){
  const kind=data.recordKind,reference=String(data.reference||'').trim();
  if(!['quote','commission'].includes(kind)||!reference||reference.length>100)throw Error('Enter the exact academic record reference.');
  await api('/academic/'+(kind==='quote'?'quotes':'commissions')+'/'+encodeURIComponent(reference));
  remember();state.tab=kind==='quote'?'quotes':state.tab==='quality'?'quality':'commissions';state.opened=reference;
  return 'Authorized academic record opened.';
 }
 if(name==='claim-quote'){await api('/academic/quotes/claim',{method:'POST',body:data});return 'Your previously verified guest academic enquiry is now attached to your account.'}
 if(name==='staff-invite'){const r=await api('/administration/invite',{method:'POST',body:data});return r.invitationDispatched?'IPS issued a secure department invitation.':'Invitation recorded; IPS is processing its email delivery.'}
 if(name==='person-session-revoke'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/revoke-sessions',
   {method:'POST',body:{reason:data.reason}});
  return 'Account sessions revoked. The account owner must sign in again.';
 }
 if(name==='people-handover'){
  const r=await api('/administration/people/'+encodeURIComponent(data.personId)+'/handover',
   {method:'POST',body:{replacementId:data.replacementId,reason:data.reason}});
  return r.complete?'Active responsibilities were transferred. Historical records and audit trails remain intact.':
   'Some responsibilities changed during handover. Review the remaining workload before offboarding.';
 }
 if(name==='specialist-pause'){
  const r=await api('/administration/people/'+encodeURIComponent(data.personId)+'/pause-allocations',
   {method:'POST',body:{reason:data.reason}});
  return 'New Specialist allocations paused. '+r.withdrawn+' unaccepted offers withdrawn; agreed work remains intact.';
 }
 if(name==='assignment-withdraw'){
  await api('/academic/commissions/'+encodeURIComponent(data.commissionId)+'/assignment-withdraw',
   {method:'POST',body:{reason:data.reason,offerVersion:Number(data.offerVersion),offeredSpecialistId:data.offeredSpecialistId}});
  return 'Unaccepted assignment offer withdrawn. The case is available for allocation.';
 }
 if(name==='people-offboard'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/offboard',
   {method:'POST',body:{reason:data.reason}});
  state.opened='';
  return 'The employee was offboarded. Prior work, records and audit trails remain preserved.';
 }
 if(name==='people-reassign'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/reassign-manager',
   {method:'POST',body:{managerId:data.managerId,reason:data.reason}});
  state.opened='';
  return 'The staff reporting manager was changed with old sessions revoked.';
 }
 if(name==='people-workforce-change'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/workforce-change',
   {method:'POST',body:{destination:data.destination,revision:Number(data.revision),reason:data.reason,
    reviewedCoverage:!!formNode.querySelector('[name=reviewedCoverage]:checked')}});
  return 'Workforce change recorded. The employee is still suspended. Review the new role and reactivate separately.';
 }
 if(name==='people-account-decision'){
  if(state.personDecision?.id!==data.personId||state.personDecision.decision!==data.decision)throw Error('Open the current account decision before confirming.');
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/decision',
   {method:'POST',body:{decision:data.decision}});
  state.personDecision=null;return 'Governed account decision recorded.';
 }
 if(name==='expertise-change'){
  await api('/specialist/expertise-change',{method:'POST',body:{expertise:data.expertise||[],tools:data.tools,reason:data.reason}});return 'Professional eligibility request recorded for Specialist Network review.';
 }
 if(name==='expertise-review'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/expertise-review',{method:'POST',body:{proposalId:data.proposalId,decision:data.decision,reviewNote:data.reviewNote,credentialEvidenceReviewed:!!formNode.querySelector('[name=credentialEvidenceReviewed]:checked')}});return 'Professional eligibility decision recorded.';
 }
 if(name==='applicant-session-end'){
  await api('/auth/logout',{method:'POST'});state.application=null;state.account=null;state.page='login';return 'Private application session ended.';
 }
 if(name==='applicant-access'){
  const r=await api('/specialist/application/access',{method:'POST',body:data});state.application=r.application;state.account=null;state.page='applicant';return 'Restricted application access opened.';
 }
 if(name==='applicant-update'){
  const r=await api('/specialist/application',{method:'PATCH',body:{...data,version:Number(data.version)}});state.application=r.application;return 'Your professional information is saved for review.';
 }
 if(name==='applicant-evidence'){
  const payload=await filePayload(formNode);const r=await api('/specialist/application/evidence',{method:'POST',body:{...payload,version:Number(data.version)}});state.application=r.application;return 'Screened credential document saved for review.';
 }
 if(name==='specialist-credential-concern'||name==='specialist-credential-concern-review'){
  const review=name.endsWith('-review');
  await api('/administration/people/'+encodeURIComponent(data.personId)+(review?'/credential-concern-review':'/credential-concern'),{
   method:'POST',body:{...data,applicationVersion:Number(data.applicationVersion),checked:data.checked==='on'}});
  return review?'Independent finding recorded. The application still requires a separate decision.':'Confidential credential concern held for independent Root review.';
 }
 if(name==='specialist-request-credentials'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/request-credentials',{method:'POST',body:{message:data.message,version:Number(data.version)}});return 'Credential request recorded for the applicant.';
 }
 if(name==='specialist-review'){
  await api('/administration/people/'+encodeURIComponent(data.personId)+'/decision',
   {method:'POST',body:{decision:data.decision,reviewNote:data.reviewNote,
    applicationVersion:Number(data.applicationVersion),credentialEvidenceReviewed:!!formNode.querySelector('[name=credentialEvidenceReviewed]:checked')}});
  state.opened='';
  return 'The recorded Specialist Network decision was queued for written delivery.';
 }
 if(name==='quote-resubmit'){
  await api('/academic/quotes/'+encodeURIComponent(data.quoteId)+'/resubmit',
   {method:'POST',body:{clarification:data.clarification,requirements:data.requirements,requiredTools:data.requiredTools,scopeRevision:Number(data.scopeRevision)}});
  return 'Your clarification was received; the academic scope is back in Client Relations review.';
 }
 if(name==='quote-revise'){
  data.priceMinor=Math.round(Number(data.pricePLN)*100);delete data.pricePLN;
  await api('/academic/quotes/'+encodeURIComponent(data.quoteId)+'/revise-offer',
   {method:'POST',operator:state.account?.role==='root',
    body:{priceMinor:data.priceMinor,terms:data.terms,deliverables:data.deliverables,
     expires:data.expires,reason:data.reason,offerVersion:Number(data.offerVersion),
     revisionAllowance:Number(data.revisionAllowance),deliveryDeadline:data.deliveryDeadline}});
  return 'New quotation version issued and client notified according to contact preference.';
 }
 if(name==='quote-assign'){
  const selected=formNode.querySelector('select[name=assigneeId]');
  if(!selected?.value)throw Error('Choose an eligible responsible employee.');
  const info=selected.options[selected.selectedIndex]?.text||'this employee';
  if(!window.confirm('Assign this enquiry to '+info+'? The previous owner will be notified if responsibility changes.'))
   return 'Assignment unchanged.';
  const result=await api('/academic/quotes/'+encodeURIComponent(data.quoteId)+'/assign',
   {method:'POST',operator:state.account?.role==='root',
    body:{assigneeId:data.assigneeId,reason:data.reason}});
  return result.alreadyAssigned?'This employee already owns the enquiry.':
   'Responsibility assigned and recorded automatically.';
 }
 if(name==='scope'){data.scopeRevision=Number(data.scopeRevision);await api('/academic/quotes/'+encodeURIComponent(id)+'/scope',{method:'POST',operator:state.account?.role==='root',body:data});return 'Academic scope decision has been recorded.'}
 if(name==='offer'){data.priceMinor=Math.round(Number(data.pricePLN)*100);delete data.pricePLN;
  data.scopeRevision=Number(data.scopeRevision);data.revisionAllowance=Number(data.revisionAllowance);
  await api('/academic/quotes/'+encodeURIComponent(id)+'/offer',{method:'POST',operator:state.account?.role==='root',body:data});return 'Reviewed academic quotation issued in writing.'}
 if(name==='specialist-coverage'){
  await api('/academic/commissions/'+encodeURIComponent(data.commissionId)+'/coverage-request',{method:'POST',body:{assignmentVersion:Number(data.assignmentVersion),reason:data.reason}});
  return 'Your coverage concern is recorded for IPS review. Your accepted obligation remains intact.';
 }
 if(name==='coverage-escalate'){
  const result=await api('/operations/'+encodeURIComponent(data.commissionId)+'/coverage-escalate',{method:'POST',body:{assignmentVersion:Number(data.assignmentVersion),expectedSpecialistId:data.expectedSpecialistId,reason:data.reason}});
  return result.alreadyRequested?'A coverage review is already open for this assignment.':'IPS recorded the progress escalation; accepted obligations remain unchanged.';
 }
 if(name==='coverage-review'){
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/coverage-review',{method:'POST',body:{requestId:data.requestId,note:data.note}});
  return 'The written continuation plan was recorded without changing the contractual date.';
 }
 if(name==='specialist-reallocate'){
  await api('/operations/'+encodeURIComponent(data.commissionId)+'/reallocate',{method:'POST',body:{expectedStatus:data.expectedStatus,
   expectedAssignmentVersion:Number(data.expectedAssignmentVersion),expectedSpecialistId:data.expectedSpecialistId,reason:data.reason,
   confirmedAssignmentChange:!!formNode.querySelector('[name=confirmedAssignmentChange]:checked')}});
  return 'The case is ready for a new voluntary Specialist offer. Previous accepted obligations are preserved.';
 }
 if(name==='allocation-escalate'){
  const result=await api('/operations/'+encodeURIComponent(data.commissionId)+'/allocation-escalate',{method:'POST',body:{reason:data.reason}});
  return result.alreadyEscalated?'The allocation exception is already recorded for Root review.':'The allocation exception has been recorded for Root review without changing the commission.';
 }
 if(name==='assignment-offer'){
  await api('/academic/commissions/'+encodeURIComponent(data.commissionId)+'/assignment-offer',
   {method:'POST',body:{specialistId:data.specialistId,
    feeMinor:Math.round(Number(data.feePLN)*100),terms:data.terms}});
  return 'A scoped offer was sent to the Specialist. No capacity is reserved until they accept.';
 }
 if(name==='assignment-decision'){
  await api('/academic/commissions/'+encodeURIComponent(data.commissionId)+'/assignment-decision',
   {method:'POST',body:{decision:data.decision,offerVersion:Number(data.offerVersion),reason:data.reason||''}});
  return data.decision==='accept'?'You accepted the assignment and fee. IPS has reserved your available capacity.':
   'You declined this offer; IPS can select another Specialist.';
 }
 if(name==='assign'){await api('/academic/commissions/'+encodeURIComponent(id)+'/assign',{method:'POST',operator:state.account?.role==='root',body:{specialistId:data.specialistId}});return 'Approved academic Specialist assignment recorded.'}
 if(name==='submit-academic'){
  const file=formNode.querySelector('input[name=upload]')?.files?.[0];
  await uploadAcademicBinary(id,file);
  return 'Document securely submitted for independent IPS quality review.';
 }
 if(name==='quality'){await api('/academic/commissions/'+encodeURIComponent(id)+'/quality',{method:'POST',operator:state.account?.role==='root',body:{...data,findings:data.qaFinding||[],findingsResolved:data.findingsResolved==='on'}});return 'Academic QA decision recorded and responsible parties notified.'}
 if(name==='withdraw-draft'){await api('/academic/commissions/'+encodeURIComponent(id)+'/withdraw-draft',
  {method:'POST',operator:state.account?.role==='root',body:{fileId:data.fileId,reason:data.reason,confirmed:data.confirmed==='on'}});
  return 'The draft was withdrawn from review. You can now submit the correct document.';
 }
 if(name==='recall-delivery'){await api('/academic/commissions/'+encodeURIComponent(id)+'/recall-delivery',
  {method:'POST',operator:true,body:{fileId:data.fileId,reason:data.reason,confirmed:data.confirmed==='on'}});
  return 'The withdrawn file is no longer available to the Student. A replacement must pass QA.';
 }
 if(name==='student-decision'){await api('/academic/commissions/'+encodeURIComponent(id)+'/student-decision',{method:'POST',body:data});return 'Your academic delivery decision is saved.'}
 if(name==='commission-message'){await api('/academic/commissions/'+encodeURIComponent(id)+'/messages',{method:'POST',body:data});return 'Message sent and attached to this academic job.'}
 if(name==='support'){const r=await api('/support',{method:'POST',body:data});state.supportDraft=null;
  if(r.ticket.supportContext){state.tab='support';state.opened=r.ticket.id;return 'Your support case is linked to the original academic record.'}
  return r.ticket.independentReview?'Your confidential complaint was received for independent review.':'Your written academic support case is in the IPS Client Relations queue.'}
 if(name==='support-escalate'){await api('/support/'+encodeURIComponent(data.ticketId)+'/escalate',{method:'POST',body:{category:data.category,reason:data.reason}});return 'Original support case transferred to confidential independent review.'}
 if(name==='support-incident-containment'){
  await api('/support/'+encodeURIComponent(data.ticketId)+'/incident-containment',{method:'POST',
   body:{action:data.action,note:data.note,recordChecked:data.recordChecked==='on'}});
  return 'Containment recorded. No external notice was sent.';
 }
 if(name==='support-incident-notice-review'){
  await api('/support/'+encodeURIComponent(data.ticketId)+'/incident-notice-review',{method:'POST',
   body:{finding:data.finding,note:data.note}});
  return 'Authorized notification decision recorded. No external notice was sent.';
 }
 if(name==='support-review-resolve'){await api('/support/'+encodeURIComponent(data.ticketId)+'/resolve',{method:'POST',body:{outcome:data.outcome,incidentResult:data.incidentResult,incidentNotice:data.incidentNotice,incidentDecisionNote:data.incidentDecisionNote,reviewedFileId:data.reviewedFileId||'',reviewedFileSha256:data.reviewedFileSha256||'',artifactReviewed:data.artifactReviewed==='on',judgmentDisposition:data.judgmentDisposition||'',authorshipDisposition:data.authorshipDisposition||'',fraudDisposition:data.fraudDisposition||'',reviewedFinanceEvidenceSha256:data.reviewedFinanceEvidenceSha256||'',financeEvidenceReviewed:data.financeEvidenceReviewed==='on'}});return 'Independent investigation outcome recorded and shared with the complainant.'}
 if(name==='support-reply'){
  const result=await api('/support/'+encodeURIComponent(data.ticketId)+'/reply',
   {method:'POST',body:{message:data.message}});
  return result.claimedAutomatically?
   'Your reply was saved and IPS assigned this support case to you automatically.':
   'Private support response recorded.';
 }
 if(name==='support-reopen'){
  await api('/support/'+encodeURIComponent(data.ticketId)+'/reopen',
   {method:'POST',body:{reason:data.reason}});
  return 'Support case reopened with its previous conversation and history intact.';
 }
 if(name==='contact-classify'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/classify',
   {method:'POST',body:{classificationVersion:Number(data.classificationVersion),decision:data.decision,serviceId:data.serviceId,reason:data.reason}});
  return 'Service classification recorded. No quotation or commission was created.';
 }
 if(name==='contact-delivery-resolution'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/resolve-delivery',{method:'POST',body:{reason:data.reason}});
  return 'Delivery exception reviewed. Correspondence reopened without sending or claiming receipt of a new message.';
 }
 if(name==='contact-reply'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/reply',
   {method:'POST',body:{message:data.message,requestId:data.requestId}});
  return 'Your written response is recorded for delivery to the verified sender. Delivery and reading are not yet confirmed.';
 }
 if(name==='support-assign'){
  const result=await api('/support/'+encodeURIComponent(data.ticketId)+'/assign',
   {method:'POST',body:{assigneeId:data.assigneeId,reason:data.reason,implicatedActorId:data.implicatedActorId||'',conflictChecked:data.conflictChecked==='on'}});
  return result.alreadyAssigned?'This employee is already responsible for the support case.':
   'Support ownership recorded; the responsible employee has been notified.';
 }
 if(name==='specialist-agreement'){
  const r=await api('/specialist/agreement/accept',{method:'POST',body:data});
  state.account.specialistAgreementVersion=r.agreementVersion;
  return 'Your signed confidentiality agreement is recorded in your Specialist workspace.';
 }
 if(name==='specialist-availability'){
  if(data.availabilityStatus==='unavailable'){data.maxConcurrentCases=0;data.turnaroundDays=0}
  await api('/specialist/availability',{method:'PATCH',body:data});
  return 'Your availability and assignment capacity are saved for IPS Academic Delivery.';
 }
 if(name==='academic-details'){const r=await api('/profile/academic-details',{method:'PATCH',body:data});state.account.institution=r.institution;return 'Optional academic information saved.'}
 if(name==='contact-preference'){await api('/profile',{method:'PATCH',body:data});state.account.contactPreference=data.contactPreference;return 'Your preferred written contact channel was saved.'}
 if(name==='privacy-review'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/privacy-review',{method:'POST',body:{reviewVersion:Number(data.reviewVersion),decision:data.decision,summary:data.summary,evidence:data.evidence||''}});
  return 'Privacy review recorded. No data has been erased.';
 }
 if(name==='privacy-retention-plan'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/retention-plan',
   {method:'POST',body:{version:Number(data.version),action:data.action,reason:data.reason,
    evidence:data.evidence,reviewDate:data.reviewDate||'',policyChecked:data.policyChecked==='on'}});
  return 'Retention plan recorded. No account was closed and nothing was deleted.';
 }
 if(name==='privacy-record-preview'){
  state.privateRecordPreview=null;
  const r=await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/privacy-record-preview',
   {method:'POST',body:{kind:data.kind,reference:data.reference.trim()}});
  state.privateRecordPreview={...r,caseId:data.contactId,actorId:state.account?.id};
  return 'Exact source loaded. Decide what can be disclosed.';
 }
 if(name==='privacy-record-approve'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/privacy-review',
   {method:'POST',body:{decision:'authored_record_ready',kind:data.kind,reference:data.reference,
    sourceVersion:data.sourceVersion,reviewVersion:Number(data.reviewVersion),
    excerpt:data.excerpt,summary:data.summary,evidence:data.evidence,checked:data.checked==='on'}});
  state.privateRecordPreview=null;
  return 'Exact personal record approved. Other records and raw files are not included.';
 }
 if(name==='privacy-copy'){
  const r=await api('/profile/privacy-requests/'+encodeURIComponent(data.reference)+'/copy',{method:'POST',body:{password:data.password,page:Number(data.page||1)}});
  const href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=href;link.download=r.approvedRecord?'IPS-approved-personal-record.json':'IPS-personal-copy-'+r.page+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(href),30000);
  if(r.approvedRecord)return 'Approved personal record downloaded. No other records were included.';
  return r.hasNext?'Copy page '+r.page+' downloaded. Request the next page for more submitted briefs.':'Copy downloaded. Other records remain subject to the separate Governance review.';
 }
 if(name==='privacy-request-closure'){
  const r=await api('/profile/closure-rehearsal',{method:'POST',
   body:{requestId:data.requestId,reason:data.reason,password:data.password,retained:data.retained==='on'}});
  return 'Fictional closure request '+r.reference+' recorded. Your account is still active until a reviewed decision.';
 }
 if(name==='privacy-close-retained'){
  await api('/administration/public-contacts/'+encodeURIComponent(data.contactId)+'/close-retaining-records',
   {method:'POST',body:{reason:data.reason,evidence:data.evidence,reviewed:data.reviewed==='on'}});
  return 'Fictional account closed. Its business records remain retained.';
 }
 if(name==='privacy-request'){
  const r=await api('/profile/privacy-requests',{method:'POST',
   body:{type:data.type,details:data.details||'',requestId:data.requestId}});
  return r.duplicate?'Your existing data request remains open under reference '+r.reference+'.':
   'Your verified privacy request '+r.reference+' is now in the IPS Governance queue.';
 }
 throw Error('This academic operation has not been connected.');
}
document.addEventListener('submit',async ev=>{
 const formNode=ev.target.closest('form[data-form]');if(!formNode)return;ev.preventDefault();
 if(state.busy)return;setBusy(true);state.error='';state.message='';
 const btn=formNode.querySelector('button[type=submit]');if(btn)btn.disabled=true;
 try{state.message=await submit(formNode.dataset.form,formNode)}
 catch(ex){state.error=ex.message}
 finally{setBusy(false)}
 // Do not discard an academic brief or its retry identity on a failed submission.
 if(state.error&&['guest-quote','student-quote','guest-reference-upload','support','open-academic-reference','quality','case-upload'].includes(formNode.dataset.form)&&formNode.isConnected){
  if(btn)btn.disabled=false;
  let notice=formNode.querySelector('[data-intake-error]');
  if(!notice){notice=document.createElement('div');notice.className='notice error';notice.setAttribute('role','alert');notice.dataset.intakeError='';formNode.prepend(notice)}
  notice.textContent=state.error;return;
 }
 if(state.account){render()}else{const msg=state.message,err=state.error;render();const container=root.querySelector('.page-intro')||root.querySelector('.hero')||root.querySelector('.auth .page-intro');if(container&&!root.querySelector('.notice.error, .notice.success'))container.insertAdjacentHTML('afterend',err?'<div class="notice error" role="alert">'+e(err)+'</div>':'<div class="notice success" role="status">'+e(msg)+'</div>')}
});
function filterDirectory(){
 const find=(root.querySelector('[data-directory-search]')?.value||'').trim().toLowerCase();
 const status=root.querySelector('[data-directory-status]')?.value||'all';
 for(const item of root.querySelectorAll('[data-directory-row]')){
  item.hidden=!((item.dataset.search||'').toLowerCase().includes(find)&&
   (status==='all'||item.dataset.status===status));
 }
}
document.addEventListener('input',ev=>{if(ev.target.matches('[data-directory-search]'))filterDirectory();if(ev.target.matches('[data-work-search]'))filterWorklist(true)});
document.addEventListener('change',async ev=>{
 if(ev.target.matches('form[data-form=support] select[name=category]')){updateSupportContextFields(ev.target.closest('form'));return}
 if(ev.target.matches('select[name=availabilityStatus]')){
  const unavailable=ev.target.value==='unavailable';
  for(const key of ['maxConcurrentCases','turnaroundDays']){
   const input=root.querySelector('input[name='+key+']');
   if(!input)continue;
   input.closest('label.field').hidden=unavailable;
   input.required=!unavailable;
   if(unavailable)input.value='0';
   else if(input.value==='0')input.value='';
  }
  return;
 }
 if(ev.target.matches('select[name=serviceId],input[name=additionalServiceIds]')){updateServiceGuidance();return}
 if(ev.target.matches('[data-directory-status]')){filterDirectory();return}
 if(ev.target.matches('[data-work-status]')){filterWorklist(true);return}
 const select=ev.target.closest('select[data-root-target]');
 if(!select||!state.rootLens||state.account?.role!=='root')return;
 try{await openRootLens(select.value)}catch(err){state.error=err.message;render()}
});
document.addEventListener('click',async ev=>{
 const privateLink=ev.target.closest('a[data-ips-private-download]');
 if(privateLink){ev.preventDefault();await downloadPrivateFile(privateLink);return;}
 const route=ev.target.closest('[data-nav]'),tab=ev.target.closest('[data-tab]'),action=ev.target.closest('[data-action]'),category=ev.target.closest('[data-category]');
 if(category){remember();state.category=category.dataset.category;services();return}
 if(route){ev.preventDefault();const tokenParams=new URLSearchParams(location.hash.slice(1));
  if(['recover','verify','invite','guestconfirm','contactverify'].some(k=>tokenParams.has(k)))history.replaceState(null,'',location.pathname+location.search);
  remember();const dest=route.dataset.nav;state.error='';state.message='';state.opened='';state.linkedCommission='';
  if(state.account&&['home','services','quote','how','privacy','contact'].includes(dest)){if(state.rootLens&&dest==='quote'&&!state.isEvaluation){state.error='Real client quote authorization must come from the account holder.';render();return}state.page=dest==='home'?'services':dest;render();return}
  state.page=dest;state.registerRole=dest==='specialist'?'specialist':dest==='register'?'student':state.registerRole;render();return}
 if(tab){remember();state.workPage=0;state.tab=tab.dataset.tab;state.opened='';state.supportDraft=null;state.message='';state.error='';render();return}
 if(!action||state.busy)return;const act=action.dataset.action,id=action.dataset.id;
 if(act==='linked-engagement'){remember();state.linkedCommission=id;state.page='quote';state.opened='';state.message='';state.error='';render();return}
 if(act==='tour-fictional-commission'){
   if(state.busy)return;setBusy(true);
   try{
    const result=await api('/review/tour/fictional-commission',{
     method:'POST',body:{commissionId:id}});
    if(!result.fictionalOnly||result.realPayment!==false)throw Error('Fictional-only commissioning not confirmed.');
    state.message='FICTIONAL TEST ONLY: the payment integration was NOT used; the recorded academic case is ready for Specialist assignment.';
   }catch(err){state.error=err.message}finally{setBusy(false)}
   render();return;
  }
 if(act==='tour-toggle'){
   const mobileMenu=document.querySelector('details.mobile-nav[open]');
   if(mobileMenu)mobileMenu.removeAttribute('open');
   document.dispatchEvent(new Event('ips-academic-tour-toggle'));
   return;
  }
 if(act==='review-switch'){
  state.reviewSwitchOpen=!state.reviewSwitchOpen;
  state.message='';state.error='';render();return;
 }
 if(act==='review-enter'){
  setBusy(true);
  const selectedButton=action;
  selectedButton.disabled=true;
  selectedButton.setAttribute('aria-busy','true');
  try{
   const result=await api('/review/enter',{method:'POST',body:{role:id}});
   const expectedRole=id.startsWith('manager-')?'manager':id.startsWith('staff-')?'staff':id;
    const verified=await confirmedReviewSession(expectedRole,result.account?.id);
   state.privateRecordPreview=null;state.account=verified;state.page='workspace';state.tab='overview';
   state.opened='';state.rootLens=null;state.reviewSwitchOpen=false;
   state.message='';state.error='';state.backStack=[];
   if(state.rootEntry&&expectedRole!=='root'){location.replace('/');return;}
  }catch(err){
   // Never keep showing a previous role after a failed identity transition.
   state.account=null;state.rootLens=null;state.opened='';
   state.page=state.rootEntry?'root-login':'home';
   state.reviewSwitchOpen=true;state.error='Could not open that review workspace. '+err.message+' Choose a workspace to retry.';
  }finally{
   setBusy(false);
   selectedButton.disabled=false;
   selectedButton.removeAttribute('aria-busy');
  }
  render();
  root.querySelector('[data-review-error]')?.focus();
  return;
 }

 if(['directory-prev','directory-next','directory-apply','directory-clear'].includes(act)){
  if(act==='directory-apply'){
   state.directoryQuery=(root.querySelector('[data-directory-search]')?.value||'').trim();
   state.directoryStatus=root.querySelector('[data-directory-status]')?.value||'all';
   state.directoryPage=1;
  }else if(act==='directory-clear'){
   state.directoryQuery='';state.directoryStatus='all';state.directoryPage=1;
  }else state.directoryPage=Math.max(1,state.directoryPage+(act==='directory-next'?1:-1));
  state.opened='';state.error='';render();return;
 }
 if(['inbox-search','inbox-clear','inbox-prev','inbox-next'].includes(act)){
  if(act==='inbox-search'){
   state.inboxQuery=(root.querySelector('input[data-work-search]')?.value||'').trim();
   state.inboxPage=1;
  }else if(act==='inbox-clear'){state.inboxQuery='';state.inboxPage=1}
  else state.inboxPage=Math.max(1,state.inboxPage+(act==='inbox-next'?1:-1));
  state.workPage=0;state.opened='';state.error='';render();return;
 }
 if(act==='work-prev'||act==='work-next'){
  state.workPage=Math.max(0,state.workPage+(act==='work-next'?1:-1));
  filterWorklist();return;
 }
 state.error='';state.message='';
 if(act==='back'){if(state.backStack.length)history.back();else goBack();return}
 if(act==='root-lens-exit'){remember();state.rootLens=null;state.rootDirectory=[];state.page='workspace';state.tab='overview';state.opened='';history.replaceState(null,'','/root');render();return}
 if(act==='root-lens-open'){remember();try{await openRootLens(id)}catch(err){state.error=err.message;render()}return}
 // Back inside a case closes that case and returns to its SAME worklist.
 // Global Back remains the explicit browser-history navigation control.
 if(act==='close-case'){state.opened='';state.message='';state.error='';render();return}
 if(act==='open-company-policy'){remember();state.opened='POL:'+id;render();return}

 if(['report-period','report-refresh'].includes(act)){
  if(state.account?.role!=='root'||state.rootLens||state.tab!=='reports')return;
  if(act==='report-period'){
   if(![7,30,90].includes(Number(id)))return;
   state.reportDays=Number(id);
   state.reportFocus='button[data-action="report-period"][data-id="'+state.reportDays+'"]';
  }else state.reportFocus='button[data-action="report-refresh"]';
  render();return;
 }
 if(act==='tab-reports'){
  if(state.account?.role!=='root'||state.rootLens)return;
  remember();state.tab='reports';state.opened='';state.message='';state.error='';render();return;
 }
 if(['tab-inbox','tab-students','tab-specialists','tab-workforce','tab-queues'].includes(act)){
  remember();state.tab=act.slice(4);state.opened='';render();return}
 if(['contact-open','contact-close','contact-claim','contact-prev','contact-next','queue-contact'].includes(act)){
  if(act==='contact-claim')setBusy(true);
  try{
   if(act==='contact-claim'){
    await api('/administration/public-contacts/'+encodeURIComponent(id)+'/claim',
     {method:'POST'});
   }else if(act==='contact-open'||act==='queue-contact'){
    remember();state.tab='contacts';state.opened=id;
   }else if(act==='contact-close')state.opened='';
   else state.contactPage=Math.max(1,state.contactPage+(act==='contact-next'?1:-1));
  }catch(err){state.error=err.message}
  finally{if(act==='contact-claim')setBusy(false)}
  render();return;
 }
 if(act==='queue-claim'){
  // Claim is a real business write, not just navigation. The manual tour
  // must not restart while its previous QA/Delivery ownership write settles.
  setBusy(true);
  try{await api('/operations/'+encodeURIComponent(id)+'/claim',{method:'POST'});
   state.tab=state.account?.department==='quality_assurance'?'quality':'commissions';
   state.opened=id;state.message='You now own this academic responsibility.';
  }catch(err){state.error=err.message}
  finally{setBusy(false)}
  render();return;
 }
 if(act==='queue-specialist'){
  remember();state.tab='specialists';state.directoryTab='specialists';
  state.directoryPage=1;state.directoryQuery=id;state.directoryStatus='all';
  state.opened='PERSON:'+id;render();return;
 }
 if(act==='queue-telegram'){
  remember();state.tab='inbox';state.opened='TG:'+id;render();return;
 }
 if(act==='queue-notifications'){
  remember();state.tab='notifications';state.opened='';render();return;
 }
 if(act==='inbox-open'||act==='queue-open'){
  remember();
  const parts=act==='inbox-open'?id.split('::'): [id.startsWith('IPS-Q')?'quote':id.startsWith('IPS-S')?'support':'commission',id];
  const kind=parts[0];state.opened=kind==='telegram'?'TG:'+parts.slice(1).join('::'):parts.slice(1).join('::');
  state.tab=kind==='quote'?'quotes':kind==='support'?'support':kind==='direct'||kind==='telegram'?'inbox':kind==='alert'?'notifications':'commissions';
  render();return;
 }
 if(act==='telegram-link'||act==='telegram-unlink'||act==='telegram-refresh'){
  setBusy(true);
  try{
   if(act==='telegram-link'){
    const result=await api('/contact/telegram/link',{method:'POST'});
    state.telegramLinkUrl=result.url;
    state.message='Open the one-use Telegram link to verify your private chat, then refresh the connection status.';
   }else if(act==='telegram-unlink'){
    await api('/contact/telegram/unlink',{method:'POST'});
    state.account.telegramLinked=false;
    state.account.contactPreference='workspace';
    state.telegramLinkUrl='';
    state.message='Telegram chat unlinked. IPS will retain written updates inside your private workspace.';
   }else{
    const result=await api('/contact/telegram/status');
    state.account.telegramLinked=result.linked;
    if(result.linked)state.telegramLinkUrl='';
    state.message=result.linked?'Telegram chat ownership verified.':'Telegram has not yet been linked by the IPS bot.';
   }
  }catch(err){state.error=err.message}
  finally{setBusy(false)}
  render();return;
 }
 if(act==='person-message'){remember();state.opened='DMTO:'+id;render();return}
if(act==='service'){remember();state.service=id;state.page='service';serviceDetail();return}
 if(act==='request-service'){remember();state.service=id;state.page='quote';quote();return}
 if(['tab-commissions','tab-queues','tab-root-students','tab-root-specialists'].includes(act)){remember();state.tab=act.slice(4);state.opened='';state.message='';state.error='';render();return}
 if(act==='support-context'){
  const [kind,reference,category,fileId]=id.split('::');remember();
  state.supportDraft={ownerId:state.account?.id,kind,reference,category,fileId,subject:category==='document_download'?'Document download problem':category==='assignment_access'?'Assigned job access problem':category==='quality_dispute'?'Academic delivery quality dispute':category==='authorship_dispute'?'Confidential concern about author attribution':'Quotation assistance'};
  state.tab='support';state.opened='';state.message='';state.error='';render();return;
 }
 if(act==='support-record'){
  const [kind,reference]=id.split('::');remember();state.supportDraft=null;state.tab=kind==='quote'?'quotes':'commissions';state.opened=reference;state.message='';state.error='';render();return;
 }
 if(act==='queue-support'){remember();state.tab='support';state.opened=id;state.message='';state.error='';render();return}
 if(act==='finance-fraud-open'){remember();const key='fraud:'+id;state.opened=state.opened===key?'':key;render();return}
 if(act==='finance-handover-open'){remember();const key='transfer:'+id;state.opened=state.opened===key?'':key;render();return}
 if(['quote-detail','commission-open','support-open','worklog-review','finance-dispute-open'].includes(act)){remember();state.opened=state.opened===id?'':id;render();return}
 if(act==='scope-form'||act==='offer-form'){
  const anchor=action.closest('.record');const markup=act==='scope-form'?
   form('scope',options('Academic scope decision','decision',[['approved','Appropriate academic support'],['clarify','Request clarification'],['declined','Decline inappropriate request']])+
    textarea('Document academic scope and integrity reasoning','note','Explain why this request is appropriate or needs clarification'),
    'Save academic scope review',' data-id="'+e(id)+'"'):
   form('offer',field('Real reviewed amount (PLN)','pricePLN','number','250.00')+
    textarea('Academic deliverables','deliverables','Describe the professional academic support that IPS will provide')+
    textarea('Quotation terms, limits and revisions','terms','Explain scope, revision terms and conditions')+
    field('Offer valid until','expires','date','',false),'Issue written academic quotation',' data-id="'+e(id)+'"');
  anchor.insertAdjacentHTML('afterend','<div class="panel mt">'+markup+'</div>');return}
 setBusy(true);
 try{
  if(act==='logout'){await api('/auth/logout',{method:'POST'});state.privateRecordPreview=null;state.backStack=[];state.account=null;state.rootLens=null;state.page=state.rootEntry?'root-login':'home';state.opened='';state.tab='overview';}
  else if(['root-takeover','root-takeover-assigned','root-takeover-offer'].includes(act)){
   if(act==='root-takeover-assigned'&&!window.confirm(
    'This will replace the assigned Specialist and notify them. Take over this job?'))return;
   if(act==='root-takeover-offer'&&!window.confirm(
    'This will withdraw the pending Specialist offer and notify the recipient. Take over this job?'))return;
   const r=await api('/operations/'+encodeURIComponent(id)+'/takeover',
    {method:'POST',operator:true,body:{expectedStatus:action.dataset.expectedStatus,
     expectedAssignmentVersion:action.dataset.assignmentVersion===''?null:Number(action.dataset.assignmentVersion),
     expectedSpecialistId:action.dataset.specialistId||'',expectedOfferedSpecialistId:action.dataset.offeredSpecialistId||'',
     confirmedAssignmentChange:act!=='root-takeover'}});
   state.message=r.alreadyManaged?'Nyoro already manages this job.':
    'Nyoro now manages this job. Upload the deliverable for quality review.';
   state.tab='commissions';state.opened=id;
  }
  else if(['quote-accept','quote-decline'].includes(act)){
   const decision=act==='quote-accept'?'accept':'decline';
   const offerVersion=Number(action.dataset.offerVersion);
   if(!Number.isSafeInteger(offerVersion)||offerVersion<1)throw Error('Open the written quotation before deciding.');
   const r=await api('/academic/quotes/'+encodeURIComponent(id)+'/decision',{method:'POST',body:{decision,offerVersion}});
   state.message=decision==='accept'?'Your quotation is accepted. IPS will tell you when verified payment commissioning becomes available.':'Your quotation has been declined.';}
  else if(act==='external-qa'){
   const [commissionId,fileId]=id.split('::');
   if(!commissionId||!fileId)throw Error('Select a valid Root-only supplier file.');
   await api('/operations/'+encodeURIComponent(commissionId)+'/external-files/'+
    encodeURIComponent(fileId)+'/submit-qa',{method:'POST',operator:true});
   state.message='Private supplier return submitted to IPS quality assurance with a recorded checksum.';
  }
  else if(act==='quote-claim'){
   await api('/academic/quotes/'+encodeURIComponent(id)+'/claim',
    {method:'POST',operator:state.account?.role==='root',body:{}});
   state.message='You are now accountable for this academic enquiry.';
  }
  else if(act==='continuity-job'){
   state.tab='commissions';state.opened=id;state.message='';
  }
  else if(act==='person-manage'){
   state.opened='PERSON:'+id;
   state.personDecision=null;
   state.message='';
  }
  else if(act==='person-cancel-decision')state.personDecision=null;
  else if(['person-suspend','person-reactivate'].includes(act)){
   state.personDecision={id,decision:act==='person-reactivate'?'reactivate':'suspend'};
  }
  else if(['person-reinvite','person-recover'].includes(act)){
   if(act==='person-reinvite'){const r=await api('/administration/people/'+encodeURIComponent(id)+'/resend-invitation',{method:'POST'});state.message=r.invitationDispatched?'IPS issued a replacement invitation.':'Replacement invitation recorded for delivery.'}
   else if(act==='person-recover'){const r=await api('/administration/people/'+encodeURIComponent(id)+'/send-recovery',{method:'POST'});state.message=r.message}
  }
  else if(act==='support-diagnose'){
   const r=await api('/support/'+encodeURIComponent(id)+'/diagnose',{method:'POST'});
   state.message='Linked academic record checked. No access permissions or contract terms were changed.';
  }
  else if(act==='support-claim'){await api('/support/'+encodeURIComponent(id)+'/claim',{method:'POST'});state.message='You are now responsible for this support request.'}
  else if(act==='support-close'){await api('/support/'+encodeURIComponent(id)+'/resolve',{method:'POST'});state.message='Written support case resolved.'}
  else if(act==='notification-read'){await api('/notifications/'+encodeURIComponent(id)+'/read',{method:'POST'});state.message='Notification marked read.'}
  else if(act==='telegram-read'){
   await api('/communications/telegram/threads/'+encodeURIComponent(id)+'/read',
    {method:'POST',body:{}});
   state.message='Telegram messages marked read for IPS Communications.';
  }
  else if(act==='delivery-retry'){await api('/operations/delivery/'+encodeURIComponent(id)+'/retry',{method:'POST',operator:true});state.message='Failed notification queued for an automatic retry.'}
  else throw Error('This academic action needs an assigned workflow.');
 }catch(ex){state.error=ex.message}
 finally{setBusy(false)}
 render();
});
// Email links can be opened in an already-running IPS tab. A hash-only URL
// change does not necessarily reload the document or rerun application boot.
async function loadGuestReferenceView(){
 state.guestReferenceUpload=null;state.guestReferenceError='';
 try{const r=await api('/academic/guest-reference/view',{method:'POST',body:state.guestReferenceLink});state.guestReferenceUpload=r.upload}
 catch(err){state.guestReferenceError=err.message;state.guestReferenceLink=null}
}
async function openGuestReferenceHash(){
 const params=new URLSearchParams(location.hash.slice(1));if(!params.has('guestreference'))return false;
 state.guestReferenceLink={reference:params.get('ref')||'',token:params.get('guestreference')||''};
 state.guestVerification={email:params.get('email')||'',reference:state.guestReferenceLink.reference};
 history.replaceState(null,'',location.pathname+location.search);
 await loadGuestReferenceView();state.page='guest-reference';render();return true;
}
async function openGuestOfferHash(){
 const params=new URLSearchParams(location.hash.slice(1));
 if(!params.has('guestoffer'))return false;
 state.guestOfferLink={reference:params.get('ref')||'',
  token:params.get('guestoffer')||''};
 history.replaceState(null,'',location.pathname+location.search);
 try{
  const result=await api('/academic/guest-offer/view',
   {method:'POST',body:state.guestOfferLink});
  state.guestOffer=result.offer;state.guestOfferError='';
 }catch(err){state.guestOffer=null;state.guestOfferError=err.message}
 state.page='guest-offer';
 render();
 return true;
}
window.addEventListener('hashchange',async()=>{if(!(await openGuestReferenceHash())&&!(await openGuestOfferHash()))render()});
(async()=>{
 try{
  state.catalogue=await api('/catalogue');
  const h=await api('/health');state.isEvaluation=h.environment==='ISOLATED_ACADEMIC_REVIEW';state.isStaging=h.environment==='STAGING_REAL_PROVIDER_VALIDATION';
  if(state.isEvaluation)try{
   const entry=await api('/review/roles');
   state.reviewRoles=Array.isArray(entry.roles)?entry.roles:[];
   state.reviewEntryEnabled=entry.available===true&&entry.fictionalOnly===true&&state.reviewRoles.length>0;
  }catch{state.reviewEntryEnabled=false}

  if(!(await openGuestReferenceHash())&&!(await openGuestOfferHash())){
   try{const s=await api('/session');state.account=s.account;state.page='workspace'}
   catch{state.page=state.rootEntry?'root-login':'home'}
   if(accountSecurityEntry&&!state.rootEntry)state.page='contact';
  }
  render();
 }catch(ex){root.innerHTML='<main class="page"><h1>IPS Academic Services</h1><div class="notice error">'+e(ex.message)+'</div></main>'}
})();
