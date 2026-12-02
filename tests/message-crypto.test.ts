import {afterEach,beforeEach,it,expect} from 'vitest';
import {mkdtempSync,mkdirSync,unlinkSync,rmdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {encryptBody,decryptBody,prepareMessageKey,encryptedEncoding} from '../server/message-crypto';
const context={conversationId:'chat',senderId:'alice',clientMessageId:'request-1',format:'markdown'};
let previous:string|undefined,folder:string;
beforeEach(()=>{mkdirSync('artifacts',{recursive:true});folder=mkdtempSync(resolve('artifacts','crypto-unit-'));previous=process.env.MESSAGE_KEY_FILE;process.env.MESSAGE_KEY_FILE=resolve(folder,'key.json');prepareMessageKey(true);});
afterEach(()=>{unlinkSync(resolve(folder,'key.json'));rmdirSync(folder);if(previous===undefined)delete process.env.MESSAGE_KEY_FILE;else process.env.MESSAGE_KEY_FILE=previous;});
it('encrypts Unicode and empty text with independent random nonces',()=>{
  for(const body of ['Привет 🍌 **важно**','']){
    const first=encryptBody(body,context),second=encryptBody(body,context);
    expect(first).not.toBe(second);expect(first).toMatch(/^enc:v1:/);
    expect(decryptBody({...context,body:first,bodyEncoding:encryptedEncoding})).toBe(body);
  }
});
it('rejects altered ciphertext, wrong context and wrong key',()=>{
  const body=encryptBody('private message',context),stored={...context,body,bodyEncoding:encryptedEncoding};
  expect(()=>decryptBody({...stored,conversationId:'other-chat'})).toThrow();
  expect(()=>decryptBody({...stored,format:'plain'})).toThrow();
  const parts=body.split(':');parts[5]=Buffer.from('tampered').toString('base64');
  expect(()=>decryptBody({...stored,body:parts.join(':')})).toThrow();
  writeFileSync(process.env.MESSAGE_KEY_FILE!,JSON.stringify({version:1,key:'00'.repeat(32)}));
  expect(()=>decryptBody(stored)).toThrow('Wrong message encryption key');
});
it('does not silently replace a lost key and rejects unknown encodings',()=>{
  const original=readFileSync(process.env.MESSAGE_KEY_FILE!);unlinkSync(process.env.MESSAGE_KEY_FILE!);
  expect(()=>prepareMessageKey(false)).toThrow('missing');
  writeFileSync(process.env.MESSAGE_KEY_FILE!,original);
  expect(()=>decryptBody({...context,body:'test',bodyEncoding:'unknown'})).toThrow('Unsupported');
});
