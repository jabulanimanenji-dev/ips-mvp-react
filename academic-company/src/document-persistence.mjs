// A failed acknowledgement is not proof that a database write failed.
// Never remove bytes or metadata after an ambiguous insert or case transition.
// Only a positively acknowledged CAS miss permits cleanup of a newly created,
// uniquely identified submission. No historical document is touched.
export async function persistNewDocument({collection,bucket,file,commit,incident=async()=>{}}){
 try{
  await collection.insertOne(file);
  if(!commit)return {accepted:true};
  const result=await commit();
  if(result)return {accepted:true,result};
 }catch(error){
  await incident(file.id).catch(()=>{});
  throw error;
 }
 // A normal null result is a definitive miss, not a thrown driver error.
 // Delete metadata first; never delete the blob if metadata removal failed.
 try{
  const removed=await collection.deleteOne({id:file.id,blobId:file.blobId});
  if(removed.deletedCount===1)await bucket.delete(file.blobId);
  else await incident(file.id).catch(()=>{});
 }catch{await incident(file.id).catch(()=>{})}
 return {accepted:false};
}
export function uncertainDocumentIncident(ctx,commissionId){
 return async fileId=>{
  const at=ctx.now(),kind='document_persistence_uncertain',ref=fileId;
  await ctx.db.notifications.updateOne({accountId:ctx.rootEmail,kind,ref},
   {$setOnInsert:{id:ctx.uid('NT'),accountId:ctx.rootEmail,kind,ref,
    message:'Private document '+fileId+' for '+commissionId+' requires storage and case-reference reconciliation. Preserve bytes and metadata until reviewed.',
    read:false,createdAt:at,deliveryProjectionPending:true}},{upsert:true});
 };
}
