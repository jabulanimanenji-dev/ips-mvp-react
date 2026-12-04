/* Read-only aggregate qualification against disposable localhost fixtures, no provider access. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {collectOperatingCapacity} from '../src/operating-capacity.mjs';
import {SPECIALIST_AGREEMENT_VERSION} from '../src/specialist-agreement.mjs';

const uri='mongodb://127.0.0.1:27224/ips_capacity_fixture_'+randomUUID().replaceAll('-','');
const con=await mongoose.createConnection(uri,{serverSelectionTimeoutMS:6000}).asPromise();
try{
 const raw=con.db;
 const db={quotes:raw.collection('academic_quotations'),accounts:raw.collection('academic_accounts'),
  documentInventory:raw.collection('academic_document_blobs.files')};
 const at=new Date('2026-03-20T12:00:00Z'), ms=86400000;
 const ago=d=>new Date(at.getTime()-ms*d);
 const prior=ago(14),current=ago(7),editing='academic-editing',thesis='thesis-dissertation';
 await db.quotes.insertMany([
  {createdAt:prior,serviceId:editing},
  {createdAt:current,serviceId:thesis,serviceIds:[editing,thesis,editing]},
  {createdAt:ago(2),serviceId:'historic-uncategorized'},
  {createdAt:new Date(prior.getTime()-1),serviceId:editing},
  {createdAt:at,serviceId:editing},
  ...Array.from({length:220},()=>({createdAt:ago(1),serviceId:editing}))
 ]);
 const specialist=(id,extra={})=>({id,role:'specialist',status:'active',verified:true,approved:true,
  availabilityStatus:'available',expertise:[editing,thesis],maxConcurrentCases:4,activeAssignments:0,
  specialistAgreementVersion:SPECIALIST_AGREEMENT_VERSION,...extra});
 await db.accounts.insertMany([
  specialist('MULTI',{activeAssignments:1}),
  specialist('FULL',{maxConcurrentCases:1}),
  specialist('UNVERIFIED',{verified:false}),
  specialist('UNAPPROVED',{approved:false}),
  specialist('SUSPENDED',{status:'suspended'}),
  specialist('OLD-AGREEMENT',{specialistAgreementVersion:'older'}),
  specialist('PAUSED',{availabilityStatus:'unavailable'}),
  specialist('NO-KNOWN-SERVICE',{expertise:['historic']}),
 ]);
 await raw.collection('academic_commissions').insertMany([
  {specialistId:'MULTI',status:'specialist_assigned'},{specialistId:'MULTI',status:'qa_pending'},
  {specialistId:'MULTI',status:'completed'},{specialistId:'FULL',status:'specialist_assigned'}
 ]);
 const bucket=new mongoose.mongo.GridFSBucket(raw,{bucketName:'academic_document_blobs'});
 const upload=async(bytes,date)=>{
  const s=bucket.openUploadStream('private fixture name never exposed');
  await new Promise((ok,fail)=>{s.once('error',fail);s.once('finish',ok);s.end(Buffer.alloc(bytes))});
  await db.documentInventory.updateOne({_id:s.id},{$set:{uploadDate:date}});
 };
 await upload(37,current);await upload(19,prior);await upload(11,ago(20));await upload(7,at);
 await db.documentInventory.insertOne({filename:'invalid private fixture',length:'invalid'});
 const r=await collectOperatingCapacity(db,at,7);
 assert.deepEqual(r.demand,{current:222,prior:1,unclassifiedCurrent:1,unclassifiedPrior:0});
 assert.deepEqual(r.specialistPool,{withOpenSlots:1,openSlots:2});
 assert.deepEqual(r.storage,{logicalBytes:74,files:4,unmeasuredFiles:1,
  retainedUploads:{current:{files:1,bytes:37},prior:{files:1,bytes:19}}});
 const take=id=>r.byService.find(s=>s.id===id);
 assert.deepEqual([take(editing).requests,take(editing).previousRequests,take(editing).openSlots],[221,1,2]);
 assert.deepEqual([take(thesis).requests,take(thesis).previousRequests,take(thesis).openSlots],[1,0,2]);
 assert.equal(r.byService.every(s=>s.name.length>0),true);
 assert.doesNotMatch(JSON.stringify(r),/private fixture|MULTI|SUSPENDED|historical-uncategorized/);
 console.log('IPS_OPERATING_CAPACITY_DATA_GREEN', JSON.stringify({
  windows:r.demand,pool:r.specialistPool,storage:r.storage,positiveAndDeniedEligibility:true,
  multiServiceCountsNotAdditive:true,fullyFictional:true
 }));
}finally{await con.dropDatabase();await con.close()}
