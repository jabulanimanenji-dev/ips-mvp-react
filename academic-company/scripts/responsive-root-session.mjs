import assert from 'node:assert/strict';
// Responsive verification uses an authentic existing session, never a new login,
// a fabricated token, an abuse-counter reset, or a relaxed server policy.
export async function verifyResponsiveRootSession({mobile,origin,rootEmail,openPage,checkViewport,onPage}){
 const rootStorage=await mobile.context().storageState();
 assert.ok(rootStorage.cookies.some(c=>c.name==='ips_academic_session'&&c.httpOnly),'Authentic mobile Root session missing');
 for(const width of [768,1024,1280]){
  const page=await openPage(width,rootStorage);
  try{
   if(onPage)await onPage(page,width);
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.locator('.workspace').waitFor({timeout:15000});
   await page.locator('.metric').first().waitFor({timeout:15000});
   const session=await page.request.get(origin+'/api/session');
   assert.equal(session.status(),200,'Responsive workspace requires genuine session');
   const {account}=await session.json();
   assert.equal(account?.role,'root');assert.equal(account?.id,rootEmail);
   await checkViewport(page,width);
  }finally{await page.close()}
 }
}
