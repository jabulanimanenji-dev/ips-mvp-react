import {createHash} from 'node:crypto';

const KEY=/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SHA=/^[a-f0-9]{64}$/;
const MAX_VERSIONS=32;
const MAX_POLICIES=100;
const eligibility=a=>a?.role==='root'||a?.role==='manager'&&a.department==='governance';
const validKey=x=>typeof x==='string'&&x.length<=48&&KEY.test(x);
const text=(x,min,max)=>typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max?x.trim():null;
const versionNumber=x=>Number.isSafeInteger(x)&&x>=1&&x<=MAX_VERSIONS;
const bodyDigest=(title,body)=>createHash('sha256').update(JSON.stringify([title,body])).digest('hex');
const publicRegister=({_id,version,entries,decisions,currentApprovedVersion=0})=>({
 key:_id,version,currentApprovedVersion,entries,decisions
});

export function registerCompanyPolicyRoutes(ctx){
 const {app,db,authorize,wrap,now,audit}=ctx;
 const collection=db.companyPolicies,base='/api/administration/policies';
 const privatePage=(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!authorize(req,res,['root','manager']))return false;
  if(req.rootOperatorId||!eligibility(req.actor)){
   res.status(403).json({error:'Only Nyoro Root or authorized Governance management can open policy records.'});
   return false;
  }
  return true;
 };
 app.get(base,wrap(async(req,res)=>{
  if(!privatePage(req,res))return;
  const count=await collection.countDocuments();
  const rows=await collection.find({}, {projection:{_id:1,version:1,currentApprovedVersion:1,entries:{$slice:-1}}})
   .sort({_id:1}).limit(MAX_POLICIES).toArray();
  res.json({policies:rows.map(r=>({key:r._id,version:r.version,currentApprovedVersion:r.currentApprovedVersion||0,
   draftPending:r.entries?.[0]?.decision===undefined,title:r.entries?.[0]?.title||r._id})),total:count});
 }));
 app.get(base+'/:key',wrap(async(req,res)=>{
  if(!privatePage(req,res))return;
  if(!validKey(req.params.key))return res.status(400).json({error:'Choose a valid policy reference.'});
  const found=await collection.findOne({_id:req.params.key});
  if(!found)return res.status(404).json({error:'No such internal policy record.'});
  res.json({policy:publicRegister(found)});
 }));
 app.post(base,wrap(async(req,res)=>{
  if(!privatePage(req,res))return;
  const {key,expectedVersion}=req.body??{};
  const title=text(req.body?.title,6,130),body=text(req.body?.body,25,8000),reason=text(req.body?.reason,15,1200);
  if(!validKey(key)||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>=MAX_VERSIONS||!title||!body||!reason)
   return res.status(400).json({error:'Provide a valid reference, version, title, exact text and reason for the draft.'});
  const at=now(),version=expectedVersion+1,sourceSha256=bodyDigest(title,body);
  const entry={version,title,body,sourceSha256,proposedBy:req.actor.id,reason,at};
  if(expectedVersion===0){
   if(await collection.countDocuments()>=MAX_POLICIES)return res.status(409).json({error:'The policy register is at its review limit.'});
   try{await collection.insertOne({_id:key,version,currentApprovedVersion:0,entries:[entry],decisions:[]})}
   catch(e){if(e?.code===11000)return res.status(409).json({error:'This reference already exists. Open its current version.'});throw e}
  }else{
   const updated=await collection.updateOne({_id:key,version:expectedVersion,
    entries:{$elemMatch:{version:expectedVersion,decision:{$exists:true}}},
    'entries.sourceSha256':{$ne:sourceSha256}},
    {$set:{version},$push:{entries:entry}});
   if(!updated.modifiedCount)return res.status(409).json({error:'The version changed, draft is already pending, or this text already exists.'});
  }
  await audit(req.actor,'academic_policy_draft_proposed',key,{version,sourceSha256});
  res.status(201).json({policy:publicRegister(await collection.findOne({_id:key}))});
 }));
 app.post(base+'/:key/decision',wrap(async(req,res)=>{
  if(!privatePage(req,res))return;
  if(req.actor.role!=='root')return res.status(403).json({error:'Only Nyoro Root can record a policy decision.'});
  const {key}=req.params, {version,sourceSha256,decision,reviewedExactText}=req.body??{};
  const reason=text(req.body?.reason,15,1200);
  if(!validKey(key)||!versionNumber(version)||typeof sourceSha256!=='string'||!SHA.test(sourceSha256)||
   !['approve','return'].includes(decision)||reviewedExactText!==true||!reason)
   return res.status(400).json({error:'Check the exact version and record a reasoned approval or return.'});
  const pending=await collection.findOne({_id:key,version,
   entries:{$elemMatch:{version,sourceSha256,decision:{$exists:false}}}});
  const entry=pending?.entries.find(row=>row.version===version);
  if(!entry||bodyDigest(entry.title,entry.body)!==sourceSha256)
   return res.status(409).json({error:'The reviewed draft changed, or its decision was already recorded.'});
  const at=now(),record={version,sourceSha256,decision,reason,by:req.actor.id,at};
  const saved=await collection.updateOne({_id:key,version,
   entries:{$elemMatch:{version,sourceSha256,title:entry.title,body:entry.body,decision:{$exists:false}}}},{
   $set:{'entries.$.decision':decision,...(decision==='approve'?{currentApprovedVersion:version}:{})},
   $push:{decisions:record}});
  if(!saved.modifiedCount)return res.status(409).json({error:'Another decision was already recorded. Reload the policy.'});
  await audit(req.actor,'academic_policy_'+(decision==='approve'?'approved':'returned'),key,{version,sourceSha256});
  res.json({policy:publicRegister(await collection.findOne({_id:key})),automaticPublication:false});
 }));
}
