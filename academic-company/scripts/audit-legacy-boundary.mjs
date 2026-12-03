// Read-only historical IPS audit. No individual record, email, password, token,
// financial reference, message text or private document is exported.
// The API connection MUST have only read privileges on legacy "ips".
import mongoose from 'mongoose';
import {summarizeLegacyBoundary} from '../src/legacy-reconciliation.mjs';
import {referenceSpecs,workSpecs,referencePipeline,workPipeline,profilePipeline,
 summarizeReferenceReconciliation,aggregateCounts,referenceStates} from './legacy-reference-reconciliation.mjs';

const uri=process.env.IPS_LEGACY_READONLY_MONGODB_URI;
if(!uri||String(uri).includes('ips_academic_services_2026')||
 String(uri).includes('ips-academic-prod')){
 console.error('IPS legacy audit requires a dedicated read-only legacy connection, not a production or new academic database.');
 process.exit(2);
}
const specs={
 clients:['status'],writers:['application_status'],admins:['status'],
 orders:['market_id','service_type','status'],
 servicerequests:['family','category','status'],
 invoices:['status','payment_status'],
 supporttickets:['status'],platformfiles:['state','visibility'],
 channelmessages:['direction','status']
};
let connection;
try{
 connection=await mongoose.createConnection(uri,{
  dbName:'ips',serverSelectionTimeoutMS:10000,maxPoolSize:2,readPreference:'secondaryPreferred'
 }).asPromise();
 const db=connection.db;
 const input={joins:{}};
 for(const [name,fields] of Object.entries(specs)){
  const key=Object.fromEntries(fields.map(x=>[x,'$'+x]));
  const rows=await db.collection(name).aggregate([
   {$group:{_id:key,count:{$sum:1}}},{$sort:{count:-1}}
  ],{maxTimeMS:10000}).toArray();
  input[name]=rows.map(r=>({...r._id,count:r.count}));
 }
 const measured={references:{},workReferences:{}};
 for(const [name,spec] of Object.entries(referenceSpecs)){
  const rows=await db.collection(spec[0]).aggregate(referencePipeline(spec),{maxTimeMS:15000}).toArray();
  measured.references[name]=rows;
  // Retain original compatibility keys without implying that an order-only
  // lookup is sufficient to determine whether a work reference is orphaned.
  const c=aggregateCounts(rows,referenceStates);
  input.joins[name]={matched:c.matched,unmatched:c.unmatched+c.missing+c.ambiguous};
 }
 for(const [name,[collection,local]] of Object.entries(workSpecs))
  measured.workReferences[name]=await db.collection(collection).aggregate(workPipeline(local),{maxTimeMS:15000}).toArray();
 measured.accountProfiles=await db.collection('accounts').aggregate(profilePipeline(),{maxTimeMS:15000}).toArray();
 const report=summarizeLegacyBoundary(input);
 report.referenceReconciliation=summarizeReferenceReconciliation(measured);
 process.stdout.write(JSON.stringify(report,null,2)+'\n');
}catch{
 console.error('IPS legacy read-only aggregate audit failed. No migration or database write was attempted.');
 process.exitCode=1;
}finally{
 await connection?.close().catch(()=>{});
}
