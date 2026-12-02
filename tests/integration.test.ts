import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { io as client, type Socket } from 'socket.io-client';
import { createApp } from '../server/app';
import { db } from '../server/db';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import bcrypt from 'bcryptjs';
import { newSession } from '../server/auth';
import {encryptExistingMessages} from '../server/encryption-maintenance';
import {decryptBody,encryptedEncoding} from '../server/message-crypto';
import { readFile,readdir,writeFile } from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:5173';
const app=createApp(origin);let base='';const sockets:Socket[]=[];const ids:string[]=[];
async function request(path:string,body?:unknown,cookie?:string,source=origin){
  const response=await fetch(base+'/api'+path,{method:body===undefined?'GET':'POST',headers:{Origin:source,...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||''};
}
async function register(name:string){const result=await request('/auth/register',{email:`${randomUUID()}@example.com`,displayName:name,password:'safe-password-123'});ids.push(result.data.id);return result;}
async function socket(cookie:string){const s=client(base,{extraHeaders:{Cookie:cookie,Origin:origin},transports:['websocket'],forceNew:true});sockets.push(s);await new Promise<void>((resolve,reject)=>{s.once('connect',()=>resolve());s.once('connect_error',reject);});return s;}
function ack(s:Socket,event:string,data:unknown):Promise<any>{return new Promise((resolve,reject)=>s.timeout(3000).emit(event,data,(error:Error|null,result:unknown)=>error?reject(error):resolve(result)));}
function once(s:Socket,event:string):Promise<any>{return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error(`Timeout ${event}`)),4000);s.once(event,data=>{clearTimeout(timer);resolve(data);});});}
async function upload(path:string,bytes:Buffer,name:string,cookie?:string,source=origin){
  const response=await fetch(base+'/api'+path,{method:'POST',headers:{Origin:source,'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(name),...(cookie?{Cookie:cookie}:{})},body:new Uint8Array(bytes)});
  return {status:response.status,data:await response.json()};
}
beforeAll(async()=>{await new Promise<void>(resolve=>app.http.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${(app.http.address() as {port:number}).port}`;});
afterAll(async()=>{for(const s of sockets)s.disconnect();await new Promise<void>(resolve=>app.io.close(()=>resolve()));await db.conversation.deleteMany({where:{members:{some:{userId:{in:ids}}}}});await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect();});
describe('real multi-user messenger',()=>{
  it('encrypts old and new SQL rows while keeping private bookmarks isolated and readable',async()=>{
    const fixtures=[];
    const passwordHash=await bcrypt.hash('encryption-password-123',12);
    for(let i=0;i<3;i++){
      const user=await db.user.create({data:{email:`${randomUUID()}@example.com`,displayName:`Encryption ${i}`,passwordHash}});
      ids.push(user.id);fixtures.push({user,cookie:(await newSession(user.id,passwordHash)).split(';')[0]});
    }
    const [a,b,c]=fixtures;
    const chat=(await request('/conversations',{userId:b.user.id},a.cookie)).data;
    const legacy=await db.message.create({data:{conversationId:chat.id,senderId:a.user.id,body:'Старая история 🍌',clientMessageId:randomUUID()}});
    expect(await encryptExistingMessages()).toBeGreaterThanOrEqual(1);
    const backupRoot=process.env.MESSAGE_BACKUP_DIR!;
    const backupName=(await readdir(backupRoot)).find(name=>name.endsWith('.db.enc.json'))!;
    const backup=JSON.parse(await readFile(resolve(backupRoot,backupName),'utf8'));
    const restored=resolve(backupRoot,'restored-test.db');
    execFileSync(process.execPath,['--import','tsx','scripts/restore-encrypted-backup.ts',resolve(backupRoot,backupName),restored]);
    expect(await readFile(restored)).toEqual(Buffer.from(decryptBody(backup),'base64'));
    const converted=await db.message.findUniqueOrThrow({where:{id:legacy.id}});
    expect(converted.bodyEncoding).toBe(encryptedEncoding);expect(converted.body).not.toContain('Старая');expect(decryptBody(converted)).toBe(legacy.body);
    expect(await encryptExistingMessages()).toBe(0);
    const sa=await socket(a.cookie),sb=await socket(b.cookie),delivered=once(sb,'message:new');
    const payload={conversationId:chat.id,senderId:a.user.id,body:'Секрет 🍌',clientMessageId:randomUUID()};
    const {senderId:ignored,...input}=payload;
    const sent=await ack(sa,'message:send',input);expect(sent.ok).toBe(true);expect((await delivered).body).toBe(payload.body);
    const rows=await db.$queryRaw<{body:string;bodyEncoding:string}[]>`SELECT body, bodyEncoding FROM Message WHERE id = ${sent.data.id}`;
    expect(rows[0].body).toMatch(/^enc:v1:/);expect(rows[0].body).not.toContain('Секрет');expect(sent.data.bodyEncoding).toBeUndefined();
    await writeFile('artifacts/encryption-proof.json',JSON.stringify({checkedAt:new Date().toISOString(),sql:'SELECT body, bodyEncoding FROM Message WHERE id = ?',stored:rows[0],authorizedResponse:sent.data.body,keyPublished:false,legacyRoundTrip:true,backupRestore:true},null,2));
    const id=sent.data.id;
    expect((await request(`/messages/${id}/bookmark`,{saved:true},c.cookie)).status).toBe(403);
    expect((await request(`/messages/${id}/bookmark`,{saved:true},a.cookie)).status).toBe(200);
    expect((await request(`/messages/${id}/bookmark`,{saved:true},a.cookie)).status).toBe(200);
    expect((await request('/bookmarks',undefined,b.cookie)).data.items).toHaveLength(0);
    expect((await request(`/bookmarks/ids?conversationId=${chat.id}`,undefined,a.cookie)).data).toEqual([id]);
    expect((await request('/bookmarks',undefined,a.cookie)).data.items[0].body).toBe(payload.body);
    await request(`/messages/${id}/edit`,{body:'Новый секрет'},a.cookie);
    const edited=await db.message.findUniqueOrThrow({where:{id}});expect(decryptBody(edited)).toBe('Новый секрет');expect(edited.body).not.toContain('Новый');
    expect((await request('/bookmarks',undefined,a.cookie)).data.items[0].body).toBe('Новый секрет');
    await request(`/messages/${id}/delete`,{},a.cookie);expect((await request('/bookmarks',undefined,a.cookie)).data.items).toHaveLength(0);
    expect((await request(`/messages/${id}/bookmark`,{saved:true},a.cookie)).status).toBe(409);
    const deleted=await db.message.findUniqueOrThrow({where:{id}});expect(decryptBody(deleted)).toBe('');expect(deleted.bodyEncoding).toBe(encryptedEncoding);
  });
  it('creates a group, delivers formatted messages and files to all members and denies outsiders',async()=>{
    const fixtures=[];
    const passwordHash=await bcrypt.hash('group-password-123',12);
    for(let i=0;i<4;i++){
      const user=await db.user.create({data:{email:`${randomUUID()}@example.com`,displayName:`Group ${i}`,passwordHash}});
      ids.push(user.id);fixtures.push({user,cookie:(await newSession(user.id,passwordHash)).split(';')[0]});
    }
    const [a,b,c,outsider]=fixtures,body={title:'Команда',memberIds:[b.user.id,c.user.id]};
    expect((await request('/conversations/group',body)).status).toBe(401);
    expect((await request('/conversations/group',body,a.cookie,'https://evil.example')).status).toBe(403);
    for(const bad of [{...body,title:' '},{...body,memberIds:[b.user.id,b.user.id]},{...body,memberIds:[a.user.id,b.user.id]},{...body,memberIds:[b.user.id,'missing']}])expect((await request('/conversations/group',bad,a.cookie)).status).toBeGreaterThanOrEqual(400);
    const sa=await socket(a.cookie),sb=await socket(b.cookie),sc=await socket(c.cookie),so=await socket(outsider.cookie);
    const updates=[once(sa,'conversation:update'),once(sb,'conversation:update'),once(sc,'conversation:update')];
    const group=await request('/conversations/group',body,a.cookie);expect(group.status).toBe(201);await Promise.all(updates);
    const id=group.data.id;expect(group.data.type).toBe('group');expect(group.data.members).toHaveLength(3);
    expect((await request('/conversations',undefined,c.cookie)).data.some((x:any)=>x.id===id)).toBe(true);
    expect((await request('/conversations',undefined,outsider.cookie)).data).toEqual([]);
    expect((await request(`/conversations/${id}/messages`,undefined,outsider.cookie)).status).toBe(403);
    expect((await ack(so,'conversation:join',{conversationId:id})).ok).toBe(false);
    expect((await ack(so,'typing:start',{conversationId:id})).ok).toBe(false);
    const payload={conversationId:id,body:'**Важно** *курсив* <script>x</script>',format:'markdown',clientMessageId:randomUUID()};
    expect((await ack(so,'message:send',payload)).ok).toBe(false);
    const deliveries=[once(sa,'message:new'),once(sb,'message:new'),once(sc,'message:new')];
    const sent=await ack(sa,'message:send',payload);expect(sent.ok).toBe(true);
    for(const delivered of await Promise.all(deliveries))expect(delivered).toMatchObject({body:payload.body,format:'markdown',senderId:a.user.id});
    expect((await ack(sa,'message:send',payload)).data.id).toBe(sent.data.id);
    expect((await ack(sa,'message:send',{...payload,format:'plain'})).ok).toBe(false);
    expect((await ack(sa,'message:send',{...payload,format:'html',clientMessageId:randomUUID()})).ok).toBe(false);
    expect((await request(`/messages/${sent.data.id}/edit`,{body:'**Обновлено**'},b.cookie)).status).toBe(403);
    expect((await request(`/messages/${sent.data.id}/edit`,{body:'**Обновлено**'},a.cookie)).data.format).toBe('markdown');
    const file=await upload(`/conversations/${id}/attachments`,Buffer.from('group file'),'group.txt',b.cookie);
    expect(file.status).toBe(201);
    const attached=await ack(sb,'message:send',{conversationId:id,body:'',clientMessageId:randomUUID(),attachmentId:file.data.id});expect(attached.ok).toBe(true);
    expect((await fetch(base+`/api/attachments/${file.data.id}`,{headers:{Cookie:c.cookie}})).status).toBe(200);
    expect((await fetch(base+`/api/attachments/${file.data.id}`,{headers:{Cookie:outsider.cookie}})).status).toBe(403);
    const history=await request(`/conversations/${id}/messages`,undefined,c.cookie);expect(history.data.messages).toHaveLength(2);expect(history.data.messages[0].format).toBe('markdown');expect(history.data.messages[1].format).toBe('plain');
    const d1=await request('/conversations',{userId:b.user.id},a.cookie),d2=await request('/conversations',{userId:a.user.id},b.cookie);expect(d1.data.id).toBe(d2.data.id);expect(d1.data.type).toBe('direct');
  });
  it('revokes other logins without exposing tokens or ending the current session',async()=>{
    const a=await register('Sessions A'),b=await register('Sessions B');
    const other=await request('/auth/login',{email:a.data.email,password:'safe-password-123'});
    const sa=await socket(a.cookie),sb=await socket(other.cookie);
    const info=await request('/auth/sessions',undefined,a.cookie);
    expect(info.data.count).toBe(2);expect(Object.keys(info.data).sort()).toEqual(['count','currentExpiresAt']);
    expect((await request('/auth/sessions')).status).toBe(401);
    expect((await request('/auth/sessions/revoke-others',{},a.cookie,'https://evil.example')).status).toBe(403);
    const notice=once(sb,'auth:revoked'),disconnected=once(sb,'disconnect');
    expect((await request('/auth/sessions/revoke-others',{},a.cookie)).data.revoked).toBe(1);
    expect((await notice).reason).toBe('other-sessions-ended');await disconnected;
    expect(sa.connected).toBe(true);
    expect((await request('/auth/me',undefined,a.cookie)).status).toBe(200);
    expect((await request('/auth/me',undefined,other.cookie)).status).toBe(401);
    expect((await request('/auth/me',undefined,b.cookie)).status).toBe(200);
    expect((await request('/auth/sessions',undefined,a.cookie)).data.count).toBe(1);
  });
  it('changes the password, hashes it and revokes every old HTTP and socket session',async()=>{
    const a=await register('Password A');
    const old=await db.user.findUniqueOrThrow({where:{id:a.data.id}});
    const other=await request('/auth/login',{email:a.data.email,password:'safe-password-123'});
    const sa=await socket(a.cookie),sb=await socket(other.cookie);
    expect((await request('/auth/password',{currentPassword:'wrong-password',newPassword:'changed-password-456'},a.cookie)).status).toBe(400);
    expect((await request('/auth/password',{currentPassword:'safe-password-123',newPassword:'я'.repeat(40)},a.cookie)).status).toBe(400);
    expect((await request('/auth/password',{currentPassword:'я'.repeat(40),newPassword:'changed-password-456'},a.cookie)).status).toBe(400);
    expect((await request('/auth/password',{currentPassword:'safe-password-123',newPassword:'safe-password-123'},a.cookie)).status).toBe(400);
    expect((await request('/auth/password',{currentPassword:'safe-password-123',newPassword:'changed-password-456'},a.cookie,'https://evil.example')).status).toBe(403);
    const da=once(sa,'disconnect'),dbSocket=once(sb,'disconnect'),notice=once(sb,'auth:revoked');
    const result=await request('/auth/password',{currentPassword:'safe-password-123',newPassword:'changed-password-456'},a.cookie);
    expect(result.status).toBe(200);expect(result.cookie).toBe('nebula_session=');
    await da;await dbSocket;expect((await notice).reason).toBe('password-changed');
    expect((await request('/auth/me',undefined,a.cookie)).status).toBe(401);
    expect((await request('/auth/me',undefined,other.cookie)).status).toBe(401);
    const updated=await db.user.findUniqueOrThrow({where:{id:a.data.id}});
    expect(updated.passwordHash).not.toBe(old.passwordHash);expect(updated.passwordHash).not.toContain('changed-password');
    expect(await bcrypt.compare('changed-password-456',updated.passwordHash)).toBe(true);
    await expect(newSession(a.data.id,old.passwordHash)).rejects.toMatchObject({status:401});
    expect(await db.session.count({where:{userId:a.data.id}})).toBe(0);
    expect((await request('/auth/login',{email:a.data.email,password:'safe-password-123'})).status).toBe(401);
    expect((await request('/auth/login',{email:a.data.email,password:'changed-password-456'})).status).toBe(200);
  });
  it('limits password guessing while retaining the authenticated session',async()=>{
    const a=await register('Password limit');
    for(let i=0;i<5;i++)expect((await request('/auth/password',{currentPassword:'wrong-password',newPassword:'changed-password-456'},a.cookie)).status).toBe(400);
    expect((await request('/auth/password',{currentPassword:'wrong-password',newPassword:'changed-password-456'},a.cookie)).status).toBe(429);
    expect((await request('/auth/me',undefined,a.cookie)).status).toBe(200);
  });
  it('delivers private files and GIFs, rejects stolen attachments and persists metadata',async()=>{
    const a=await register('Files A'),b=await register('Files B'),c=await register('Files C');
    const chat=(await request('/conversations',{userId:b.data.id},a.cookie)).data;
    const bytes=Buffer.from('Документ для собеседника');
    const path=`/conversations/${chat.id}/attachments`;
    expect((await upload(path,bytes,'plan.txt')).status).toBe(401);
    expect((await upload(path,bytes,'plan.txt',c.cookie)).status).toBe(403);
    expect((await upload(path,bytes,'plan.txt',a.cookie,'https://evil.example')).status).toBe(403);
    const file=await upload(path,bytes,'план.txt',a.cookie);
    expect(file.status).toBe(201);expect(file.data.storageKey).toBeUndefined();
    const headers={Cookie:b.cookie};
    expect((await fetch(base+`/api/attachments/${file.data.id}`,{headers})).status).toBe(404);
    const sa=await socket(a.cookie),sb=await socket(b.cookie);
    expect((await ack(sb,'message:send',{conversationId:chat.id,body:'theft',attachmentId:file.data.id,clientMessageId:randomUUID()})).ok).toBe(false);
    const received=once(sb,'message:new'),payload={conversationId:chat.id,body:'',attachmentId:file.data.id,clientMessageId:randomUUID()};
    const sent=await ack(sa,'message:send',payload);
    expect(sent.ok).toBe(true);expect((await received).attachment.originalName).toBe('план.txt');
    expect((await ack(sa,'message:send',payload)).data.id).toBe(sent.data.id);
    expect((await request(`/attachments/${file.data.id}/discard`,{},a.cookie)).status).toBe(409);
    const download=await fetch(base+`/api/attachments/${file.data.id}`,{headers});
    expect(download.status).toBe(200);expect(Buffer.from(await download.arrayBuffer())).toEqual(bytes);
    expect(download.headers.get('content-disposition')).toContain('attachment');
    expect((await fetch(base+`/api/attachments/${file.data.id}`,{headers:{Cookie:c.cookie}})).status).toBe(403);
    expect((await fetch(base+`/api/attachments/${file.data.id}`)).status).toBe(401);
    const gif=await upload(path+'?kind=gif',await readFile('public/gifs/hello.gif'),'hello.gif',a.cookie);
    expect(gif.data.kind).toBe('gif');expect(gif.data.mimeType).toBe('image/gif');
    expect((await ack(sa,'message:send',{conversationId:chat.id,body:'GIF',attachmentId:gif.data.id,clientMessageId:randomUUID()})).ok).toBe(true);
    expect((await fetch(base+`/api/attachments/${gif.data.id}?preview=1`,{headers})).headers.get('content-type')).toContain('image/gif');
    const history=(await request(`/conversations/${chat.id}/messages`,undefined,b.cookie)).data;
    expect(history.messages.map((m:any)=>m.attachment?.id)).toEqual([file.data.id,gif.data.id]);
    expect((await upload(path+'?kind=gif',Buffer.from('<svg onload="alert(1)"/>'),'fake.gif',a.cookie)).status).toBe(400);
    const html=await upload(path,Buffer.from('<script>alert(1)</script>'),'report.html',a.cookie);
    expect(html.data.kind).toBe('file');
    await request(`/attachments/${html.data.id}/discard`,{},a.cookie);
    expect((await fetch(base+`/api/attachments/${html.data.id}`,{headers:{Cookie:a.cookie}})).status).toBe(404);
    expect((await upload(path,Buffer.alloc(0),'empty.txt',a.cookie)).status).toBe(400);
    expect((await upload(path,Buffer.alloc(20*1024*1024+1),'large.dat',a.cookie)).status).toBe(413);
    const other=(await request('/conversations',{userId:c.data.id},a.cookie)).data;
    expect((await ack(sa,'message:send',{conversationId:other.id,body:'wrong chat',attachmentId:file.data.id,clientMessageId:randomUUID()})).ok).toBe(false);
  },20000);
  it('validates, normalizes and synchronizes avatars without disclosing storage keys',async()=>{
    const a=await register('Avatar A'),b=await register('Avatar B');
    await request('/conversations',{userId:b.data.id},a.cookie);
    const sb=await socket(b.cookie),updated=once(sb,'profile:update');
    const png=await sharp({create:{width:20,height:30,channels:3,background:'#7c5cff'}}).png().toBuffer();
    const result=await upload('/profile/avatar',png,'avatar.png',a.cookie);
    expect(result.status).toBe(200);expect(result.data.avatarKey).toBeUndefined();
    expect((await updated).avatarUrl).toBe(result.data.avatarUrl);
    const image=await fetch(base+result.data.avatarUrl,{headers:{Cookie:b.cookie}});
    const meta=await sharp(Buffer.from(await image.arrayBuffer())).metadata();
    expect(meta.format).toBe('webp');expect(meta.width).toBe(256);expect(meta.height).toBe(256);
    expect((await fetch(base+result.data.avatarUrl)).status).toBe(401);
    expect((await upload('/profile/avatar',Buffer.from('<svg/>'),'bad.svg',a.cookie)).status).toBe(400);
    expect((await upload('/profile/avatar',Buffer.alloc(5*1024*1024+1),'big.png',a.cookie)).status).toBe(413);
    expect((await request('/profile/avatar/remove',{},a.cookie)).data.avatarUrl).toBeNull();
    expect((await fetch(base+result.data.avatarUrl,{headers:{Cookie:a.cookie}})).status).toBe(404);
    expect((await request('/auth/me',undefined,b.cookie)).data.avatarUrl).toBeNull();
  });
  it('allows only authors to edit and delete, emits tombstones and removes private files',async()=>{
    const a=await register('Editor A'),b=await register('Editor B');
    const chat=(await request('/conversations',{userId:b.data.id},a.cookie)).data;
    const sa=await socket(a.cookie),sb=await socket(b.cookie);
    const file=await upload(`/conversations/${chat.id}/attachments`,Buffer.from('private'),'secret.txt',a.cookie);
    const sent=await ack(sa,'message:send',{conversationId:chat.id,body:'Старый текст',attachmentId:file.data.id,clientMessageId:randomUUID()});
    const id=sent.data.id;
    expect((await request(`/messages/${id}/edit`,{body:'Взлом'},b.cookie)).status).toBe(403);
    expect((await request(`/messages/${id}/delete`,{},b.cookie)).status).toBe(403);
    const edited=once(sb,'message:update');
    expect((await request(`/messages/${id}/edit`,{body:'Новый текст'},a.cookie)).data.editedAt).toBeTruthy();
    expect((await edited).body).toBe('Новый текст');
    const deleted=once(sb,'message:update');await request(`/messages/${id}/delete`,{},a.cookie);
    expect((await deleted).attachment).toBeNull();
    expect((await request(`/messages/${id}/edit`,{body:'Вернуть'},a.cookie)).status).toBe(409);
    const history=(await request(`/conversations/${chat.id}/messages?after=0`,undefined,b.cookie)).data;
    expect(history.messages[0].deletedAt).toBeTruthy();expect(history.messages[0].body).toBe('');expect(history.messages[0].attachment).toBeNull();
    expect((await fetch(base+`/api/attachments/${file.data.id}`,{headers:{Cookie:a.cookie}})).status).toBe(404);
  });
  it('limits login attempts without throttling session checks',async()=>{
    const isolated=createApp(origin);
    await new Promise<void>(resolve=>isolated.http.listen(0,'127.0.0.1',resolve));
    const url=`http://127.0.0.1:${(isolated.http.address() as {port:number}).port}/api/auth`;
    try{
      for(let i=0;i<35;i++) expect((await fetch(url+'/me')).status).toBe(401);
      for(let i=0;i<30;i++) expect((await fetch(url+'/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})).status).toBe(400);
      expect((await fetch(url+'/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})).status).toBe(429);
      expect((await fetch(url+'/me')).status).toBe(401);
    }finally{await new Promise<void>(resolve=>isolated.io.close(()=>resolve()));}
  });
  it('persists account preferences, isolates ownership and synchronizes profiles',async()=>{
    const a=await register('Settings A'),b=await register('Settings B');
    expect((await request('/settings')).status).toBe(401);
    expect((await request('/profile',{displayName:'Bad',bio:''})).status).toBe(401);
    const defaults=(await request('/settings',undefined,a.cookie)).data;
    expect(defaults).toEqual({theme:'dark',compact:false,enterToSend:true,showPresence:true,fontSize:'medium'});
    await request('/conversations',{userId:b.data.id},a.cookie);
    const sa=await socket(a.cookie),sa2=await socket(a.cookie),sb=await socket(b.cookie);
    const sync=once(sa2,'settings:update');
    const values={theme:'light',compact:true,enterToSend:false,showPresence:false,fontSize:'large'};
    expect((await request('/settings',values,a.cookie)).data).toEqual(values);
    expect(await sync).toEqual(values);
    expect((await request('/settings',undefined,b.cookie)).data).toEqual(defaults);
    for(const bad of [{theme:'unknown'},{compact:'true'},{},{userId:b.data.id,theme:'ocean'},{fontSize:'huge'}]){
      expect((await request('/settings',bad,a.cookie)).status).toBe(400);
    }
    expect((await request('/settings',{theme:'ocean'},a.cookie,'https://evil.example')).status).toBe(403);
    expect((await request('/settings',{theme:'ocean'},a.cookie)).data).toEqual({...values,theme:'ocean'});
    expect((await db.userSettings.findUniqueOrThrow({where:{userId:a.data.id}})).compact).toBe(true);
    const ownUpdate=once(sa,'profile:update'),peerUpdate=once(sb,'profile:update');
    const updated=await request('/profile',{displayName:'  Новое имя  ',bio:'Пишу проект'},a.cookie);
    expect(updated.status).toBe(200);expect(updated.data.displayName).toBe('Новое имя');
    expect(updated.data.passwordHash).toBeUndefined();
    expect((await ownUpdate).bio).toBe('Пишу проект');expect((await peerUpdate).displayName).toBe('Новое имя');
    expect((await request('/auth/me',undefined,a.cookie)).data.bio).toBe('Пишу проект');
    for(const bad of [{displayName:' ',bio:''},{displayName:'A',bio:'x'.repeat(161)},{displayName:'A',bio:'',email:'other@example.com'}]){
      expect((await request('/profile',bad,a.cookie)).status).toBe(400);
    }
    await request('/auth/logout',{},a.cookie);
    const login=await request('/auth/login',{email:a.data.email,password:'safe-password-123'});
    expect((await request('/settings',undefined,login.cookie)).data.theme).toBe('ocean');
    expect((await request('/auth/me',undefined,b.cookie)).data.displayName).toBe('Settings B');
  });
  it('serves HTTP without forcing LAN assets to HTTPS',async()=>{
    const response=await fetch(base+'/');
    const policy=response.headers.get('content-security-policy')||'';
    expect(policy).toContain("script-src 'self'");
    expect(policy).not.toContain('upgrade-insecure-requests');
    expect(response.headers.get('strict-transport-security')).toBeNull();
  });
  it('keeps HTTPS upgrades and HSTS for an HTTPS deployment',async()=>{
    const secure=createApp('https://messenger.example');
    await new Promise<void>(resolve=>secure.http.listen(0,'127.0.0.1',resolve));
    try{
      const port=(secure.http.address() as {port:number}).port;
      const response=await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(response.headers.get('content-security-policy')).toContain('upgrade-insecure-requests');
      expect(response.headers.get('strict-transport-security')).toContain('max-age=');
    }finally{await new Promise<void>(resolve=>secure.io.close(()=>resolve()));}
  });
  it('authenticates, isolates chats, persists, paginates and delivers idempotently',async()=>{
    expect((await request('/conversations')).status).toBe(401);
    expect((await request('/auth/register',{email:'bad',password:'tiny'})).status).toBe(400);
    const a=await register('Alice'),b=await register('Bob'),c=await register('Carol');
    expect(a.status).toBe(201);expect(a.cookie).toContain('nebula_session=');
    expect((await request('/auth/me',undefined,a.cookie)).data.displayName).toBe('Alice');
    expect((await request('/auth/login',{email:a.data.email,password:'wrong-password'})).status).toBe(401);
    expect((await request('/auth/login',{email:a.data.email,password:'safe-password-123'})).status).toBe(200);
    expect((await request('/auth/logout',{},a.cookie,'https://evil.example')).status).toBe(403);
    expect((await request('/users?search=Bob',undefined,a.cookie)).data.some((p:any)=>p.id===b.data.id)).toBe(true);
    const chat=(await request('/conversations',{userId:b.data.id},a.cookie)).data;
    expect((await request('/conversations',{userId:a.data.id},b.cookie)).data.id).toBe(chat.id);
    const sa=await socket(a.cookie),sb=await socket(b.cookie),sc=await socket(c.cookie);
    expect((await ack(sb,'conversation:join',{conversationId:chat.id})).ok).toBe(true);
    expect((await request(`/conversations/${chat.id}/messages`,undefined,c.cookie)).status).toBe(403);
    expect((await ack(sc,'conversation:join',{conversationId:chat.id})).ok).toBe(false);
    expect((await ack(sc,'typing:start',{conversationId:chat.id})).ok).toBe(false);
    expect((await ack(sc,'message:send',{conversationId:chat.id,body:'intrusion',clientMessageId:randomUUID()})).ok).toBe(false);
    const payload={conversationId:chat.id,body:'Привет <script>alert(1)</script>',clientMessageId:randomUUID()};
    const received=once(sb,'message:new');const saved=await ack(sa,'message:send',payload);
    expect(saved.ok).toBe(true);expect((await received).id).toBe(saved.data.id);
    expect((await ack(sa,'message:send',payload)).data.id).toBe(saved.data.id);
    expect((await ack(sa,'message:send',{...payload,body:'changed'})).ok).toBe(false);
    expect((await ack(sa,'message:send',{...payload,body:' '.repeat(10),clientMessageId:randomUUID()})).ok).toBe(false);
    const typing=once(sb,'typing:update');await ack(sa,'typing:start',{conversationId:chat.id});expect((await typing).active).toBe(true);
    const stopped=once(sb,'typing:update');expect((await stopped).active).toBe(false);
    sb.disconnect();await ack(sa,'message:send',{conversationId:chat.id,body:'offline delivery',clientMessageId:randomUUID()});
    const history=(await request(`/conversations/${chat.id}/messages?limit=1`,undefined,b.cookie)).data;
    expect(history.messages).toHaveLength(1);expect(history.messages[0].body).toBe('offline delivery');expect(history.nextCursor).toBeTruthy();
    const older=(await request(`/conversations/${chat.id}/messages?cursor=${history.nextCursor}`,undefined,b.cookie)).data;
    expect(older.messages).toHaveLength(1);expect(older.messages[0].body).toBe(payload.body);
    expect((await request(`/conversations/${chat.id}/messages?limit=nope`,undefined,a.cookie)).status).toBe(400);
    const stored=await db.user.findUniqueOrThrow({where:{id:a.data.id}});expect(stored.passwordHash).not.toContain('safe-password');
    const disconnected=once(sa,'disconnect');await request('/auth/logout',{},a.cookie);await disconnected;
    expect((await request('/auth/me',undefined,a.cookie)).status).toBe(401);
  },20000);
  it('tracks presence across two independent tabs',async()=>{
    const a=await register('Presence A'),b=await register('Presence B');
    const chat=(await request('/conversations',{userId:b.data.id},a.cookie)).data;
    const sa=await socket(a.cookie),sb=await socket(b.cookie),sb2=await socket(b.cookie);
    expect((await ack(sa,'conversation:join',{conversationId:chat.id})).data.online).toContain(b.data.id);
    sb.disconnect();await new Promise(resolve=>setTimeout(resolve,80));
    expect((await ack(sa,'conversation:join',{conversationId:chat.id})).data.online).toContain(b.data.id);
    const gone=once(sa,'presence:update');sb2.disconnect();expect((await gone).online).toBe(false);
  });
  it('recovers more than one page after a long offline interval',async()=>{
    const a=await register('Recovery A'),b=await register('Recovery B');
    const chat=(await request('/conversations',{userId:b.data.id},a.cookie)).data;
    await db.message.createMany({data:Array.from({length:125},(_,index)=>({conversationId:chat.id,senderId:a.data.id,body:`message ${index}`,clientMessageId:randomUUID()}))});
    const first=(await request(`/conversations/${chat.id}/messages?after=0&limit=100`,undefined,b.cookie)).data;
    expect(first.messages).toHaveLength(100);expect(first.nextAfter).toBeTruthy();
    const second=(await request(`/conversations/${chat.id}/messages?after=${first.nextAfter}&limit=100`,undefined,b.cookie)).data;
    expect(second.messages).toHaveLength(25);expect(second.nextAfter).toBeNull();
    expect(new Set([...first.messages,...second.messages].map(m=>m.id)).size).toBe(125);
  });
});
