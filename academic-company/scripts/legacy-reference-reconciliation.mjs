// Read-only historical reference reconciliation. Only aggregate counts leave the DB.
// A legacy work reference can identify either an order OR a service request.
import assert from 'node:assert/strict';
export const referenceSpecs=Object.freeze({
 orderClient:['orders','clients','client_id','client_id'],
 serviceRequestClient:['servicerequests','clients','client_id','client_id'],
 invoiceOrder:['invoices','orders','order_id','order_id'],
 fileOrder:['platformfiles','orders','order_id','order_id'],
 messageContact:['channelmessages','channelcontacts','contact_id','_id'],
 invoiceClient:['invoices','clients','client_id','client_id'],
 invoiceFinancialPosition:['invoices','financialpositions','financial_position_id','financial_position_id'],
 invoiceGrant:['invoices','financialauthoritygrants','grant_id','grant_id'],
 supportClient:['supporttickets','clients','client_id','client_id'],
 supportAssignedAdmin:['supporttickets','admins','assigned_admin','id'],
 channelContactClient:['channelcontacts','clients','client_id','client_id'],
 clientAccount:['clients','accounts','account_id','account_id'],
 writerAccount:['writers','accounts','account_id','account_id'],
 adminAccount:['admins','accounts','account_id','account_id']
});
export const workSpecs=Object.freeze({invoices:['invoices','order_id'],files:['platformfiles','order_id'],
 messages:['messages','order_id'],quotes:['quoteversions','work_id'],decisions:['workdecisions','work_id']});
const missing=field=>({$in:[{$ifNull:['$'+field,null]},[null,'']]});
const lookup=(from,local,foreign,as)=>({$lookup:{from,let:{ref:'$'+local},pipeline:[
 {$match:{$expr:{$and:[{$ne:[{$ifNull:['$$ref',null]},null]},{$ne:['$$ref','']},{$eq:['$'+foreign,'$$ref']}]}}},
 {$project:{_id:1}},{$limit:2}],as}});
const size=key=>({$size:'$'+key});
const eq=(key,n)=>({$eq:[size(key),n]});
const countBy=expr=>({$group:{_id:expr,count:{$sum:1}}});
export const referenceStates=['matched','unmatched','missing','ambiguous'];
export const workStates=['order_only','service_request_only','cross_type_ambiguous','unmatched','missing','ambiguous'];
export const profileStates=['client_only','writer_only','client_and_writer','admin_association','no_profile','ambiguous','missing'];
export function referencePipeline(spec){
 const [,to,local,foreign]=spec;
 return [lookup(to,local,foreign,'links'),countBy({$cond:[missing(local),'missing',{$switch:{branches:[
  {case:eq('links',0),then:'unmatched'},{case:eq('links',1),then:'matched'}],default:'ambiguous'}}]})];
}
export function workPipeline(local){
 return [lookup('orders',local,'order_id','o'),lookup('servicerequests',local,'request_id','s'),
  countBy({$cond:[missing(local),'missing',{$switch:{branches:[
   {case:{$or:[{$gt:[size('o'),1]},{$gt:[size('s'),1]}]},then:'ambiguous'},
   {case:{$and:[eq('o',1),eq('s',1)]},then:'cross_type_ambiguous'},
   {case:eq('o',1),then:'order_only'},{case:eq('s',1),then:'service_request_only'}],default:'unmatched'}}]})];
}
export function profilePipeline(){
 return [lookup('clients','account_id','account_id','c'),lookup('writers','account_id','account_id','w'),
  lookup('admins','account_id','account_id','a'),countBy({$cond:[missing('account_id'),'missing',{$switch:{branches:[
   {case:{$or:[{$gt:[size('c'),1]},{$gt:[size('w'),1]},{$gt:[size('a'),1]}]},then:'ambiguous'},
   {case:eq('a',1),then:'admin_association'},
   {case:{$and:[eq('c',1),eq('w',1)]},then:'client_and_writer'},
   {case:eq('c',1),then:'client_only'},{case:eq('w',1),then:'writer_only'}],default:'no_profile'}}]})];
}
export function aggregateCounts(rows,states){
 assert.ok(Array.isArray(rows),'Aggregate rows required');
 const out=Object.fromEntries(states.map(s=>[s,0])),seen=new Set();
 for(const row of rows){
  assert.ok(states.includes(row?._id)&&!seen.has(row._id),'Unexpected or duplicate aggregate state');
  assert.ok(Number.isSafeInteger(row.count)&&row.count>=0,'Invalid aggregate count');
  out[row._id]=row.count;seen.add(row._id);
 }
 return out;
}
export function summarizeReferenceReconciliation(raw){
 const known=(section,specs,states)=>Object.fromEntries(Object.keys(specs).map(key=>{
  const rows=raw?.[section]?.[key];return [key,Array.isArray(rows)?{measured:true,...aggregateCounts(rows,states)}:{measured:false}];
 }));
 return {version:2,references:known('references',referenceSpecs,referenceStates),workReferences:known('workReferences',workSpecs,workStates),
  accountProfiles:Array.isArray(raw?.accountProfiles)?{measured:true,...aggregateCounts(raw.accountProfiles,profileStates)}:{measured:false},
  sourceReadOnly:true,identityOwnershipVerified:false,recordMigrationApproved:false,
  note:'Cross-type work references and identity links do not authorize import, deletion, payment recognition, or privilege transfer.'};
}
