/* Exact fictional policy decisions in a disposable local browser and MongoDB. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import mongoose from 'mongoose';
import {hashPassword} from '../src/security.mjs';
import {SPECIALIST_AGREEMENT_VERSION} from '../src/specialist-agreement.mjs';

const origin='http://127.0.0.1:18157', dbName='ips_academic_sandbox';
const env={...process.env,NODE_ENV:'test',IPS_ACADEMIC_MODE:'evaluation',
 IPS_ACADEMIC_LOCAL_TOUR_TEST:'true',IPS_ACADEMIC_TEST_SETTLEMENT:'false',
 IPS_REVIEW_PERSISTENT_ATLAS:'false',IPS_REVIEW_PUBLIC_ENTRY:'false',
 PORT:'18157',PUBLIC_APP_URL:origin,MONGODB_URI:'mongodb://127.0.0.1:27228/'+dbName,
 ROOT_EMAIL:'nyoro.workforce-check@example.org',ROOT_PASSWORD:'OnlyFictionalRoot2026!',
 SESSION_SECRET:'test-only-workforce-isolated-session-cookie-signature-2026',
 RESEND_API_KEY:'',TELEGRAM_BOT_TOKEN:'',STRIPE_SECRET_KEY:'',IPS_CLAMAV_HOST:'',R2_ENDPOINT:'',
 RENDER_GIT_COMMIT:process.env.GITHUB_SHA||''};
assert.match(env.RENDER_GIT_COMMIT,/^[0-9a-f]{40}$/);
const out=process.env.IPS_TOUR_EVIDENCE_DIRECTORY||'academic-workforce-evidence';
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,['src/app.mjs'],{env,stdio:['ignore','pipe','pipe']});
let logs='', con, browser;
for(const stream of [server.stdout,server.stderr])stream.on('data',d=>logs=(logs+String(d)).slice(-2800));
const poll=async(f,label)=>{for(let i=0;i<100;i++){const v=await f();if(v)return v;await delay(200)}throw Error(label)};
async function call(actor,path,status,body){
 const r=await actor.request.fetch(origin+'/api'+path,body?{
  method:'POST',data:body,headers:{Origin:origin}}:{});
 const data=await r.json();assert.equal(r.status(),status,path+': '+JSON.stringify(data));return data;
}
async function signIn(context,email,password){
 const p=await context.newPage();p.on('dialog',d=>d.accept());
 await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await p.getByRole('button',{name:'Login',exact:true}).click();
 await p.locator('input[name=email]').fill(email);
 await p.locator('input[name=password]').fill(password);
 const [r]=await Promise.all([p.waitForResponse(r=>r.url()===origin+'/api/auth/login'&&r.request().method()==='POST'),
  p.getByRole('button',{name:'Open my IPS workspace'}).click()]);
 assert.equal(r.status(),200,await r.text());await p.locator('.workspace').waitFor();
 return p;
}
const postWithUI=async(p,path,click,status=200)=>{
 const [r]=await Promise.all([p.waitForResponse(x=>new URL(x.url()).pathname==='/api'+path&&x.request().method()==='POST'),click()]);
 assert.equal(r.status(),status,await r.text());return r.json();
};
try{
 await poll(async()=>{try{const r=await fetch(origin+'/api/health');return r.ok&&(await r.json()).ready}catch{return false}},'Server not ready: '+logs);
 con=await mongoose.createConnection(env.MONGODB_URI).asPromise();
 const db=con.db,pw='FictionalAuditOnly2026!',stamp=new Date();
 const fixture=(id,name,role,department='')=>({id,name,role,department,
  email:id.toLowerCase()+'@example.org',verified:true,status:'active',synthetic:true,
  passwordHash:hashPassword(pw),sessionVersion:1,createdAt:stamp,lastLoginAt:stamp,contactPreference:'workspace'});
 const govern=fixture('EMP-IPS-POLICY-GOV','Fictional Policy Governance Manager','manager','governance');
 const other=fixture('EMP-IPS-POLICY-OTHER','Fictional Unrelated Manager','manager','client_relations');
 const client=fixture('STU-IPS-POLICY','Fictional Student','student');
 await db.collection('academic_accounts').insertMany([govern,other,client]);
 const executablePath=process.env.IPS_TOUR_BROWSER_EXECUTABLE;
 browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,args:['--no-sandbox']});
 const [rc,gc,xc,sc,guest]=await Promise.all(Array.from({length:5},()=>browser.newContext()));
 const rp=await signIn(rc,env.ROOT_EMAIL,env.ROOT_PASSWORD),gp=await signIn(gc,govern.email,pw);
 const xp=await signIn(xc,other.email,pw),sp=await signIn(sc,client.email,pw);
 const root='/administration/policies', key='fictional-working-note', path=root+'/'+key;
 const draft={key,expectedVersion:0,title:'Fictional procedure for training',
  body:'Internal exercise only. Preserve the literal string <b>not markup</b> and the original written text.',
  reason:'Fictional example to qualify the private independent workflow only.'};
 await call(guest,root,401);await call(xc,root,403);await call(sc,root,403);
 await call(xc,root,403,draft);
 for(const p of [xp,sp])assert.equal(await p.locator('[data-tab=policies]').count(),0);
 await gp.locator('.sidebar [data-tab=policies]').click();
 const form=gp.locator('form[data-form=company-policy-draft]');
 for(const name of ['key','title','body','reason'])await form.locator('[name='+name+']').fill(draft[name]);
 const proposed=await postWithUI(gp,root,()=>form.getByRole('button',{name:'File new draft'}).click(),201);
 assert.equal(proposed.policy.version,1);assert.equal(proposed.policy.currentApprovedVersion,0);
 assert.equal(await gp.locator('form[data-form=company-policy-decision]').count(),0);
 const exact=proposed.policy.entries[0].sourceSha256;
 const consider={version:1,sourceSha256:exact,decision:'approve',reviewedExactText:true,
  reason:'Accepted as a fictional operating demonstration only, not a live rule.'};
 await call(gc,path+'/decision',403,consider);
 await call(rc,path+'/decision',400,{...consider,reviewedExactText:false});
 await call(rc,path+'/decision',409,{...consider,sourceSha256:'0'.repeat(64)});
 await call(gc,root,409,{...draft,expectedVersion:1,body:'A proposed second version must not bypass a pending decision.'});
 await rp.locator('.sidebar [data-tab=policies]').click();
 await rp.locator('[data-action=open-company-policy][data-id="'+key+'"]').click();
 const formDecision=rp.locator('form[data-form=company-policy-decision]');
 const bodyPanel=rp.locator('.policy-version-text').first();
 await bodyPanel.waitFor();assert.equal(await bodyPanel.textContent(),draft.body);
 assert.equal(await bodyPanel.locator('b').count(),0);
 await formDecision.locator('[name=decision]').selectOption('approve');
 await formDecision.locator('[name=reason]').fill(consider.reason);
 await formDecision.locator('[name=reviewedExactText]').check();
 const result=await postWithUI(rp,path+'/decision',()=>formDecision.getByRole('button',{name:'Record policy decision'}).click());
 assert.equal(result.policy.currentApprovedVersion,1);assert.equal(result.automaticPublication,false);
 await rp.getByText('Internal policy decision saved. Nothing was activated or published.').waitFor();
 await rp.screenshot({path:join(out,'nyoro-private-exact-policy.png')});
 await call(rc,path+'/decision',409,consider);
 await call(gc,root,409,{...draft,expectedVersion:1});
 const nextDraft=await call(gc,root,201,{...draft,expectedVersion:1,body:'Distinct fictional operation without any actual company approval.'});
 const returning={...consider,version:2,sourceSha256:nextDraft.policy.entries[1].sourceSha256,decision:'return'};
 const decisions=await Promise.all([1,2].map(()=>rc.request.post(origin+'/api'+path+'/decision',{
  data:returning,headers:{Origin:origin}})));
 assert.deepEqual(decisions.map(x=>x.status()).sort(),[200,409]);
 const saved=await call(rc,path,200);
 assert.equal(saved.policy.currentApprovedVersion,1);
 assert.equal(saved.policy.entries.length,2);assert.equal(saved.policy.decisions.length,2);
 assert.equal(saved.policy.entries[0].body,draft.body);
 assert.equal(saved.policy.entries[0].sourceSha256,exact);
 for(const [action,v] of [['academic_policy_draft_proposed',1],['academic_policy_approved',1],['academic_policy_returned',2]]){
  assert.ok(await db.collection('academic_audit_events').findOne({action,ref:key,'details.version':v}));
 }
 const response=await rc.request.get(origin+'/api'+path);
 assert.match(response.headers()['cache-control'],/private/);assert.match(response.headers()['cache-control'],/no-store/);
 const proof={source:env.RENDER_GIT_COMMIT,scenario:'R24',versions:[1,2],currentApproved:1,
  authorizedBrowserProposalAndDecision:true,wrongDigestAndUnauthorizedDenied:true,concurrentDuplicateRejected:true,
  exactHistoryRetained:true,automaticPublication:false,fictional:true};
 await writeFile(join(out,'exact-policy-proof.json'),JSON.stringify(proof,null,2));
 console.log('IPS_COMPANY_POLICY_R24_GREEN',JSON.stringify(proof));
}catch(error){console.error(logs);throw error}
finally{await browser?.close();await con?.close();server.kill()}
