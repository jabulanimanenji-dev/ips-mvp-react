import assert from 'node:assert/strict';
import {persistNewDocument} from '../src/document-persistence.mjs';
let n=0;
const fixture=()=>{const f={id:'FILE',blobId:'BLOB'},state={metadata:false,bytes:true,referenced:false,incidents:0,deletes:0};
 return {file:f,state,collection:{insertOne:async()=>{state.metadata=true},deleteOne:async()=>{state.deletes++;state.metadata=false;return {deletedCount:1}}},
  bucket:{delete:async()=>{state.bytes=false}},incident:async()=>{state.incidents++}}};
{
 const f=fixture();f.collection.insertOne=async()=>{f.state.metadata=true;throw Error('ack lost after metadata insert')};
 await assert.rejects(persistNewDocument(f),/ack lost/);
 assert.equal(f.state.metadata,true);assert.equal(f.state.bytes,true);assert.equal(f.state.deletes,0);assert.equal(f.state.incidents,1);n++;
}
{
 const f=fixture();await assert.rejects(persistNewDocument({...f,commit:async()=>{f.state.referenced=true;throw Error('case ack lost')}}),/case ack lost/);
 assert.equal(f.state.referenced,true);assert.equal(f.state.metadata,true);assert.equal(f.state.bytes,true);assert.equal(f.state.deletes,0);assert.equal(f.state.incidents,1);n++;
}
{
 const f=fixture();const r=await persistNewDocument({...f,commit:async()=>null});assert.equal(r.accepted,false);
 assert.equal(f.state.metadata,false);assert.equal(f.state.bytes,false);assert.equal(f.state.deletes,1);n++;
}
{
 const f=fixture();f.collection.deleteOne=async()=>{throw Error('cleanup acknowledgement uncertain')};
 const r=await persistNewDocument({...f,commit:async()=>null});assert.equal(r.accepted,false);assert.equal(f.state.bytes,true);assert.equal(f.state.incidents,1);n++;
}
{
 const f=fixture();const r=await persistNewDocument({...f,commit:async()=>{f.state.referenced=true;return {id:'JOB'}}});
 assert.equal(r.accepted,true);assert.equal(f.state.metadata,true);assert.equal(f.state.bytes,true);assert.equal(f.state.deletes,0);n++;
}
{
 const f=fixture();const r=await persistNewDocument(f);assert.equal(r.accepted,true);assert.equal(f.state.metadata,true);assert.equal(f.state.bytes,true);n++;
}
console.log('IPS_PRIVATE_DOCUMENT_PERSISTENCE_GREEN '+n+' fault-injection cases');
