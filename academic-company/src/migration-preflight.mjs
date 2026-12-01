// Non-destructive startup preflight. Conflicting historic records require reviewed reconciliation.
// Never log account identifiers, chat destinations, or values of duplicate keys.
export async function assertTelegramUniquenessPreflight(accounts){
 const conflicts=await accounts.aggregate([
  {$match:{telegramChatId:{$type:'number'}}},
  {$group:{_id:'$telegramChatId',count:{$sum:1}}},
  {$match:{count:{$gt:1}}},
  {$limit:1},
  {$project:{_id:0,count:1}}
 ]).toArray();
 if(conflicts.length)throw Error('Historic Telegram destination ownership conflict: deployment stopped for reviewed reconciliation.');
}
