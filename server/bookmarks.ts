import {Router} from 'express';
import type {Server} from 'socket.io';
import {z} from 'zod';
import {db,publicUser} from './db';
import {HttpError,idSchema,membership} from './service';
import {messageInclude,serializeMessage} from './message-data';

export function createBookmarkRouter(io:Server){
  const router=Router();
  router.get('/bookmarks/ids',async(req,res)=>{
    const conversationId=idSchema.parse(req.query.conversationId),userId=res.locals.session.userId;
    await membership(userId,conversationId);
    res.json((await db.messageBookmark.findMany({where:{userId,message:{conversationId,deletedAt:null}},select:{messageId:true}})).map(item=>item.messageId));
  });
  router.get('/bookmarks',async(req,res)=>{
    const userId=res.locals.session.userId,cursor=req.query.cursor===undefined?undefined:z.coerce.number().int().positive().parse(req.query.cursor);
    const records=await db.messageBookmark.findMany({where:{userId,...(cursor?{messageId:{lt:cursor}}:{}),message:{deletedAt:null,conversation:{members:{some:{userId}}}}},orderBy:{messageId:'desc'},take:31,include:{message:{include:{...messageInclude,sender:{select:publicUser},conversation:{select:{id:true,title:true,type:true}}}}}});
    const page=records.slice(0,30);
    res.json({items:page.map(item=>serializeMessage(item.message)),nextCursor:records.length>30?page[page.length-1].messageId:null});
  });
  router.post('/messages/:id/bookmark',async(req,res)=>{
    const messageId=z.coerce.number().int().positive().parse(req.params.id),userId=res.locals.session.userId;
    const {saved}=z.object({saved:z.boolean()}).strict().parse(req.body);
    const message=await db.message.findUnique({where:{id:messageId}});
    if(!message)throw new HttpError(404,'Сообщение не найдено');
    await membership(userId,message.conversationId);
    if(saved&&message.deletedAt)throw new HttpError(409,'Сообщение удалено');
    if(saved)await db.messageBookmark.upsert({where:{userId_messageId:{userId,messageId}},create:{userId,messageId},update:{}});
    else await db.messageBookmark.deleteMany({where:{userId,messageId}});
    io.to(`user:${userId}`).emit('bookmark:update',{messageId,saved});
    res.json({messageId,saved});
  });
  return router;
}
