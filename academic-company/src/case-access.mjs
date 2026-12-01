// Manager authority follows the LIVE reporting relationship, not a stale
// manager ID denormalized on a commission at the time of claim. All callers
// use the same owner fields for list, detail, messages, files and allocation.
const ownerFields=Object.freeze({
 client_relations:'coordinatorId',
 academic_delivery:'deliveryOwnerId',
 quality_assurance:'qaOwnerId'
});
function ownerIds(actor){
 if(!actor||!['manager','staff'].includes(actor.role)||!actor.id)return [];
 return actor.role==='manager'?
  [actor.id,...(Array.isArray(actor.managedStaffIds)?actor.managedStaffIds:[])]:[actor.id];
}
export function caseStaffScope(actor,commission){
 const field=ownerFields[actor?.department];
 return !!field&&!!commission&&ownerIds(actor).includes(commission[field]);
}
export function caseFilter(actor){
 if(actor?.role==='root')return {};
 const field=ownerFields[actor?.department],ids=ownerIds(actor);
 return field&&ids.length?{[field]:{$in:ids}}:{id:'unavailable'};
}
