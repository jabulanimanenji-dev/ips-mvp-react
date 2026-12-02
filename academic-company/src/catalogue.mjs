// New IPS Academic Services catalogue, v1 — owner-governed academic support.
// Do not import anything from previous IPS builds or generic project-service previews.
export const CATEGORIES=Object.freeze([
 {id:'coursework',name:'Coursework & Study'},
 {id:'research',name:'Theses & Research'},
 {id:'methods',name:'Methods & Analysis'},
 {id:'editorial',name:'Editing & Referencing'},
 {id:'presentation',name:'Presentations & Technical'}
]);
const service=(id,category,title,subtitle,description,deliverables,questions)=>Object.freeze({id,category,title,subtitle,description,deliverables,questions});
export const SERVICES=Object.freeze([
 service('coursework-guidance','coursework','Assignments & Coursework Guidance',
   'Understand the brief, strengthen your own work.',
   'Tutor-led interpretation of assignments and marking criteria, research planning, concept explanations and constructive feedback on student-authored drafts.',
   ['Assignment brief and rubric review','Study or writing plan','Feedback and academic tutoring'],
   ['Academic subject and course level','Assignment question and marking rubric','Type of guidance requested']),
 service('thesis-dissertation','research','Thesis & Dissertation Guidance',
   'Academic guidance from research question to final review.',
   'Support with topic refinement, research planning, literature discovery, research methods, supervisor comments and editorial review of author-owned dissertation chapters.',
   ['Chapter or research plan','Research-method consultation','Documented feedback on your draft'],
   ['Degree and discipline','Topic, current chapter and supervisor instructions','Required milestone and intended support']),
 service('research-capstone','research','Research & Capstone Consultation',
   'Plan and improve independently authored academic projects.',
   'Scope assessment, methodological advice, authorized technical guidance, research reporting and feedback for academic capstones.',
   ['Research-project scope review','Milestone and feasibility consultation','Technical or report feedback'],
   ['Project discipline and topic','Permitted assistance under the brief','Existing progress and technical requirements']),
 service('research-proposals','research','Research Proposal Guidance',
   'Make research questions, scope and methods defensible.',
   'Coaching in problem formulation, aims, methodology, feasibility, proposal structure and responsible use of sources.',
   ['Proposal framework consultation','Research question and aims review','Methodology feedback'],
   ['Research topic and academic level','Proposal criteria and supervisor comments','Research approach and expected outcome']),
 service('literature-reviews','research','Literature Review Coaching',
   'Search critically, synthesize responsibly.',
   'Search-strategy planning, database selection, source screening, organizing themes and detailed review of researcher-authored literature syntheses.',
   ['Search strategy and inclusion criteria','Thematic organization guidance','Critical feedback on your review'],
   ['Research question and subject','Preferred source databases and time window','Draft or literature list, if available']),
 service('research-methods','methods','Research Methodology Consultation',
   'Qualitative, quantitative and mixed-method support.',
   'Methodology selection, defensible sampling, instruments, study validity and ethics-aware collection plans.',
   ['Research design consultation','Sampling or instrument guidance','Methodology section feedback'],
   ['Research aim and questions','Proposed participant/data source','Required methodology and ethics constraints']),
 service('statistics','methods','Statistics & SPSS / R / Python',
   'Choose methods and understand your analytical results.',
   'Statistics instruction, reproducible analysis plans, interpretation of authorized outputs and results visualization coaching.',
   ['Statistical approach review','Output interpretation and explanatory notes','Reproducible analysis walkthrough'],
   ['Research questions and variables','Software and dataset permissions','Outputs requiring interpretation']),
 service('data-cleaning','methods','Data Cleaning & Visualization',
   'Prepare valid datasets and communicate findings.',
   'Authorized spreadsheet and dataset cleaning, transformation documentation, descriptive reporting and transparent chart production.',
   ['Data quality assessment','Documented cleaning plan or permitted work','Interpretable charts and analysis notes'],
   ['Dataset format and permissions','Data problems and analysis goal','Required tables or chart outputs']),
 service('qualitative','methods','Qualitative Research Support',
   'Develop transparent codes, themes and interpretations.',
   'Guidance in coding practice, thematic analysis approaches, qualitative reporting and responsible analysis of consented material.',
   ['Coding-method guidance','Theme development consultation','Qualitative analysis feedback'],
   ['Methodological approach','Consented data type and sample','Current coding stage and questions']),
 service('academic-editing','editorial','Academic Editing & Proofreading',
   'Clearer academic language while preserving your authorship.',
   'Grammar, academic tone, cohesion, language quality, clarity and tracked editorial suggestions for work you own or may submit for editing.',
   ['Editorial review with tracked changes','Consistency and clarity checks','Revision notes'],
   ['Document type and academic level','Approximate words or pages','Editing depth and institutional rules']),
 service('references-formatting','editorial','Referencing & Document Formatting',
   'Accurate presentation and traceable academic citations.',
   'Reference and bibliography consistency checks, APA/Harvard/Vancouver styles, university formatting, tables, figures and document structure.',
   ['Citations and bibliography audit','Institutional formatting','Missing or unverifiable-source report'],
   ['Required referencing style','Institutional formatting guide','Your existing document and references']),
 service('presentations','presentation','Academic Presentations & Posters',
   'Explain your research in a clear visual format.',
   'Permissible slide and poster design, diagram support, academic visual storytelling and presenter guidance from authorized source materials.',
   ['Academic slide or poster structure','Readable charts and visual hierarchy','Presentation feedback'],
   ['Audience and event','Presentation length or poster size','Authorized source content']),
 service('defence','presentation','Viva & Dissertation Defense Preparation',
   'Practice explaining and defending your own research.',
   'Mock academic questioning, methods explanation, presentation rehearsal and structured feedback for research defenses.',
   ['Defense practice session plan','Questions and explanation themes','Constructive rehearsal feedback'],
   ['Degree and project scope','Defense format and schedule','Topics you find difficult']),
 service('study-mentoring','coursework','Study Planning & Academic Mentoring',
   'Clear academic milestones and realistic study routines.',
   'Academic organization, time-management frameworks, supervised study plans and progress check-ins.',
   ['Personal study plan','Milestone and accountability structure','Learning and revision guidance'],
   ['Subjects and academic goals','Upcoming dates and constraints','Study time available']),
 service('technical-academic','presentation','Computing & Technical Academic Support',
   'Understand technical concepts, code and project design.',
   'Technical mentoring, code and architecture review, debugging walkthroughs, software testing coaching and technical report feedback.',
   ['Architecture and debugging consultation','Technical methodology explanation','Project report or demo feedback'],
   ['Programming subject and environment','Existing code and scope permissions','Technical problem and learning objectives']),
 service('translation','editorial','Academic Translation & Language Support',
   'Preserve meaning and terminology across languages.',
   'Permitted academic text translation, terminology consistency, bilingual editing and language polishing.',
   ['Scoped translation or language review','Terminology and meaning consistency','Formatting and final language checks'],
   ['Source and target languages','Academic discipline and intended use','Length, format and style instructions'])
]);
export const SERVICE_MAP=new Map(SERVICES.map(s=>[s.id,s]));
// Preserve existing single-service records and retry fingerprints.
export function requestedServices(primary,additional){
 if(typeof primary!=='string'||!SERVICE_MAP.has(primary))return null;
 if(additional===undefined)return [primary];
 if(!Array.isArray(additional)||additional.length>SERVICES.length||
  additional.some(id=>typeof id!=='string'||!SERVICE_MAP.has(id)))return null;
 return [primary,...[...new Set(additional.filter(id=>id!==primary))].sort()];
}
export function requiredServiceIds(record){
 if(!record||typeof record.serviceId!=='string'||!SERVICE_MAP.has(record.serviceId))return null;
 if(record.serviceIds===undefined)return [record.serviceId];
 if(!Array.isArray(record.serviceIds)||!record.serviceIds.includes(record.serviceId)||
  new Set(record.serviceIds).size!==record.serviceIds.length)return null;
 return requestedServices(record.serviceId,record.serviceIds);
}
// Optional named software: exact normalized names, never inferred qualifications.
export function normalizeTools(input){
 if(input===undefined||input==='')return [];
 if(typeof input==='string'&&input.length<=1024)input=input.trim()?input.split(','):[];
 if(!Array.isArray(input)||input.length>16)return null;
 const names=[];
 for(const raw of input){
  if(typeof raw!=='string'||raw.length>128)return null;
  const name=raw.normalize('NFKC').trim().toLowerCase().replace(/ +/g,' ');
  if(!/^[a-z0-9][a-z0-9 .+#/_-]{0,63}$/.test(name))return null;
  names.push(name);
 }
 return [...new Set(names)].sort();
}
export function requiredToolIds(record){
 if(!record)return null;
 if(record.requiredTools===undefined)return [];
 if(!Array.isArray(record.requiredTools))return null;
 const normalized=normalizeTools(record.requiredTools);
 return normalized&&JSON.stringify(normalized)===JSON.stringify(record.requiredTools)?normalized:null;
}
export function hasRequiredExpertise(account,record){
 const ids=requiredServiceIds(record),tools=requiredToolIds(record);
 return !!ids&&!!tools&&Array.isArray(account?.expertise)&&ids.every(id=>account.expertise.includes(id))&&
  (!tools.length||Array.isArray(account?.approvedTools)&&tools.every(t=>account.approvedTools.includes(t)));
}
export function expertiseQuery(record){
 const ids=requiredServiceIds(record),tools=requiredToolIds(record);
 return ids&&tools?{expertise:{$all:ids},...(tools.length?{approvedTools:{$all:tools,$type:'array'}}:{})}:null;
}
export function serviceScopeName(ids){
 return ids.map(id=>SERVICE_MAP.get(id).title).join(' + ');
}
export const departmentForService=id=>SERVICE_MAP.get(id)?.category||null;
export const academicIntegrityNotice='IPS offers legitimate academic guidance, editorial services, tutoring, permitted analysis and research support. We do not fabricate data or references, guarantee grades, or misrepresent student authorship.';
export const DEPARTMENTS=Object.freeze({
 client_relations:'Client Relations',
 academic_delivery:'Academic Delivery',
 specialist_network:'Specialist Network',
 communications:'Communications',
 quality_assurance:'Quality Assurance',
 finance:'Finance & Billing',
 governance:'Governance & Security'
});
export const ACADEMIC_LEVELS=Object.freeze(['Secondary','Foundation','Undergraduate','Postgraduate','Doctoral','Professional research','Other']);
