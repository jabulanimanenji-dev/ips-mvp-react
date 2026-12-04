// Source-bound browser checks for the same fictional cases as the database suite.
// Called only when the isolated verifier explicitly enables browser evidence.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {join} from 'node:path';
import {chromium} from 'playwright';
const out=process.env.IPS_CASE_BROWSER_PROOF;
const executablePath=process.env.IPS_CASE_CHROME;
if(!out||!executablePath||process.env.NODE_ENV==='production')throw Error('Explicit isolated browser output and Chrome required.');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const idSel=(action,id)=>'[data-action="'+action+'"][data-id="'+id+'"]';
async function view(origin,cookie,fn){
 const [name,value]=[cookie.slice(0,cookie.indexOf('=')),cookie.slice(cookie.indexOf('=')+1)];
 assert.equal(new URL(origin).hostname,'127.0.0.1');
 const ctx=await browser.newContext({viewport:{width:1440,height:940}});
 await ctx.addCookies([{name,value,url:origin,httpOnly:true,sameSite:'Lax'}]);
 const p=await ctx.newPage();
 p.setDefaultTimeout(16000);
 // Decorative third-party pictures are not part of this verification.
 await p.route('https://images.unsplash.com/**',r=>r.abort());
 try{await p.goto(origin+'/',{waitUntil:'domcontentloaded'});return await fn(p);}
 catch(err){await p.screenshot({path:join(out,'browser-failure.png'),fullPage:true}).catch(()=>{});throw err;}
 finally{await ctx.close();}
}
const sidebar=async(p,name)=>p.locator('.sidebar').getByRole('button',{name,exact:true}).click();
const panel=(p,heading)=>p.locator('section, article').filter({has:p.getByRole('heading',{name:heading,exact:true})}).last();
const snap=async(p,target,file)=>{await target.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,file),animations:'disabled'});};
async function jobView(p,id,role){
 await sidebar(p,role==='student'?'My academic work':'Assignments & files');
 const loc=p.locator(idSel('commission-open',id));
 if(await loc.count())await loc.click();
 else{
  const lookup=p.locator('form[data-form=open-academic-reference]');
  await lookup.locator('input[name=reference]').fill(id);
  await lookup.getByRole('button',{name:'Retrieve retained job'}).click();
 }
 await p.getByRole('heading',{name:'Work, messages & delivery',exact:true}).waitFor();
}
export async function financeProof({origin,former,next,disputeId}){
 await view(origin,former,async p=>{
  await sidebar(p,'Finance');
  await p.getByText('Assigned to another Finance reviewer',{exact:true}).waitFor();
  assert.equal(await p.locator(idSel('finance-dispute-open',disputeId)).count(),0);
  await snap(p,p.getByText('Assigned to another Finance reviewer',{exact:true}).first(),'F18-former-reviewer-read-only.png');
 });
 await view(origin,next,async p=>{
  await sidebar(p,'Finance');
  await p.locator(idSel('finance-dispute-open',disputeId)).click();
  await p.locator('form[data-form=billing-review]').waitFor();
  await snap(p,p.locator('form[data-form=billing-review]'),'F18-receiving-reviewer-controls.png');
 });
 console.log('BROWSER WITNESS F18: original reviewer receives no decision control after handover and the authorized reviewer can open the resolution form.');
}
export async function financeStudentProof({origin,student,decisionNote}){
 await view(origin,student,async p=>{
  await sidebar(p,'Billing');
  const written=p.getByText(decisionNote,{exact:false}).first();
  await written.waitFor();
  await snap(p,written,'F18-student-reads-resolution.png');
 });
}
export async function authorshipProof({origin,student,commissionId,fileId,reviewer,disputeId}){
 await view(origin,student,async p=>{
  await jobView(p,commissionId,'student');
  await p.locator(idSel('support-context','commission::'+commissionId+'::authorship_dispute::'+fileId)).click();
  const form=p.locator('form[data-form=support]');
  assert.equal(await form.locator('select[name=category]').inputValue(),'authorship_dispute');
  assert.equal(await form.locator('input[name=documentReference]').inputValue(),fileId);
  await snap(p,form,'D18-student-exact-document-report.png');
 });
 await view(origin,reviewer,async p=>{
  await sidebar(p,'Support');await p.locator(idSel('support-open',disputeId)).click();
  const form=p.locator('form[data-form=support-review-resolve]');
  await form.locator('select[name=authorshipDisposition]').waitFor();
  assert.equal(await form.locator('input[name=reviewedFileId]').inputValue(),fileId);
  await p.getByRole('link',{name:/Download exact disputed document/}).waitFor();
  await snap(p,form,'D18-governance-finding-form.png');
 });
 console.log('BROWSER WITNESS D18: actual Student released-file button links its exact ID; independent Governance gets the scoped download and findings form.');
}
export async function researchProof({origin,student,specialist,commissionId,originalId}){
 await view(origin,student,async p=>{
  await jobView(p,commissionId,'student');
  const form=p.locator('form[data-form=research-upload]');
  await form.locator('input[name=upload]').setInputFiles({name:'fictional-browser-aggregate.txt',
    mimeType:'text/plain',buffer:Buffer.from('Fictional group totals only: twelve intended records, no identifying information or codes.')});
  assert.equal(await form.getByRole('checkbox').count(),2);
  await form.locator('input[name=researchMinimized]').check();
  await form.locator('input[name=researchPermission]').check();
  await form.getByRole('button',{name:'Save privately without sharing'}).click();
  await p.getByText('Restricted extract saved. It has not been shared with the Specialist.',{exact:false}).waitFor();
  await p.getByText('fictional-browser-aggregate.txt',{exact:true}).waitFor();
  await snap(p,p.getByText('fictional-browser-aggregate.txt',{exact:true}),'W19-student-private-deposit.png');
 });
 await view(origin,specialist,async p=>{
  await jobView(p,commissionId,'specialist');
  await p.getByRole('heading',{name:'Restricted research material',exact:true}).waitFor();
  const link=p.locator('a[href$="/research-data/'+originalId+'"]');
  await link.waitFor();
  assert.equal(await p.getByText('fictional-browser-aggregate.txt',{exact:true}).count(),0);
  await snap(p,link,'W19-specialist-only-authorized-extract.png');
 });
 console.log('BROWSER WITNESS W19: Student saved a new de-identified extract from the actual form; assigned Specialist sees only the separately granted extract.');
}
export async function financeFraudFile({origin,manager,disputeId,reason}){
 return await view(origin,manager,async p=>{
  await sidebar(p,'Finance');
  await p.locator(idSel('finance-fraud-open',disputeId)).click();
  const form=p.locator('form[data-form=billing-fraud-referral]');
  await form.locator('textarea[name=reason]').fill(reason);
  await form.locator('input[name=preserveAndRefer]').check();
  await snap(p,form,'F17-Finance-referral-form.png');
  await form.getByRole('button',{name:'Send confidential Governance referral'}).click();
  const heading=p.getByRole('heading',{name:/^Support case IPS-S-/});
  await heading.waitFor();
  await p.getByText('Confidential Finance referral recorded for independent Governance.',{exact:false}).waitFor();
  return (await heading.innerText()).split(' ').at(-1);
 });
}
export async function governanceFraudClose({origin,reviewer,caseId,billingId,outcome}){
 return await view(origin,reviewer,async p=>{
  await sidebar(p,'My queue');await p.locator(idSel('queue-support',caseId)).click();
  await p.getByText(billingId,{exact:false}).waitFor();
  const form=p.locator('form[data-form=support-review-resolve]');
  await form.locator('textarea[name=outcome]').fill(outcome);
  await form.locator('select[name=fraudDisposition]').selectOption('insufficient_evidence');
  await form.locator('input[name=financeEvidenceReviewed]').check();
  await snap(p,form,'F17-Governance-review-form.png');
  await form.getByRole('button',{name:'Conclude independent review'}).click();
  await p.getByText('Independent review outcome: '+outcome,{exact:true}).waitFor();
  await snap(p,p.getByText('Independent review outcome: '+outcome,{exact:true}),'F17-independent-outcome.png');
  console.log('BROWSER WITNESS F17: accountable Finance filed through the billing form and independent Governance completed the exact preserved review.');
 });
}
export async function overdueSupportProof({origin,employee,root,unrelated,caseId,alertId,reply}){
 await view(origin,root,async p=>{
  await sidebar(p,'Department queues');await p.locator('input[data-work-search]').fill(alertId);
  const alert=p.locator('article.inbox-row').filter({hasText:alertId});
  const followup=alert.locator(idSel('queue-support',caseId));
  await followup.waitFor();await snap(p,alert,'U14-Root-overdue-alert.png');
  await followup.click();await p.getByRole('heading',{name:'Support case '+caseId,exact:true}).waitFor();
  await sidebar(p,'Alerts & delivery');
  await p.locator(idSel('notification-read',alertId)).click();
  await p.getByText('Notification marked read.',{exact:true}).waitFor();
 });
 await view(origin,unrelated,async p=>{
  await sidebar(p,'My queue');await p.getByRole('heading',{name:'Department queues'}).waitFor();
  assert.equal(await p.locator(idSel('queue-support',caseId)).count(),0);
  assert.equal(await p.locator('article.inbox-row').filter({hasText:alertId}).count(),0);
 });
 await view(origin,employee,async p=>{
  await sidebar(p,'My queue');await p.locator('input[data-work-search]').fill(caseId);
  const row=p.locator('article.inbox-row').filter({hasText:caseId});
  await row.getByText('Unresolved support case requires review.',{exact:true}).waitFor();
  await snap(p,row,'U14-Client-Relations-overdue-queue.png');
  await row.locator(idSel('queue-support',caseId)).click();
  await p.getByRole('heading',{name:'Support case '+caseId,exact:true}).waitFor();
  const form=p.locator('form[data-form=support-reply]');
  await form.locator('textarea[name=message]').fill(reply);
  await form.getByRole('button',{name:'Send secure reply'}).click();
  await p.getByText(reply,{exact:true}).waitFor();
  await snap(p,p.getByText(reply,{exact:true}),'U14-same-case-follow-up.png');
 });
 console.log('BROWSER WITNESS U14: Root opens and acknowledges the worker alert, Client Relations opens the same overdue ticket and replies, unrelated Governance cannot see it.');
}

