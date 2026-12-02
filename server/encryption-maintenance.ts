import {db} from './db';
import {prepareMessageKey,encryptBody,decryptBody,encryptedEncoding} from './message-crypto';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function encryptedDatabaseBackup(){
  const folder=resolve(process.env.MESSAGE_BACKUP_DIR||'private/backups');await mkdir(folder,{recursive:true});
  const id=`before-message-encryption-${Date.now()}`,temp=resolve(folder,id+'.tmp.db'),target=resolve(folder,id+'.db.enc.json');
  try{
    await db.$executeRawUnsafe('VACUUM INTO ?',temp);
    const bytes=await readFile(temp),context={conversationId:'database-backup',senderId:'maintenance',clientMessageId:id,format:'base64-sqlite'};
    const backup={...context,bodyEncoding:encryptedEncoding,body:encryptBody(bytes.toString('base64'),context),size:bytes.length};
    // Verify the backup before removing its temporary SQLite snapshot.
    if(!Buffer.from(decryptBody(backup),'base64').equals(bytes))throw new Error('Backup verification failed');
    await writeFile(target,JSON.stringify(backup)+'\n',{flag:'wx',mode:0o600});
    return target;
  }finally{await unlink(temp).catch(error=>{if(error.code!=='ENOENT')throw error;});}
}

// Transactional conversion: no schema SQL embeds a key or plaintext message.
export async function encryptExistingMessages(){
  const encrypted=await db.message.count({where:{bodyEncoding:{not:'plain'}}});
  prepareMessageKey(encrypted===0);
  // Verify ALL existing ciphertext before accepting a key or writing anything.
  let after=0;
  for(;;){
    const batch=await db.message.findMany({where:{id:{gt:after},bodyEncoding:{not:'plain'}},orderBy:{id:'asc'},take:200});
    if(!batch.length)break;
    for(const message of batch)decryptBody(message);
    after=batch[batch.length-1].id;
  }
  const remaining=await db.message.count({where:{bodyEncoding:'plain'}});
  if(!remaining)return 0;
  await encryptedDatabaseBackup();
  await db.$queryRawUnsafe('PRAGMA secure_delete = ON');
  const converted=await db.$transaction(async tx=>{
    const messages=await tx.message.findMany({where:{bodyEncoding:'plain'}});
    for(const message of messages){
      await tx.message.update({where:{id:message.id},data:{body:encryptBody(message.deletedAt?'':message.body,message),bodyEncoding:encryptedEncoding}});
    }
    return messages.length;
  },{timeout:120000});
  // Remove obsolete page copies in this SQLite file. Old backups remain separate.
  await db.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
  await db.$executeRawUnsafe('VACUUM');
  return converted;
}
