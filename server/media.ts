import { randomUUID } from 'node:crypto';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import sharp from 'sharp';
import type { Server } from 'socket.io';
import { db, publicUser } from './db';
import { idSchema, membership, HttpError } from './service';
import { attachmentSelect } from './message-data';
import { broadcastProfile } from './account';
import { storeFile, storagePath, removeStoredFile } from './storage';

const MAX_FILE=20*1024*1024, MAX_AVATAR=5*1024*1024, QUOTA=200*1024*1024;
const imageTypes:Record<string,string>={jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp'};

async function imageInfo(bytes:Buffer) {
  try {
    const meta=await sharp(bytes,{limitInputPixels:20_000_000}).metadata();
    if(!meta.format||!imageTypes[meta.format]||!meta.width||!meta.height||meta.width*meta.height>20_000_000||meta.width*meta.height*(meta.pages||1)>100_000_000)return null;
    return {mimeType:imageTypes[meta.format],kind:meta.format==='gif'?'gif':'image'};
  }catch{return null;}
}
function bytesOf(value:unknown,max:number) {
  if(!Buffer.isBuffer(value)||!value.length)throw new HttpError(400,'Выберите непустой файл');
  if(value.length>max)throw new HttpError(413,'Файл превышает допустимый размер');
  return value;
}
async function pruneStaged(userId:string) {
  const old=await db.attachment.findMany({where:{ownerId:userId,message:null,createdAt:{lt:new Date(Date.now()-86400000)}},take:100});
  for(const file of old){
    const removed=await db.attachment.deleteMany({where:{id:file.id,message:null}});
    if(removed.count)await removeStoredFile(file.storageKey);
  }
}
export function createMediaRouter(io:Server) {
  const router=Router();
  const limit=rateLimit({windowMs:600000,limit:30,keyGenerator:(_req,res)=>res.locals.session.userId,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Лимит загрузок. Повторите через 10 минут.'}});
  router.post('/conversations/:id/attachments',limit,express.raw({type:'application/octet-stream',limit:MAX_FILE}),async(req,res)=>{
    const userId=res.locals.session.userId,conversationId=idSchema.parse(req.params.id);
    await membership(userId,conversationId);
    const bytes=bytesOf(req.body,MAX_FILE);
    let originalName:string;
    try{originalName=decodeURIComponent(req.header('x-file-name')||'file').split(/[\\/]/).pop()!.replace(/[\x00-\x1f\x7f]/g,'').trim();}catch{throw new HttpError(400,'Некорректное имя файла');}
    if(!originalName||originalName.length>180)throw new HttpError(400,'Имя файла должно содержать от 1 до 180 символов');
    const info=await imageInfo(bytes);
    if(req.query.kind==='gif'&&info?.kind!=='gif')throw new HttpError(400,'Выберите настоящий GIF-файл');
    await pruneStaged(userId);
    const storageKey=await storeFile(bytes);
    try {
      const attachment=await db.$transaction(async tx=>{
        const usage=await tx.attachment.aggregate({where:{ownerId:userId},_sum:{size:true},_count:true});
        if((usage._sum.size||0)+bytes.length>QUOTA||usage._count>=1000)throw new HttpError(413,'Лимит хранения аккаунта: 200 МБ или 1000 файлов');
        return tx.attachment.create({data:{ownerId:userId,conversationId,originalName,storageKey,size:bytes.length,...(info||{mimeType:'application/octet-stream',kind:'file'})},select:attachmentSelect});
      });
      res.status(201).json(attachment);
    }catch(error){await removeStoredFile(storageKey);throw error;}
  });
  router.get('/attachments/:id',async(req,res)=>{
    const file=await db.attachment.findUnique({where:{id:idSchema.parse(req.params.id)},include:{message:{select:{deletedAt:true}}}});
    if(!file)throw new HttpError(404,'Файл не найден');
    await membership(res.locals.session.userId,file.conversationId);
    if(file.message?.deletedAt||(!file.message&&file.ownerId!==res.locals.session.userId))throw new HttpError(404,'Файл недоступен');
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
    if(req.query.preview==='1'&&file.kind!=='file')res.type(file.mimeType);
    else res.attachment(file.originalName).type('application/octet-stream');
    res.sendFile(storagePath(file.storageKey),error=>{if(error&&!res.headersSent)res.status(404).json({error:'Файл отсутствует в хранилище'});});
  });
  router.post('/attachments/:id/discard',async(req,res)=>{
    const file=await db.attachment.findUnique({where:{id:idSchema.parse(req.params.id)}});
    if(!file||file.ownerId!==res.locals.session.userId)throw new HttpError(404,'Файл не найден');
    const removed=await db.attachment.deleteMany({where:{id:file.id,ownerId:res.locals.session.userId,message:null}});
    if(!removed.count)throw new HttpError(409,'Отправленный файл нельзя убрать из черновика');
    await removeStoredFile(file.storageKey);res.json({ok:true});
  });
  router.post('/profile/avatar',limit,express.raw({type:'application/octet-stream',limit:MAX_AVATAR}),async(req,res)=>{
    const bytes=bytesOf(req.body,MAX_AVATAR);
    if(!await imageInfo(bytes))throw new HttpError(400,'Аватар: JPEG, PNG, WebP или GIF до 5 МБ и 20 мегапикселей');
    let image:Buffer;
    try{image=await sharp(bytes,{limitInputPixels:20_000_000}).rotate().resize(256,256,{fit:'cover'}).webp({quality:85}).toBuffer();}
    catch{throw new HttpError(400,'Изображение повреждено');}
    const userId=res.locals.session.userId,previous=await db.user.findUniqueOrThrow({where:{id:userId}});
    const avatarKey=await storeFile(image,true);
    const user=await db.user.update({where:{id:userId},data:{avatarKey,avatarUrl:`/api/avatars/${userId}?v=${randomUUID()}`},select:publicUser})
      .catch(async error=>{await removeStoredFile(avatarKey);throw error;});
    if(previous.avatarKey)await removeStoredFile(previous.avatarKey).catch(()=>console.warn('Old avatar cleanup failed'));
    await broadcastProfile(io,user);res.json(user);
  });
  router.post('/profile/avatar/remove',async(_req,res)=>{
    const userId=res.locals.session.userId,previous=await db.user.findUniqueOrThrow({where:{id:userId}});
    const user=await db.user.update({where:{id:userId},data:{avatarKey:null,avatarUrl:null},select:publicUser});
    await broadcastProfile(io,user);
    if(previous.avatarKey)await removeStoredFile(previous.avatarKey);
    res.json(user);
  });
  router.get('/avatars/:id',async(req,res)=>{
    const user=await db.user.findUnique({where:{id:idSchema.parse(req.params.id)},select:{avatarKey:true}});
    if(!user?.avatarKey)throw new HttpError(404,'Аватар не найден');
    res.type('image/webp').setHeader('Cache-Control','private, no-store');
    res.sendFile(storagePath(user.avatarKey),error=>{if(error&&!res.headersSent)res.status(404).end();});
  });
  return router;
}