async function supportView(p,caseId){
 await sidebar(p,'Support');await p.locator(idSel('support-open',caseId)).click();
 await p.getByRole('heading',{name:'Support case '+caseId,exact:true}).waitFor();
}
const fileDownload=(p,id)=>p.locator('a[data-ips-private-download][href="/api/academic/files/'+id+'"]');
export async function privateDownloadInterrupted({origin,student,employee,commissionId,fileId,caseId,partial}){
 await view(origin,student,async p=>{
  await jobView(p,commissionId,'student');
  let saved=false;p.on('download',()=>{saved=true;});
  await fileDownload(p,fileId).click();
  const alert=p.getByText(partial?/Private document (?:download was interrupted|storage is currently unavailable)/:/Private document storage is currently unavailable/).filter({visible:true});
  await alert.waitFor();assert.equal(saved,false);
  await snap(p,alert,partial?'D04-student-partial-interruption.png':'T09-student-storage-unavailable.png');
 });
 if(!employee)return;
 await view(origin,employee,async p=>{
  await supportView(p,caseId);
  await p.getByRole('button',{name:'Take responsibility',exact:true}).click();
  await p.getByText('You are now responsible for this support request.',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Check linked record',exact:true}).click();
  await p.getByText('Linked academic record checked. No access permissions or contract terms were changed.',{exact:true}).waitFor();
  const diagnosis=p.getByText(/The private storage read could not be completed/);
  await diagnosis.waitFor();
  await snap(p,diagnosis,'T09-accountable-client-relations.png');
 });
}
export async function privateDownloadRestored({origin,student,employee,commissionId,fileId,caseId,filename,checksum,length}){
 await view(origin,employee,async p=>{
  await supportView(p,caseId);
  await p.getByRole('button',{name:'Check linked record',exact:true}).click();
  await p.getByText('Linked academic record checked. No access permissions or contract terms were changed.',{exact:true}).waitFor();
  const recovered=p.getByText(/stored bytes match the recorded SHA-256/);await recovered.waitFor();
  await snap(p,recovered,'D04-support-confirms-original-bytes.png');
  const note='The original verified academic file is available again. Please retry the original download on the linked workroom.';
  const form=p.locator('form[data-form=support-reply]');
  await form.locator('textarea[name=message]').fill(note);
  await form.getByRole('button',{name:'Send secure reply'}).click();
  await p.getByText(note,{exact:true}).waitFor();
 });
 await view(origin,student,async p=>{
  await supportView(p,caseId);
  await p.getByText(/The original verified academic file is available again/).waitFor();
  await p.getByRole('button',{name:'Return to linked record',exact:true}).click();
  const pending=p.waitForEvent('download');await fileDownload(p,fileId).click();
  const saved=await pending;
  assert.equal(saved.suggestedFilename(),filename);
  const actual=await readFile(await saved.path());
  assert.equal(actual.length,length);
  assert.equal(crypto.createHash('sha256').update(actual).digest('hex'),checksum);
  const started=p.getByText('Private download started.',{exact:true});
  await started.waitFor();await snap(p,started,'D04-student-original-download-confirmed.png');
 });
 console.log('BROWSER WITNESS T09 D04: Student sees no-file-saved error, accountable staff diagnoses and writes, Student returns to the same record and downloads exact original bytes.');
}
export const closeCaseBrowser=()=>browser.close();
