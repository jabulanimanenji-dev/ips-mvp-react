import {SERVICES} from './catalogue.mjs';
import {availableSpecialistStages} from './specialist-continuity.mjs';

const day=86400000;
const serviceIds=SERVICES.map(s=>s.id);
const knownIds=field=>({$setIntersection:[serviceIds,field]});
const intactArray=(field,otherwise=[])=>({$cond:[{$isArray:field},field,otherwise]});
const first=a=>a[0]??{};
const sumField=field=>({$sum:field});
const counter={$sum:1};
const options={maxTimeMS:3500};
const contextWindow=(asOf,days)=>{
 const end=asOf;
 return {end,currentStart:new Date(end.getTime()-days*day),priorStart:new Date(end.getTime()-days*2*day)};
};
const groupById=docs=>new Map(docs.map(x=>[x._id,x]));
const countTotalsByWindow={$group:{_id:'$period',count:counter}};
const periodFor=(dateField,currentStart)=>({$cond:[{$gte:[dateField,currentStart]},'current','prior']});

// Read-only operational indicators. Compound requests count once globally.
// No names, contact details, case records or storage provider metadata leave this function.
export async function collectOperatingCapacity(db,asOf,days){
 if(!(asOf instanceof Date)||!Number.isFinite(asOf.getTime())||![7,30,90].includes(days))
  throw new TypeError('Invalid operating capacity window');
 const {end,currentStart,priorStart}=contextWindow(asOf,days);
 const [demandDocs,poolDocs,storageDocs]=await Promise.all([
  db.quotes.aggregate([
   {$match:{createdAt:{$gte:priorStart,$lt:end}}},
   {$project:{_id:0,period:periodFor('$createdAt',currentStart),services:knownIds(intactArray('$serviceIds',['$serviceId']))}},
   {$facet:{total:[countTotalsByWindow],unclassified:[{$match:{services:{$size:0}}},countTotalsByWindow],
    byService:[{$unwind:'$services'},{$group:{_id:{service:'$services',period:'$period'},count:counter}}]}}
  ],options).toArray(),
  db.accounts.aggregate([
   ...availableSpecialistStages([],[]),
   {$project:{_id:0,services:knownIds(intactArray('$expertise')),openSlots:{$subtract:['$maxConcurrentCases','$occupied']}}},
   {$match:{'services.0':{$exists:true}}},
   {$facet:{total:[{$group:{_id:null,specialists:counter,slots:sumField('$openSlots')}}],
    byService:[{$unwind:'$services'},{$group:{_id:'$services',specialists:counter,slots:sumField('$openSlots')}}]}}
  ],options).toArray(),
  db.documentInventory.aggregate([
   {$project:{_id:0,length:1,uploadDate:1}},
   {$facet:{
    total:[{$match:{length:{$type:'number',$gte:0}}},{$group:{_id:null,files:counter,bytes:sumField('$length')}}],
    unmeasured:[{$match:{length:{$not:{$type:'number',$gte:0}}}},{$count:'count'}],
    retainedUploads:[
     {$match:{uploadDate:{$gte:priorStart,$lt:end},length:{$type:'number',$gte:0}}},
     {$group:{_id:periodFor('$uploadDate',currentStart),files:counter,bytes:sumField('$length')}}
    ]
   }}
  ],options).toArray()
 ]);
 const demand=first(demandDocs),pool=first(poolDocs),storage=first(storageDocs);
 const totalDemand=groupById(demand.total??[]);
 const unclassified=groupById(demand.unclassified??[]);
 const demandByService=new Map((demand.byService??[]).map(r=>[r._id.service+':'+r._id.period,r.count]));
 const pools=groupById(pool.byService??[]),open=first(pool.total??[]);
 const stored=first(storage.total??[]),retained=groupById(storage.retainedUploads??[]);
 const demandCount=(key)=>totalDemand.get(key)?.count??0;
 const classifyCount=(key)=>unclassified.get(key)?.count??0;
 const storageWindow=key=>({files:retained.get(key)?.files??0,bytes:retained.get(key)?.bytes??0});
 return {days,asOf:end,currentStart,priorStart,
  demand:{current:demandCount('current'),prior:demandCount('prior'),
   unclassifiedCurrent:classifyCount('current'),unclassifiedPrior:classifyCount('prior')},
  specialistPool:{withOpenSlots:open.specialists??0,openSlots:open.slots??0},
  byService:SERVICES.map(({id,title})=>({id,name:title,requests:demandByService.get(id+':current')??0,
   previousRequests:demandByService.get(id+':prior')??0,
   specialistsWithOpenSlots:pools.get(id)?.specialists??0,openSlots:pools.get(id)?.slots??0})),
  storage:{logicalBytes:stored.bytes??0,files:stored.files??0,
   unmeasuredFiles:first(storage.unmeasured??[]).count??0,
   retainedUploads:{current:storageWindow('current'),prior:storageWindow('prior')}}
 };
}
