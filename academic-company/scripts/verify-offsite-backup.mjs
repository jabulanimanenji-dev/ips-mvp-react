// Exercises the actual offsite backup runner, crypto and storage-verification logic
// with disposable fake dump/S3 commands. CI only; no real provider credentials.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {inspectBackup} from './backup-readiness.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ips-offsite-ci-'));
const bin=path.join(dir,'bin');
fs.mkdirSync(bin,{recursive:true,mode:0o700});
const receipts=path.join(fs.realpathSync(dir),'receipts');
fs.mkdirSync(receipts,{mode:0o700});
const source='a'.repeat(40);
const before=new Date(Date.now()-60000).toISOString();
const fakeDump=String.raw`#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' 'TEST_ONLY_ACADEMIC_MONGO_ARCHIVE_NOT_REAL_DATA'
for i in $(seq 1 40); do printf 'encryption-test-content-%s\n' "$i"; done
`;
const fakeAws=String.raw`#!/usr/bin/env bash
set -euo pipefail
[ "$1" = s3api ] || exit 41
op="$2"; shift 2
case "$op" in
  get-bucket-versioning) printf '%s\n' "$FAKE_VERSIONING" ;;
  get-public-access-block) printf '%s\n' "$FAKE_PUBLIC_FLAGS" ;;
  put-object)
    src=''
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --body) src="$2"; shift 2 ;;
        --bucket|--key|--server-side-encryption|--metadata) shift 2 ;;
        --no-cli-pager) shift ;;
        *) exit 42 ;;
      esac
    done
    cp "$src" "$FAKE_OBJECT"
    ;;
  head-object)
    query=''
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --query) query="$2"; shift 2 ;;
        --bucket|--key|--output) shift 2 ;;
        *) exit 43 ;;
      esac
    done
    case "$query" in
      Metadata.sha256) sha256sum "$FAKE_OBJECT" | cut -d' ' -f1 ;;
      ContentLength) wc -c < "$FAKE_OBJECT" | tr -d ' ' ;;
      *) exit 44 ;;
    esac
    ;;
  get-object)
    dest=''
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --bucket|--key) shift 2 ;;
        --no-cli-pager) shift ;;
        *) dest="$1"; shift ;;
      esac
    done
    cp "$FAKE_OBJECT" "$dest"
    if [ "$FAKE_TAMPER" = 'yes' ]; then
      printf 'T' | dd of="$dest" bs=1 seek=71 conv=notrunc status=none
    fi
    ;;
  *) exit 45 ;;
esac
`;
fs.writeFileSync(path.join(bin,'mongodump'),fakeDump,{mode:0o700});
fs.writeFileSync(path.join(bin,'aws'),fakeAws,{mode:0o700});
const key=crypto.randomBytes(32).toString('hex');
const env={...process.env,PATH:bin+':'+process.env.PATH,
 MONGODB_URI:'mongodb://synthetic-nonexistent.example.invalid/ips_academic_services_2026',
 IPS_BACKUP_AES256_KEY:key,IPS_BACKUP_S3_BUCKET:'ips-private-ci-tests',
 IPS_BACKUP_S3_PREFIX:'ips/academic',IPS_ACADEMIC_SOURCE_COMMIT:source,IPS_BACKUP_RECEIPT_DIR:receipts,
 AWS_REGION:'eu-central-1',FAKE_VERSIONING:'Enabled',
 FAKE_PUBLIC_FLAGS:'True True True True',FAKE_TAMPER:'no',
 FAKE_OBJECT:path.join(dir,'offsite-object.aesgcm')};
const cwd=path.dirname(new URL(import.meta.url).pathname);
const run=(changes={})=>spawnSync('bash',['scripts/backup-offsite.sh'],{
 cwd:path.resolve(cwd,'..'),env:{...env,...changes},
 encoding:'utf8',maxBuffer:1024*1024});
let checks=0,readiness=0;
const checkCli=(dir,threshold,sha)=>spawnSync(process.execPath,['scripts/backup-readiness.mjs','check',dir,threshold,sha],
 {cwd:path.resolve(cwd,'..'),encoding:'utf8'});
