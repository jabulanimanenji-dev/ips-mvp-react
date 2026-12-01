import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {assertTelegramUniquenessPreflight} from '../src/migration-preflight.mjs';
// This script deliberately uses only its own disposable local database.
const uri='mongodb://127.0.0.1:27017/ips_academic_migration_fixture';
const conn=await mongoose.createConnection(uri,{serverSelectionTimeoutMS:5000}).asPromise();
const rows=conn.db.collection('telegram_preflight_fixture_'+Date.now());
try{
 await rows.insertMany([{id:'fixture-a',telegramChatId:123456},{id:'fixture-b',telegramChatId:654321},{id:'fixture-c'},{id:'fixture-d',telegramChatId:null}]);
 await assertTelegramUniquenessPreflight(rows);
 await rows.insertOne({id:'fixture-conflict',telegramChatId:123456});
 const before=await rows.find().sort({id:1}).toArray();
 await assert.rejects(assertTelegramUniquenessPreflight(rows),/Historic Telegram destination ownership conflict/);
 assert.deepEqual(await rows.find().sort({id:1}).toArray(),before);
 await rows.deleteOne({id:'fixture-conflict'});
 await assertTelegramUniquenessPreflight(rows);
 console.log('IPS_MIGRATION_PREFLIGHT_GREEN clean, duplicate, non-destructive failure, reviewed fixture reconciliation');
}finally{await rows.drop().catch(()=>{});await conn.close()}
