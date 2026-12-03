// Independent acceptance decisions, separate from constructor CI coverage.
import assert from 'node:assert/strict';
import {createHash,createPublicKey,verify} from 'node:crypto';
const sha40=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const sha256=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(s)&&Number.isFinite(Date.parse(s));
export const registerDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
const requiredKinds={
 isolated_case_and_negative_test:['database','browser','negative','owner_inspection'],
 service_specific:['database','browser','negative','owner_inspection'],
 real_provider_required:['provider','privacy','retry','owner_inspection'],
 continuity_policy_and_drill:['procedure','drill','owner_inspection']
};
// Only the independent supervisor controls the trust anchor and signed envelope.
// This function verifies the decision; it does not pretend to inspect remote artifacts.
export function verifyAdmissions({rows,registerSha256,targetCommit,envelope,publicKey,isAncestor}){
 assert.ok(sha40(targetCommit)&&sha256(registerSha256),'Exact target source and register digest required');
 assert.ok(envelope&&nonempty(envelope.payload)&&nonempty(envelope.signature),'Signed supervisor envelope required');
 const key=createPublicKey(publicKey);
 assert.equal(key.asymmetricKeyType,'ed25519','Independent Ed25519 verification key required');
 assert.ok(verify(null,Buffer.from(envelope.payload,'utf8'),key,Buffer.from(envelope.signature,'base64')),'Invalid supervisor signature');
 const p=JSON.parse(envelope.payload);
 assert.equal(p.version,1);assert.equal(p.targetCommit,targetCommit);assert.equal(p.registerSha256,registerSha256);
 assert.ok(nonempty(p.reviewer)&&date(p.reviewedAt),'Supervisor identity and date required');
 assert.ok(Array.isArray(p.admissions),'Admissions must be individually enumerated');
 const admitted=new Map();
 for(const a of p.admissions){
  const row=rows.get(a.scenarioId),kinds=row&&requiredKinds[row.klass];
  assert.ok(row&&kinds&&!a.scenarioId.startsWith('PAY'),'Unknown or deferred scenario');
  assert.ok(!admitted.has(a.scenarioId),'Duplicate scenario admission: '+a.scenarioId);
  assert.ok(sha40(a.evidenceSource)&&nonempty(a.environment)&&nonempty(a.role)&&nonempty(a.caseState)&&
   nonempty(a.authorizedBehavior)&&nonempty(a.forbiddenBehavior),'Missing source-bound case semantics: '+a.scenarioId);
  assert.ok(nonempty(a.prerequisites),'Missing reviewed scenario prerequisites: '+a.scenarioId);
  if(a.evidenceSource!==targetCommit){
   assert.ok(typeof isAncestor==='function'&&isAncestor(a.evidenceSource,targetCommit),'Evidence source is not a verified ancestor: '+a.scenarioId);
   assert.ok(nonempty(a.carryForwardReason),'Earlier evidence requires reviewed source-impact justification: '+a.scenarioId);
  }
  assert.ok(Array.isArray(a.evidence)&&a.evidence.length>0,'Missing evidence: '+a.scenarioId);
  const observed=new Set();
  for(const e of a.evidence){
   assert.ok(nonempty(e.kind)&&nonempty(e.reference)&&sha256(e.sha256)&&e.result==='PASS','Invalid or failing evidence: '+a.scenarioId);
   observed.add(e.kind);
  }
  for(const kind of kinds)assert.ok(observed.has(kind),'Missing '+kind+' witness: '+a.scenarioId);
  admitted.set(a.scenarioId,a);
 }
 const invalidated=new Map();
 const invalidations=p.invalidations??[];
 assert.ok(Array.isArray(invalidations),'Invalidations must be individually enumerated');
 for(const a of invalidations){
  assert.ok(rows.has(a.scenarioId)&&!a.scenarioId.startsWith('PAY'),'Unknown or deferred regression scenario');
  assert.ok(!admitted.has(a.scenarioId)&&!invalidated.has(a.scenarioId),'Conflicting or duplicate regression decision: '+a.scenarioId);
  assert.ok(sha40(a.priorAdmittedSource)&&a.priorAdmittedSource!==targetCommit&&typeof isAncestor==='function'&&
   isAncestor(a.priorAdmittedSource,targetCommit),'Prior admitted source must be a verified ancestor');
  assert.ok(nonempty(a.priorDecisionReference)&&sha256(a.priorDecisionSha256)&&a.regressionSource===targetCommit&&
   nonempty(a.reason)&&nonempty(a.regressionEvidence?.reference)&&sha256(a.regressionEvidence?.sha256)&&a.regressionEvidence.result==='FAIL',
   'Prior independent decision and exact-source failing regression evidence required');
  invalidated.set(a.scenarioId,a);
 }
 return {admitted,invalidated,reviewer:p.reviewer,reviewedAt:p.reviewedAt,targetCommit};
}
