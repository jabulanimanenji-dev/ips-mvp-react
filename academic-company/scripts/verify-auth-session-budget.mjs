// Targeted real runtime / MongoDB / Chrome regression, entirely isolated.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import mongoose from 'mongoose';
import {chromium} from 'playwright';
import {Throttle} from '../src/security.mjs';
import {verifyResponsiveRootSession} from './responsive-root-session.mjs';
const origin='http://127.0.0.1:18122';
const password='OnlySyntheticAuthFixture2026!';
const vars={PATH:process.env.PATH,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 MONGODB_URI:'mongodb://127.0.0.1:27017/ips_academic_sandbox',PORT:'18122',PUBLIC_APP_URL:origin,
 ROOT_EMAIL:'nyoro.auth.fixture@example.org',ROOT_PASSWORD:password,
 SESSION_SECRET:'Disposable-auth-fixture-HMAC-secret-2026-not-a-production-credential',
 IPS_ACADEMIC_TEST_SETTLEMENT:'false',IPS_ACADEMIC_LOCAL_TOUR_TEST:'false',
 RESEND_API_KEY:'',TELEGRAM_BOT_TOKEN:'',
 IPS_REVIEW_STUDENT_PASSWORD:password,IPS_REVIEW_SPECIALIST_PASSWORD:password,
 IPS_REVIEW_MANAGER_PASSWORD:password,IPS_REVIEW_STAFF_PASSWORD:password};
const proc=spawn(process.execPath,['src/app.mjs'],{env:vars,stdio:['ignore','pipe','pipe']});
let log='',browser,mongo;
for(const stream of [proc.stdout,proc.stderr])stream.on('data',d=>log=(log+String(d)).slice(-2400));
const login=(email,pw)=>fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({email,password:pw}),signal:AbortSignal.timeout(15000)});
try{
 for(let i=0;i<100;i++){try{const r=await fetch(origin+'/api/health');if(r.ok&&(await r.json()).ready)break}catch{}if(i===99)throw Error('Isolated runtime failed: '+log);await sleep(250)}
 const seed=spawn(process.execPath,['scripts/seed-review.mjs'],{env:vars,stdio:'inherit'});
 assert.equal(await new Promise((resolve,reject)=>{seed.once('error',reject);seed.once('close',resolve)}),0,'Fictional seed failed');
 mongo=await mongoose.createConnection(vars.MONGODB_URI).asPromise();
 const accounts=[['QuietScholar','student'],['specialist.academic.review@example.org','specialist'],['manager.academic.review@example.org','manager'],['staff.academic.review@example.org','staff'],[vars.ROOT_EMAIL,'root']];
 const wrong=await login(vars.ROOT_EMAIL,'incorrect-fixture-password');assert.equal(wrong.status,401);assert.equal(wrong.headers.get('set-cookie'),null);
 for(let i=0;i<11;i++){
  const [email,role]=accounts[i%accounts.length];const r=await login(email,password);assert.equal(r.status,200,'Expected real '+role+' login');
  assert.equal((await r.json()).account.role,role);const cookie=r.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie?.startsWith('ips_academic_session='));
  const s=await fetch(origin+'/api/session',{headers:{Cookie:cookie}});assert.equal(s.status,200);assert.equal((await s.json()).account.role,role);
 }
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
 const mobile=await browser.newPage({viewport:{width:390,height:844}});
 await mobile.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await mobile.locator('details.mobile-nav summary').click();
 await mobile.getByRole('button',{name:'Login',exact:true}).click();
 await mobile.locator('input[name=email]').fill(vars.ROOT_EMAIL);await mobile.locator('input[name=password]').fill(password);
 const [response]=await Promise.all([mobile.waitForResponse(r=>r.url()===origin+'/api/auth/login'&&r.request().method()==='POST'),mobile.getByRole('button',{name:'Open my IPS workspace'}).click()]);
 assert.equal(response.status(),200,'13th genuine login must pass');
 await mobile.locator('.workspace').waitFor({timeout:15000});
 await mobile.locator('.metric').first().waitFor({timeout:15000});
 let unexpectedLogins=0;
 await verifyResponsiveRootSession({mobile,origin,rootEmail:vars.ROOT_EMAIL,
  openPage:(width,storageState)=>browser.newPage({viewport:{width,height:850},storageState}),
  onPage:page=>page.on('request',req=>{if(req.url()===origin+'/api/auth/login'&&req.method()==='POST')unexpectedLogins++}),
  checkViewport:async(page,width)=>{const layout=await page.evaluate(()=>({width:document.documentElement.scrollWidth,inner:innerWidth}));assert.ok(layout.width<=layout.inner+7,'Root horizontal overflow '+width);const y=await page.locator('.metric').first().evaluate(x=>x.getBoundingClientRect().top);assert.ok(y<650,'Root controls below fold '+width);console.log('PASS actual authenticated Root viewport '+width)} });
 assert.equal(unexpectedLogins,0,'Viewport qualification must not authenticate again');
 const denied=await login(vars.ROOT_EMAIL,password);assert.equal(denied.status,429);assert.equal((await denied.json()).error,'Too many login attempts.');assert.equal(denied.headers.get('set-cookie'),null);
 const unauthenticated=await fetch(origin+'/api/session');assert.equal(unauthenticated.status,401);
 const revoked=await mongo.db.collection('academic_root_credentials').updateOne({id:vars.ROOT_EMAIL},{$inc:{sessionVersion:1}});assert.equal(revoked.matchedCount,1);
 assert.equal((await mobile.request.get(origin+'/api/session')).status(),401,'Revoked genuine Root cookie must fail');
 const collection=mongo.db.collection('academic_abuse_rate_windows');const a=new Throttle(),b=new Throttle();
 for(const t of [a,b])t.attach(collection,{production:true,secret:vars.SESSION_SECRET});
 const action='auth-budget-'+randomUUID(),req={ip:'198.51.100.73'};
 const decisions=await Promise.all(Array.from({length:18},(_,i)=>(i%2?a:b).limited(req,action,13)));
 assert.equal(decisions.filter(x=>!x).length,13);assert.equal(decisions.filter(Boolean).length,5);
 const row=await collection.findOne({action});assert.equal(row.attempts,18);assert.ok(!JSON.stringify(row).includes(req.ip));
 console.log('IPS_TARGETED_AUTH_PASS: actual isolated company, five roles, incorrect password rejected, 13th genuine login passed, 3 responsive Root views without additional login, 14th denied, revoked session denied, shared Mongo-backed production limiter unchanged');
}finally{
 await browser?.close();await mongo?.close();proc.kill();
}
