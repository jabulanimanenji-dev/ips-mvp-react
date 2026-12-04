// Governance of live IPS people without deleting Root or historical obligations.
import {activeAssignmentFilter,pendingOfferFilter,withdrawSpecialistOffers} from './specialist-continuity.mjs';
import {ordinarySupport,independentSupport} from './support-review.mjs';
import {seriousCategory,seriousPending} from './public-complaint.mjs';
import {DEPARTMENTS} from './catalogue.mjs';
import {DEMO_ROLES} from './review-access-gate.mjs';
const employee=a=>a&&['manager','staff'].includes(a.role);
const fixedReviewEmployee=a=>a.synthetic===true&&DEMO_ROLES.some(x=>x.id===a.id);
const canRead=(actor,target)=>actor?.role==='root'||
 actor?.role==='manager'&&(
   target.role==='staff'&&target.managerId===actor.id||
   actor.department==='client_relations'&&target.role==='student'||
   actor.department==='specialist_network'&&target.role==='specialist');
const canManageStaff=(actor,target)=>employee(target)&&
 (actor?.role==='root'||actor?.role==='manager'&&
  target.role==='staff'&&target.managerId===actor.id);
const validReason=reason=>reason.length>=15&&reason.length<=900;

// An active workload is a business obligation, not a removable account detail.
// A separately authorized handover precedes permanent offboarding.
const ownerFields={client_relations:['coordinatorId','coordinatorManagerId'],
 academic_delivery:['deliveryOwnerId','deliveryManagerId'],
 quality_assurance:['qaOwnerId','qaManagerId']};
const contactKinds={client_relations:'general',specialist_network:'specialist_appeal',governance:'privacy_request'};
const openCommission={status:{$nin:['completed','cancelled','closed']}};
const openQuote={status:{$in:['received','clarify','scoped','offered','offer_delivery_failed']}};
const openSupport={status:{$nin:['resolved','closed']}};
function duties(db,target){
 const list=[];
 if(target.department==='client_relations')list.push(
  {key:'quotations',collection:db.quotes,field:'assignedTo',filter:openQuote,history:'ownershipHistory'},
  {key:'support',collection:db.support,field:'assignedTo',filter:{...openSupport,...ordinarySupport},history:'ownershipHistory'});
 if(['governance','quality_assurance'].includes(target.department))list.push({key:'independentSupport',collection:db.support,field:'assignedTo',
  filter:{...openSupport,...independentSupport,'independentReview.category':target.department==='quality_assurance'?'quality_dispute':{$ne:'quality_dispute'}},history:'ownershipHistory',returnToRoot:true});
 if(target.department==='finance')list.push({key:'billingDisputes',collection:db.billingDisputes,
  field:'assignedTo',filter:{status:{$in:['open','reviewing']}},history:'ownershipHistory'});
 const fields=ownerFields[target.department];
 if(fields)list.push({key:'commissions',collection:db.projects,field:fields[0],managerField:fields[1],
  filter:openCommission,history:'caseOwnershipHistory'});
 if(target.department==='governance')list.push({key:'publicComplaints',collection:db.publicContacts,field:'assignedTo',filter:{category:seriousCategory,contactVerified:true,...seriousPending},history:'history',returnToRoot:true});
 const category=contactKinds[target.department];
 if(category)list.push({key:'writtenContacts',collection:db.publicContacts,field:'assignedTo',
  filter:{category,contactVerified:true,status:'open'},history:'history'});
 return list;
}
export async function workload(db,target){
 const rows=duties(db,target);
 const entries=await Promise.all(rows.map(async x=>[x.key,
  await x.collection.countDocuments({...x.filter,[x.field]:target.id})]));
 return Object.fromEntries(entries);
}

