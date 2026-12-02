// Confidential verified public complaints remain on the existing public
// correspondence record. An accountable reviewer, not the general intake
// or privacy department, handles allegations.
export const seriousCategory='serious_complaint';
export const seriousPending={$or:[{status:'open'},{'seriousReview.reviewStatus':{$ne:'reviewed'}}]};
export const seriousExcluded=(item,id)=>(item.seriousReview?.excludedActorIds||[]).includes(id);
export const sameReporter=(actor,item)=>[actor?.email,actor?.id].some(value=>typeof value==='string'&&value.toLowerCase()===item.email?.toLowerCase());
export const seriousReviewer=(a,item)=>!!a&&item.category===seriousCategory&&item.contactVerified===true&&
 item.assignedTo===a.id&&!seriousExcluded(item,a.id)&&!sameReporter(a,item)&&
 (a.role==='root'||a.role==='manager'&&a.department==='governance');
export function seriousVisibility(a){
 if(a.role==='root')return {};
 if(a.role==='manager'&&a.department==='governance')return {assignedTo:a.id,'seriousReview.excludedActorIds':{$ne:a.id},email:{$nin:[a.email,a.id].filter(x=>typeof x==='string').map(x=>x.toLowerCase())}};
 return {id:'unavailable'};
}
