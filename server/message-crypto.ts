import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';

export const encryptedEncoding='aes-256-gcm-v1';
type Context={conversationId:string;senderId:string;clientMessageId:string;format:string};
const aad=(context:Context)=>Buffer.from(JSON.stringify(['nebula-message-v1',context.conversationId,context.senderId,context.clientMessageId,context.format]));
export const messageKeyPath=()=>resolve(process.env.MESSAGE_KEY_FILE||'private/keys/message-key.json');
function readKey(){
  const data=JSON.parse(readFileSync(messageKeyPath(),'utf8'));
  if(data.version!==1||typeof data.key!=='string'||!/^[a-f0-9]{64}$/.test(data.key))throw new Error('Invalid message encryption key file');
  return Buffer.from(data.key,'hex');
}
export function prepareMessageKey(allowCreate:boolean){
  const path=messageKeyPath();
  if(!existsSync(path)){
    if(!allowCreate)throw new Error('Message encryption key is missing. Restore the original key; a replacement cannot decrypt existing messages.');
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,JSON.stringify({version:1,key:randomBytes(32).toString('hex')})+'\n',{flag:'wx',mode:0o600});
  }
  readKey();
}
export function encryptBody(body:string,context:Context){
  const key=readKey(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv,{authTagLength:16});
  cipher.setAAD(aad(context));
  const ciphertext=Buffer.concat([cipher.update(body,'utf8'),cipher.final()]);
  const keyId=createHash('sha256').update(key).digest('hex').slice(0,16);
  return ['enc','v1',keyId,iv.toString('base64'),cipher.getAuthTag().toString('base64'),ciphertext.toString('base64')].join(':');
}
export function decryptBody(stored:{body:string;bodyEncoding:string}&Context){
  if(stored.bodyEncoding==='plain')return stored.body;
  if(stored.bodyEncoding!==encryptedEncoding)throw new Error('Unsupported message encoding');
  const parts=stored.body.split(':');
  if(parts.length!==6||parts[0]!=='enc'||parts[1]!=='v1')throw new Error('Invalid encrypted message');
  const key=readKey();
  if(parts[2]!==createHash('sha256').update(key).digest('hex').slice(0,16))throw new Error('Wrong message encryption key');
  const iv=Buffer.from(parts[3],'base64'),tag=Buffer.from(parts[4],'base64');
  if(iv.length!==12||tag.length!==16)throw new Error('Invalid encrypted message header');
  const decipher=createDecipheriv('aes-256-gcm',key,iv,{authTagLength:16});
  decipher.setAAD(aad(stored));decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(parts[5],'base64')),decipher.final()]).toString('utf8');
}
