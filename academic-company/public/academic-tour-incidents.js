/* Each incident is new and uses the ordinary fictional workspaces and UI. */
const stage=(label,actor,run,witnesses)=>({label,actor,run,witnesses});
const investigator='EMP-MANAGER-GOVERNANCE-2026';
const privateNote='Fictional exercise only: verified workspace and preserved the scoped report reference.';
const privateReason='Fictional investigation rationale from the isolated case, not a live exposure.';
const reporterOutcome='Fictional independent review completed. Follow-up remains inside the verified workspace.';
export function incidentStages(c){
 return [
  ['X17','Suspected internal access','incident_internal_access'],
  ['X18','Wrong recipient','incident_wrong_recipient'],
  ['X23','IPS impersonation','incident_impersonation'],
  ['X24','Privacy exposure','incident_privacy_exposure']
 ].flatMap(([scenario,label,category])=>{
  const path=()=>'/support/'+encodeURIComponent(c.supportId);
  const read=async()=> (await c.api(path())).ticket;
  const open=async()=>{await c.tab('support');await c.record(c.supportId,'support-open')};
  const reporter=async(status)=>{
   await c.go('student');await open();
   const t=await read();
   if(t.securityIncident?.status!==status||!t.replies.some(r=>r.message.includes(reporterOutcome))||
    [privateNote,privateReason,'reportSha256'].some(x=>JSON.stringify(t).includes(x)))
    throw Error('The fictional reporter did not receive only the authorized outcome');
  };
  return [
   stage(label+': file privately, deny unrelated access, and appoint independently','Student → Specialist → Nyoro Root',async()=>{
    await c.go('student');await c.tab('support');
    const subject='Fictional '+label+' '+crypto.randomUUID().slice(0,8);
    await c.submit('support',{category,subject,message:'Demonstration only: a fictional incident without real records, people or credentials.'});
    const t=await c.wait(async()=>(await c.api('/support')).tickets.find(v=>v.subject===subject&&v.securityIncident?.status==='reported'));
    c.supportId=t.id;
    await c.go('specialist');await c.expectDenied(path(),404);
    await c.go('root');await open();
    await c.submit('support-assign',{assigneeId:investigator,reason:'Fictional conflict check: the Governance Manager is independent of the allegation.',conflictChecked:true});
    await c.wait(async()=>(await read()).assignedTo===investigator,20000,'Governance assignment on the same incident');
   },[scenario]),
   stage(label+': record verified case handling and the independent review','Governance Manager'+(scenario==='X24'?'':' → Student'),async()=>{
    await c.go('manager-governance');await open();
    await c.submit('support-incident-containment',{note:privateNote,recordChecked:true});
    await c.wait(async()=>{const t=await read();return t.securityIncident?.status==='containment_recorded'&&
     t.securityIncident?.trail?.some(x=>x.kind==='reported'&&/^[a-f0-9]{64}$/.test(x.reportSha256));},20000,'private containment receipt');
    await c.submit('support-review-resolve',{outcome:reporterOutcome,
     incidentResult:'contained',incidentNotice:scenario==='X24'?'referred_to_authorized_owner':'not_required_in_review',incidentDecisionNote:privateReason});
    const expected=scenario==='X24'?'notice_review_pending':'review_recorded';
    await c.wait(async()=>(await read()).securityIncident?.status===expected,20000,'independent incident review');
    if(scenario!=='X24')await reporter(expected);
   },[scenario]),
   ...(scenario==='X24'?[stage('Nyoro records the fictional notification decision without sending anything','Nyoro Root → Student',async()=>{
    await c.go('root');
    const queue=(await c.api('/administration/queues')).queues.find(q=>q.name==='Incident notification decisions');
    if(!queue?.items.some(i=>i.id===c.supportId))throw Error('The exact referral did not reach Root');
    await open();
    await c.submit('support-incident-notice-review',{finding:'no_notice_determined',
     note:'Demo only: Root reviewed the fictional evidence. This does not decide a genuine notification obligation.'});
    await c.wait(async()=>(await read()).securityIncident?.status==='notice_decided');
    await reporter('notice_decided');
   },[scenario])]:[])
  ];
 });
}
