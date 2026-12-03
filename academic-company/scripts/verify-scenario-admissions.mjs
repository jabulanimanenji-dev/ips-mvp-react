// Disposable test keys are never acceptance authority.
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {verifyAdmissions,registerDigest} from './scenario-admissions.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const other=generateKeyPairSync('ed25519').publicKey;
const pem=publicKey.export({type:'spki',format:'pem'});
const targetCommit='a'.repeat(40),registerSha256=registerDigest('synthetic test register');
const rows=new Map([['V01',{klass:'isolated_case_and_negative_test'}],['M06',{klass:'real_provider_required'}],['T01',{klass:'continuity_policy_and_drill'}],['PAY01',{klass:'payment_future'}]]);
const item={scenarioId:'V01',evidenceSource:targetCommit,environment:'isolated',role:'visitor',caseState:'public',prerequisites:'Fixture public page and private-data boundary',authorizedBehavior:'read service',forbiddenBehavior:'private data denied',evidence:['database','browser','negative','owner_inspection'].map(kind=>({kind,reference:'fixture:'+kind,sha256:'b'.repeat(64),result:'PASS'}))};
const base={version:1,targetCommit,registerSha256,reviewer:'Synthetic independent reviewer',reviewedAt:'2026-12-03T00:00:00Z',admissions:[item]};
const envelope=p=>{const payload=JSON.stringify(p);return {payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')}};
const run=(p=base,overrides={})=>verifyAdmissions({rows,registerSha256,targetCommit,envelope:envelope(p),publicKey:pem,isAncestor:(source,target)=>source==='d'.repeat(40)&&target===targetCommit,...overrides});
assert.equal(run().admitted.size,1);
assert.equal(run({...base,admissions:[]}).admitted.size,0);
const valid=envelope(base);
for(const fn of [
 ()=>run(base,{envelope:{...valid,payload:valid.payload.replace('read service','changed')}}),
 ()=>run(base,{publicKey:other.export({type:'spki',format:'pem'})}),
 ()=>run(base,{publicKey:undefined}),
 ()=>run({...base,targetCommit:'c'.repeat(40)}),
 ()=>run({...base,registerSha256:'c'.repeat(64)}),
 ()=>run({...base,admissions:[item,item]}),
 ()=>run({...base,admissions:[{...item,scenarioId:'PAY01'}]}),
 ()=>run({...base,admissions:[{...item,scenarioId:'M06'}]}),
 ()=>run({...base,admissions:[{...item,scenarioId:'T01'}]}),
 ()=>run({...base,admissions:[{...item,evidence:item.evidence.slice(1)}]}),
 ()=>run({...base,admissions:[{...item,evidence:[{...item.evidence[0],result:'FAIL'},...item.evidence.slice(1)]}]}),
 ()=>run({...base,admissions:[{...item,evidenceSource:'d'.repeat(40)}]}),
 ()=>run({...base,admissions:[{...item,prerequisites:''}]}),
 ()=>run({...base,admissions:[{...item,evidenceSource:'e'.repeat(40),carryForwardReason:'Unrelated source'}]}),
 ()=>run({...base,admissions:[{...item,evidenceSource:'d'.repeat(40),carryForwardReason:'Reviewed'}]},{isAncestor:undefined})
])assert.throws(fn);
assert.equal(run({...base,admissions:[{...item,evidenceSource:'d'.repeat(40),carryForwardReason:'Independent comparison confirms evidence remains applicable'}]}).admitted.size,1);
const regression={scenarioId:'V01',priorAdmittedSource:'d'.repeat(40),priorDecisionReference:'fixture:previous',priorDecisionSha256:'c'.repeat(64),regressionSource:targetCommit,reason:'Synthetic demonstrated regression',regressionEvidence:{reference:'fixture:regression',sha256:'b'.repeat(64),result:'FAIL'}};
assert.equal(run({...base,admissions:[],invalidations:[regression]}).invalidated.size,1);
for(const x of [
 {...base,invalidations:[regression]},
 {...base,admissions:[],invalidations:[regression,regression]},
 {...base,admissions:[],invalidations:[{...regression,regressionSource:'e'.repeat(40)}]},
 {...base,admissions:[],invalidations:[{...regression,priorAdmittedSource:'e'.repeat(40)}]},
 {...base,admissions:[],invalidations:[{...regression,regressionEvidence:{...regression.regressionEvidence,result:'PASS'}}]},
 {...base,admissions:[],invalidations:[{...regression,scenarioId:'PAY01'}]}
])assert.throws(()=>run(x));
console.log('IPS_INDIVIDUAL_ADMISSION_FIXTURE_PASS: 4 positive and 21 fail-closed cases; no actual scenario admitted');