try{
 const beforeWrite=checkCli(receipts,before,source);
 assert.equal(beforeWrite.status,1);assert.match(beforeWrite.stdout,/IPS_BACKUP_ALERT.*NO_VERIFIED_RECEIPT/);readiness++;
 let r=run({MONGODB_URI:''});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Empty required backup configuration/);checks++;
 assert.ok(!fs.existsSync(env.FAKE_OBJECT));checks++;
 r=run({FAKE_VERSIONING:'Suspended'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/versioning Enabled/);checks++;
 r=run({FAKE_PUBLIC_FLAGS:'True True False True'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/block all public access/);checks++;
 r=run({IPS_BACKUP_AES256_KEY:'not-a-secret'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Invalid AES-256 key/);checks++;
 r=run({IPS_BACKUP_S3_PREFIX:'../not-allowed'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Invalid object prefix/);checks++;
 r=run();
 assert.equal(r.status,0,'Valid backup should complete: '+r.stderr);
 assert.match(r.stdout,/IPS_OFFSITE_BACKUP_VERIFIED source=aaaaaaaa/);checks++;
 const saved=fs.readFileSync(env.FAKE_OBJECT);
 assert.ok(saved.length>100);
 assert.ok(saved.subarray(0,30).toString().includes('IPS-ACADEMIC-AES256GCM'));checks++;
 assert.ok(!saved.includes(Buffer.from('TEST_ONLY_ACADEMIC_MONGO_ARCHIVE_NOT_REAL_DATA')));checks++;
 const current=await inspectBackup(receipts,before,source);
 assert.equal(current.status,'verified');readiness++;
 assert.equal(current.receipt.sha256,crypto.createHash('sha256').update(saved).digest('hex'));readiness++;
 assert.equal(current.receipt.bytes,saved.length);readiness++;
 assert.equal(checkCli(receipts,before,source).status,0);readiness++;
 const started=Date.parse(current.receipt.capturedAt),completed=Date.parse(current.receipt.verifiedAt);
 const stale=await inspectBackup(receipts,new Date(started+1).toISOString(),source,completed+9000);
 assert.equal(stale.reason,'BACKUP_MISSED_EXPECTED_CAPTURE');readiness++;
 assert.equal((await inspectBackup(receipts,before,'c'.repeat(40))).reason,'SOURCE_MISMATCH');readiness++;
 assert.equal((await inspectBackup(receipts,before,source,started-1)).reason,'RECEIPT_TIME_IN_FUTURE');readiness++;

 r=run({FAKE_TAMPER:'yes'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Offsite ciphertext did not survive/);checks++;
 assert.ok(!r.stderr.includes(env.MONGODB_URI));checks++;
 // A failed read-back never publishes a fresh receipt or masks a missed backup.
 const names=fs.readdirSync(receipts).filter(n=>n.endsWith('.json'));
 assert.equal(names.length,1);readiness++;
 const file=path.join(receipts,names[0]);
 assert.equal(fs.statSync(file).mode&0o077,0);readiness++;
 fs.chmodSync(file,0o644);
 assert.equal((await inspectBackup(receipts,before,source)).reason,'LATEST_RECEIPT_INVALID');readiness++;
 fs.chmodSync(file,0o400);
 const duplicate=path.join(receipts,names[0].replace(/^verified-\d{17}/,'verified-99991231235959000'));
 fs.symlinkSync(file,duplicate);
 assert.equal((await inspectBackup(receipts,before,source)).reason,'LATEST_RECEIPT_INVALID');readiness++;
 fs.unlinkSync(duplicate);
 fs.chmodSync(file,0o600);
 fs.writeFileSync(file,JSON.stringify({...current.receipt,extraUntrustedField:true}));
 assert.equal((await inspectBackup(receipts,before,source)).reason,'LATEST_RECEIPT_INVALID');readiness++;
 fs.chmodSync(receipts,0o755);
 assert.equal((await inspectBackup(receipts,before,source)).reason,'UNTRUSTED_RECEIPT_DIRECTORY');readiness++;
 console.log('IPS_BACKUP_READINESS_MONITOR_GREEN '+readiness+' explicit-policy private receipts; alerts on missing, stale, future, wrong-source and unsafe evidence');

 console.log('IPS_OFFSITE_BACKUP_RUNNER_GREEN '+checks+' synthetic provider checks');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