// Last-resort recovery for a late in-flight handoff to a permanently disabled
// employee. Normal departures still require explicit governed coverage first.
// Never reopen closed work, change its substantive state or select an arbitrary
// new employee. Root supervises client cases; other live duties return to the
// existing departmental queues. Per-record ownership CAS makes retries safe.
export function departedCoveragePlan(d,target,record,rootEmail,at){
 const to=d.field==='coordinatorId'?rootEmail:'';
 const set={[d.field]:to,updatedAt:at};
 if(d.managerField)set[d.managerField]='';
 if(d.field==='assignedTo')set.assignedAt=null;
 if(d.key==='quotations'){set.assignedBy=rootEmail;set.ownerAssignedAt=null}
 return {filter:{id:record.id,...d.filter,[d.field]:target.id},
  update:{$set:set,$push:{[d.history]:{action:'departed_owner_recovery',
   department:target.department,from:target.id,to,by:'system',
   reason:'Late active responsibility outside current workforce authority; returned to governed coverage.',at}}},to};
}
export async function recoverDepartedWorkforceBatch(ctx,after='',onIncident=async()=>{}){
 const {db,audit,now,rootEmail}=ctx;
 const rows=await db.accounts.find({role:{$in:['manager','staff']},$or:[
  {status:'disabled'},{'formerWorkforceDepartments.0':{$exists:true}},
  {wasWorkforceManager:true}],
  ...(after?{id:{$gt:after}}:{})}).sort({id:1}).limit(40).toArray();
 for(const target of rows){
  try{
   const departedDepartments=new Set([...(target.formerWorkforceDepartments||[]),
    ...(target.status==='disabled'?[target.department]:[])].filter(d=>Object.hasOwn(DEPARTMENTS,d)));
   if(target.status!=='disabled')departedDepartments.delete(target.department);
   for(const department of departedDepartments){
    const scope={...target,department};
    for(const d of duties(db,scope)){
     const records=await d.collection.find({...d.filter,[d.field]:target.id},{projection:{id:1,_id:0}})
      .sort({id:1}).limit(100).toArray();
     for(const record of records){
      const plan=departedCoveragePlan(d,scope,record,rootEmail,now());
      const changed=await d.collection.updateOne(plan.filter,plan.update);
      if(!changed.modifiedCount)continue;
      await audit({id:'system',role:'system'},'academic_departed_owner_recovered',record.id,
       {kind:d.key,from:target.id,to:plan.to,department});
      await onIncident('workforce_coverage_recovered',record.id,'Late active '+d.key+
       ' responsibility '+record.id+' was recovered from an employee without current coverage authority; confirm departmental coverage.');
     }
    }
   }
   if((target.role==='manager'||target.wasWorkforceManager)&&
      await db.accounts.countDocuments({role:'staff',managerId:target.id,status:{$ne:'disabled'},
       ...(target.role==='manager'&&target.status!=='disabled'?{department:{$ne:target.department}}:{})}))
    await onIncident('workforce_reporting_gap',target.id,
     'A late reporting relationship references an ineligible manager. Root must assign an active manager.');
  }catch{await onIncident('workforce_recovery_error',target.id,
   'Departed employee coverage reconciliation requires IPS Governance review.');}
 }
 return rows.length===40?rows.at(-1).id:'';
}

