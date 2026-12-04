/** Stream an authorized document without presenting errors as downloadable files. */
export function sendPrivateDocument(res,bucket,file){
 const unavailable=()=>{
  if(res.destroyed)return;
  if(res.headersSent){res.destroy();return;}
  for(const name of ['Content-Length','Content-Type','Content-Disposition','X-Content-SHA256'])res.removeHeader(name);
  res.status(503).json({error:'Private academic document storage is unavailable.'});
 };
 if(!file.blobId){
  if(!file.fileData){unavailable();return;}
  try{res.send(Buffer.from(Buffer.isBuffer(file.fileData)?file.fileData:file.fileData.buffer||file.fileData));}
  catch{unavailable();}
  return;
 }
 let reader;
 try{reader=bucket.openDownloadStream(file.blobId);}catch{unavailable();return;}
 const expected=Number.isSafeInteger(file.byteLength)?file.byteLength:null;
 let received=0;
 if(expected!==null)res.setHeader('Content-Length',expected);
 const timer=setTimeout(()=>reader.destroy(Error('Private document storage read timed out.')),15000);
 timer.unref();
 const abort=()=>{clearTimeout(timer);reader.unpipe(res);unavailable();};
 res.once('close',()=>{clearTimeout(timer);reader.destroy();});
 reader.on('data',chunk=>{
  received+=chunk.length;
  if(expected!==null&&received>expected){
   abort();
   reader.destroy();
  }
 });
 reader.once('end',()=>{
  clearTimeout(timer);
  // A GridFS cursor can terminate without its last chunk. Never end an HTTP
  // attachment as if it were intact when fewer bytes arrived than recorded.
  if(expected!==null&&received!==expected)abort();
 });
 reader.once('error',abort);
 reader.pipe(res);
}
