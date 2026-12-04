/*
 * IPS backup evidence monitor. It verifies a private receipt written only
 * after the backup runner's encrypted read-back. It never uses cloud
 * credentials and does not infer a production cadence from the demo.
 *
 * check DIRECTORY MINIMUM_CAPTURED_AT_UTC EXPECTED_SOURCE
 * record DIRECTORY CAPTURED_AT_UTC SOURCE SHA256 BYTES
 */
import {constants as fsFlags} from 'node:fs';
import {open,lstat,realpath,readdir,link,unlink} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,isAbsolute} from 'node:path';

const maxReceipts=4096, maxBytes=4096;
const hash=/^[0-9a-f]{64}$/, sourcePattern=/^[0-9a-f]{40}$/;
const receiptName=/^verified-\d{17}-[0-9a-f]{32}\.json$/;
const format='ips-verified-encrypted-backup-receipt-v1';
const isoTime=(s)=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s))return null;
 const n=Date.parse(s);return Number.isFinite(n)&&new Date(n).toISOString()===s?n:null;
};
const result=(status,reason,receipt=null)=>({status,reason,receipt});
const privateOwner=st=>!((st.mode&0o077)!==0||(typeof process.getuid==='function'&&st.uid!==process.getuid()));
async function cleanDir(path){
 if(typeof path!=='string'||!isAbsolute(path)||path.length>500)return null;
 try{
  const st=await lstat(path);
  return st.isDirectory()&&!st.isSymbolicLink()&&privateOwner(st)&&await realpath(path)===path?path:null;
 }catch{return null;}
}
function filename(p){
 return 'verified-'+p.capturedAt.replace(/\D/g,'')+'-'+p.sha256.slice(0,32)+'.json';
}
function parseReceipt(text){
 const x=JSON.parse(text);
 if(!x||Object.keys(x).sort().join(',')!=='bytes,capturedAt,format,sha256,source,verifiedAt'||
  x.format!==format||!hash.test(x.sha256)||!sourcePattern.test(x.source)||
  !Number.isSafeInteger(x.bytes)||x.bytes<64||
  isoTime(x.capturedAt)===null||isoTime(x.verifiedAt)===null||isoTime(x.capturedAt)>isoTime(x.verifiedAt))return null;
 return x;
}
async function record(directory,capturedAt,source,sha256,size){
 const dir=await cleanDir(directory);
 if(!dir)throw Error('UNTRUSTED_DIRECTORY');
 const x=parseReceipt(JSON.stringify({format,capturedAt,verifiedAt:new Date().toISOString(),source,sha256,bytes:Number(size)}));
 if(!x)throw Error('INVALID_RECEIPT_FIELDS');
 const fn=filename(x);
 // Publish append-only with an atomic link. Incomplete writes retain a
 // non-receipt name; a checker racing this write cannot read partial data.
 const tmp=join(dir,'.receipt-'+process.pid+'-'+randomBytes(10).toString('hex'));
 const stub=await open(tmp,fsFlags.O_CREAT|fsFlags.O_EXCL|fsFlags.O_WRONLY|fsFlags.O_NOFOLLOW,0o600);
 try{
  try{await stub.writeFile(JSON.stringify(x)+'\n','utf8');await stub.chmod(0o400);await stub.sync();}
  finally{await stub.close();}
  await link(tmp,join(dir,fn));
 }finally{await unlink(tmp).catch(()=>{});}
 return x;
}
async function readEntry(dir,name){
 let fd;
 try{
  fd=await open(join(dir,name),fsFlags.O_NOFOLLOW|fsFlags.O_RDONLY|fsFlags.O_NONBLOCK);
  const st=await fd.stat();
  if(!st.isFile()||!privateOwner(st)||st.size<1||st.size>maxBytes)return null;
  const bytes=Buffer.alloc(st.size+1);
  const {bytesRead}=await fd.read(bytes,0,bytes.length,0);
  if(bytesRead!==st.size)return null;
  const x=parseReceipt(bytes.subarray(0,bytesRead).toString('utf8'));
  return x&&filename(x)===name?x:null;
 }catch{return null;}
 finally{if(fd)await fd.close();}
}
export async function inspectBackup(directory,notBefore,source,now=Date.now()){
 const from=isoTime(notBefore);
 if(from===null||from>now||!sourcePattern.test(source||''))return result('alert','INVALID_WATCH_POLICY');
 const dir=await cleanDir(directory);
 if(!dir)return result('alert','UNTRUSTED_RECEIPT_DIRECTORY');
 let files;
 try{files=(await readdir(dir)).filter(n=>receiptName.test(n));}
 catch{return result('alert','RECEIPT_DIRECTORY_UNREADABLE');}
 if(!files.length)return result('alert','NO_VERIFIED_RECEIPT');
 if(files.length>maxReceipts)return result('alert','RECEIPT_LOG_LIMIT_EXCEEDED');
 // Sorting is independent of directory iteration and ignores receipt names
 // for trust: every candidate is opened without following symlinks.
 files.sort().reverse();
 const candidate=await readEntry(dir,files[0]);
 if(!candidate)return result('alert','LATEST_RECEIPT_INVALID');
 if(isoTime(candidate.verifiedAt)>now)return result('alert','RECEIPT_TIME_IN_FUTURE');
 if(candidate.source!==source)return result('alert','SOURCE_MISMATCH');
 if(isoTime(candidate.capturedAt)<from)return result('alert','BACKUP_MISSED_EXPECTED_CAPTURE');
 return result('verified','ENCRYPTED_READBACK_RECORDED',candidate);
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const [cmd,dir,capturedAt,source,sha256,bytes]=process.argv.slice(2);
 if(cmd==='record'){
  try{
   const proof=await record(dir,capturedAt,source,sha256,bytes);
   console.log('IPS_BACKUP_RECEIPT_RECORDED '+proof.source);
  }catch{console.error('IPS_BACKUP_RECEIPT_FAILED: verified backup exists but local receipt was not published.');process.exitCode=2;}
 }else if(cmd==='check'){
  const r=await inspectBackup(dir,capturedAt,source);
  process.stdout.write((r.status==='verified'?'IPS_BACKUP_READY ':'IPS_BACKUP_ALERT ')+JSON.stringify(r)+'\n');
  if(r.status!=='verified')process.exitCode=1;
 }else{
  console.error('Use record or check with the explicit private receipt directory, UTC capture time and source.');
  process.exitCode=2;
 }
}