export function registerPeopleGovernanceRoutes(ctx){
 const {app,db,authorize,wrap,audit,now,notify,rootEmail}=ctx;
 const manageSpecialist=(actor,target)=>target.role==='specialist'&&
  (actor.role==='root'||actor.role==='manager'&&actor.department==='specialist_network');
 const getTarget=async(req,res)=>{
  if(!authorize(req,res,['root','manager']))return null;
  if(req.params.id===rootEmail){res.status(403).json({error:'Nyoro Root Admin cannot be managed as an employee.'});return null}
  const a=await db.accounts.findOne({id:req.params.id});
  if(!a){res.status(404).json({error:'No company user matches that identity.'});return null}
  if(a.role==='root'||a.id===rootEmail){
   res.status(403).json({error:'Nyoro Root Admin cannot be managed as an employee.'});
   return null;
  }
  return a;
 };
 app.get('/api/administration/people/:id/history',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(!canRead(req.actor,target))
   return res.status(403).json({error:'This person is outside your assigned IPS management scope.'});
  const entries=await db.audit.find({ref:target.id}).sort({at:-1}).limit(60).toArray();
  res.json({person:{id:target.id,role:target.role,status:target.status,
    department:target.department||'',managerId:target.managerId||'',
    approved:!!target.approved,verified:!!target.verified},
   history:entries.map(x=>({id:x.id,action:x.action,actorRole:x.actorRole,
    at:x.at,ref:x.ref,...(req.actor.role==='root'&&x.action==='academic_workforce_authority_changed'?
     {change:{from:x.details?.from,to:x.details?.to,reason:x.details?.reason,revision:x.details?.revision}}:{})})),noPasswordsExposed:true});
 }));
 app.post('/api/administration/people/:id/revoke-sessions',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(!canManageStaff(req.actor,target)&&req.actor.role!=='root')
   return res.status(403).json({error:'Only Root or this employee’s own manager can revoke sessions.'});
  const reason=String(req.body?.reason||'').trim();
  if(!validReason(reason))
   return res.status(400).json({error:'Provide an auditable written reason of 15–900 characters.'});
  await db.accounts.updateOne({id:target.id},{$inc:{sessionVersion:1},
   $set:{sessionsRevokedAt:now(),sessionsRevokedBy:req.actor.id}});
  await audit(req.actor,'academic_person_sessions_revoked',target.id,{reason});
  res.json({success:true,sessionsRevoked:true,noPasswordChanged:true});
 }));
 app.post('/api/administration/people/:id/reassign-manager',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(req.actor.role!=='root'||target.role!=='staff')
   return res.status(403).json({error:'Only Nyoro can reassign IPS staff to another manager.'});
  const managerId=String(req.body?.managerId||''),
   reason=String(req.body?.reason||'').trim();
  if(!validReason(reason))return res.status(400).json({error:'Document the staff reassignment reason.'});
  const manager=await db.accounts.findOne({id:managerId,role:'manager',
   status:'active',verified:true,department:target.department});
  if(!manager)return res.status(409).json({error:'Select an active verified manager of the same IPS department.'});
  if(target.managerId===manager.id)return res.status(409).json({error:'This person already reports to the selected manager.'});
  if(target.status==='disabled')return res.status(409).json({error:'An offboarded employee cannot be transferred.'});
  const previous=target.managerId||'';
  const changed=await db.accounts.updateOne({id:target.id,role:'staff',managerId:target.managerId,
   status:target.status,sessionVersion:target.sessionVersion},{$set:{
   managerId:manager.id,managerChangedBy:req.actor.id,managerChangedAt:now()},
   $inc:{sessionVersion:1}});
  if(!changed.modifiedCount)return res.status(409).json({error:'Employee state changed. Refresh before transferring.'});
  await audit(req.actor,'academic_staff_manager_reassigned',target.id,
   {previousManagerId:previous,newManagerId:manager.id,reason});
  await notify(target.id,'IPS Administration updated your reporting manager. Please sign in again.','workforce');
  await notify(manager.id,'A staff member has been assigned to your IPS department team.','workforce');
  res.json({success:true,managerId:manager.id,previousManagerId:previous,sessionsRevoked:true});
 }));
 // A staff reporting-line move in the same department is not a departmental
 // or authority change. The latter requires suspension, reviewed coverage,
 // a versioned Root decision, and separate explicit reactivation.
 const workforceShape=a=>({role:a.role,department:a.department,managerId:a.managerId||''});
 app.get('/api/administration/people/:id/workforce-change',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const target=await getTarget(req,res);if(!target)return;
  if(!employee(target))return res.status(403).json({error:'Only Manager and Staff accounts can change workforce roles.'});
  if(fixedReviewEmployee(target))return res.json({current:workforceShape(target),revision:0,destinations:[]});
  const managers=await db.accounts.find({id:{$ne:target.id},role:'manager',verified:true,status:'active',
   department:{$in:Object.keys(DEPARTMENTS)}},{projection:{id:1,name:1,department:1,_id:0}})
   .sort({department:1,name:1,id:1}).toArray();
  res.json({current:workforceShape(target),revision:target.workforceRevision||0,
   destinations:Object.entries(DEPARTMENTS).flatMap(([department,name])=>[
    ...(!(target.role==='manager'&&target.department===department)?
     [{key:'manager:'+department,label:'Manager · '+name}]:[]),
    ...managers.filter(m=>m.department===department&&!(target.role==='staff'&&
     target.department===department)).map(m=>({
     key:'staff:'+department+':'+m.id,label:'Staff · '+name+' · reports to '+m.name}))
   ])});
 }));
 app.post('/api/administration/people/:id/workforce-change',wrap(async(req,res)=>{
  if(!authorize(req,res,['root']))return;
  const target=await getTarget(req,res);if(!target)return;
  if(!employee(target))return res.status(403).json({error:'Only Manager and Staff accounts can change workforce roles.'});
  if(fixedReviewEmployee(target))return res.status(403).json({error:'Use a separate fictional employee so shared tour roles remain stable.'});
  const [role,department,managerId='',...invalid]=String(req.body?.destination||'').split(':');
  const reason=String(req.body?.reason||'').trim();
  const revision=req.body?.revision;
  if(invalid.length||!['manager','staff'].includes(role)||!Object.hasOwn(DEPARTMENTS,department)||
     (role==='staff'?(!managerId||managerId===target.id||managerId.length>100):!!managerId)||
     !validReason(reason)||req.body?.reviewedCoverage!==true||!Number.isSafeInteger(revision)||revision<0)
   return res.status(400).json({error:'Choose a verified workforce destination and confirm a written coverage review.'});
  if(target.status!=='suspended'||!target.verified)
   return res.status(409).json({error:'Suspend the verified employee before changing department or role.'});
  if(revision!==(target.workforceRevision||0))
   return res.status(409).json({error:'The workforce review is stale. Refresh before deciding.'});
  if(target.role===role&&target.department===department)
   return res.status(409).json({error:'Use reporting-manager reassignment for same-department reporting-line changes.'});
  const [counts,reports,manager]=await Promise.all([
   workload(db,target),
   target.role==='manager'?db.accounts.countDocuments({role:'staff',managerId:target.id,status:{$ne:'disabled'}}):0,
   role==='staff'?db.accounts.findOne({id:managerId,role:'manager',department,verified:true,status:'active'}):null
  ]);
  if(reports||Object.values(counts).some(Boolean))
   return res.status(409).json({error:'Transfer active responsibilities and reporting staff before changing authority.',counts,reports});
  if(role==='staff'&&!manager)
   return res.status(409).json({error:'Select an active verified manager in the destination department.'});
  const at=now(),from=workforceShape(target),to={role,department,managerId};
  const change={from,to,by:req.actor.id,reason,at,revision:revision+1};
  const result=await db.accounts.updateOne({id:target.id,role:target.role,department:target.department,
   managerId:target.managerId??{$exists:false},status:'suspended',verified:true,
   sessionVersion:target.sessionVersion,workforceRevision:target.workforceRevision??{$exists:false}},
   {$set:{...to,lastWorkforceChange:change,updatedAt:at,
    ...(from.role==='manager'||to.role==='manager'?{wasWorkforceManager:true}:{})},
    $inc:{sessionVersion:1,workforceRevision:1},
    ...(from.department!==to.department?{$addToSet:{formerWorkforceDepartments:from.department}}:{})});
  if(!result.modifiedCount)return res.status(409).json({error:'Employment state changed. Refresh before deciding.'});
  await audit(req.actor,'academic_workforce_authority_changed',target.id,change);
  res.json({success:true,from,to,revision:revision+1,stillSuspended:true,sessionsRevoked:true,recordsPreserved:true});
 }));
 // A manager can cover their own employee with themselves or another member
 // of their active team. Nyoro can choose any active same-department employee.
 const replacements=async(actor,target)=>{
  const filter={role:{$in:target.department==='finance'?['manager']:['manager','staff']},department:target.department,
   id:{$ne:target.id},verified:true,status:'active'};
  if(actor.role!=='root')filter.$or=[{id:actor.id},{role:'staff',managerId:actor.id}];
  return db.accounts.find(filter,{projection:{id:1,name:1,role:1,managerId:1,_id:0}})
   .sort({name:1,id:1}).toArray();
 };
 app.get('/api/administration/people/:id/workload',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(!canManageStaff(req.actor,target))return res.status(403).json({error:'Only authorized workforce management can inspect coverage.'});
  const [counts,choices,reports]=await Promise.all([
   workload(db,target),replacements(req.actor,target),
   target.role==='manager'?db.accounts.countDocuments({role:'staff',managerId:target.id,status:{$ne:'disabled'}}):0]);
  res.json({counts,choices,reports,total:Object.values(counts).reduce((a,b)=>a+b,0)});
 }));
 app.post('/api/administration/people/:id/handover',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(!canManageStaff(req.actor,target))return res.status(403).json({error:'Only authorized workforce management can transfer this workload.'});
  const replacementId=String(req.body?.replacementId||''),reason=String(req.body?.reason||'').trim();
  if(!validReason(reason))return res.status(400).json({error:'Document the coverage reason in 15–900 characters.'});
  const replacement=(await replacements(req.actor,target)).find(x=>x.id===replacementId);
  if(!replacement)return res.status(409).json({error:'Choose an active verified replacement within the permitted department and team.'});
  const transferred={};
  // Every collection update matches the current owner and active business state;
  // concurrent case decisions or a repeated handover cannot overwrite a new owner.
  // This is a resumable multi-collection action, not an all-or-nothing transaction.
  for(const d of duties(db,target)){
   const at=now(),to=d.returnToRoot?'':replacement.id,set={[d.field]:to,updatedAt:at};
   if(d.field==='assignedTo')set.assignedAt=at;
   if(d.key==='quotations'){set.assignedBy=req.actor.id;set.ownerAssignedAt=at}
   if(d.managerField)set[d.managerField]=replacement.role==='manager'?replacement.id:replacement.managerId||'';
   const records=await d.collection.find({...d.filter,[d.field]:target.id},{projection:{id:1,_id:0}}).toArray();
   let count=0;
   for(const record of records){
    const changed=await d.collection.updateOne({id:record.id,...d.filter,[d.field]:target.id},{
     $set:set,$push:{[d.history]:{action:'workforce_handover',department:target.department,
      from:target.id,to,by:req.actor.id,reason,at}}});
    if(changed.modifiedCount){count++;await audit(req.actor,'academic_workforce_case_handed_over',record.id,
     {kind:d.key,from:target.id,to,reason})}
   }
   transferred[d.key]=count;
   if(d.returnToRoot&&count)await notify(rootEmail,'Confidential investigations returned to Root for fresh conflict-checked allocation.','workforce');
  }
  const remaining=await workload(db,target);
  await audit(req.actor,'academic_employee_workload_handover',target.id,
   {replacementId,reason,transferred,remaining});
  if(Object.values(transferred).some(Boolean))await notify(replacement.id,
   'IPS transferred academic responsibilities to your workspace. Review your assigned queues.','workforce');
  res.json({success:true,transferred,remaining,complete:Object.values(remaining).every(n=>n===0)});
 }));
 app.get('/api/administration/people/:id/specialist-continuity',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(!manageSpecialist(req.actor,target))return res.status(403).json({error:'Specialist Network management authority required.'});
  const active=activeAssignmentFilter(target.id),pending=pendingOfferFilter(target.id);
  const projection={id:1,status:1,deadline:1,_id:0};
  const [commissions,offers,activeCount,offerCount]=await Promise.all([
   db.projects.find(active,{projection}).sort({updatedAt:-1}).limit(100).toArray(),
   db.projects.find(pending,{projection}).sort({updatedAt:-1}).limit(100).toArray(),
   db.projects.countDocuments(active),db.projects.countDocuments(pending)]);
  res.json({commissions,offers,activeCount,offerCount,reservedSlots:target.activeAssignments||0,
   availability:target.availabilityStatus||'unavailable',status:target.status,
   mayOffboard:req.actor.role==='root'&&target.status!=='disabled'&&target.availabilityStatus==='unavailable'&&
    !activeCount&&!offerCount&&!(target.activeAssignments||0)});
 }));
 app.post('/api/administration/people/:id/pause-allocations',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  if(!manageSpecialist(req.actor,target))return res.status(403).json({error:'Specialist Network management authority required.'});
  const reason=String(req.body?.reason||'').trim();
  if(!validReason(reason))return res.status(400).json({error:'Explain the documented allocation pause.'});
  if(target.status!=='active'||!target.approved)return res.status(409).json({error:'Only an approved active Specialist may pause allocations.'});
  const updated=await db.accounts.findOneAndUpdate({id:target.id,role:'specialist',status:'active',approved:true},
   {$set:{availabilityStatus:'unavailable',maxConcurrentCases:0,turnaroundDays:0,
    availabilityUpdatedAt:now(),allocationPauseReason:reason}},{returnDocument:'after'});
  if(!updated)return res.status(409).json({error:'Specialist account changed. Refresh before continuing.'});
  const withdrawn=await withdrawSpecialistOffers(ctx,target.id,req.actor,reason);
  await audit(req.actor,'academic_specialist_allocations_paused',target.id,{reason,withdrawn});
  await notify(target.id,'IPS paused new assignment allocations. Existing agreed work and fee records remain intact. Contact IPS about continuity.','workforce');
  res.json({success:true,withdrawn,acceptedWorkRetained:true});
 }));
 app.post('/api/administration/people/:id/offboard',wrap(async(req,res)=>{
  const target=await getTarget(req,res);if(!target)return;
  const specialist=target.role==='specialist'&&req.actor.role==='root';
  if(!canManageStaff(req.actor,target)&&!specialist)
   return res.status(403).json({error:'Only authorized personnel management can offboard this account.'});
  if(target.status==='disabled')return res.status(409).json({error:'The employee has already been offboarded.'});
  const reason=String(req.body?.reason||'').trim();
  if(!validReason(reason))return res.status(400).json({error:'Explain the employee offboarding in writing.'});
  if(specialist){
   if(target.availabilityStatus!=='unavailable')return res.status(409).json({error:'Pause Specialist allocations before offboarding.'});
   const [active,pending]=await Promise.all([db.projects.countDocuments(activeAssignmentFilter(target.id)),
    db.projects.countDocuments(pendingOfferFilter(target.id))]);
   if(active||pending||target.activeAssignments)
    return res.status(409).json({error:'Resolve or take responsibility for active work and withdraw pending offers before offboarding this Specialist.',active,pending,reservedSlots:target.activeAssignments||0});
  }
  if(target.role==='manager'){
   const count=await db.accounts.countDocuments({role:'staff',managerId:target.id,
    status:{$ne:'disabled'}});
   if(count)return res.status(409).json({error:'Transfer active staff to another manager before offboarding this manager.'});
  }
  const counts=await workload(db,target);
  if(Object.values(counts).some(Boolean))
   return res.status(409).json({error:'Transfer every active academic responsibility before offboarding this employee.',counts});
  const changed=await db.accounts.updateOne({id:target.id,status:target.status,sessionVersion:target.sessionVersion,
   ...(specialist?{availabilityStatus:'unavailable','allocationReservations.0':{$exists:false},$expr:{$eq:[{$ifNull:['$activeAssignments',0]},0]}}:{})},{$set:{
   status:'disabled',offboardedAt:now(),offboardedBy:req.actor.id,
   accountDisableReason:reason},$inc:{sessionVersion:1}});
  if(!changed.modifiedCount)return res.status(409).json({error:'Employee state changed. Refresh before offboarding.'});
  await audit(req.actor,specialist?'academic_specialist_offboarded':'academic_employee_offboarded',target.id,{reason,
   historicalRecordsPreserved:true,acceptedFeeRecordsPreserved:true});
  res.json({success:true,disabled:true,sessionsRevoked:true,recordsPreserved:true});
 }));
}
