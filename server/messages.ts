import { Router } from 'express';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { db } from './db';
import { HttpError, membership } from './service';
import { messageInclude, serializeMessage } from './message-data';
import { removeStoredFile } from './storage';
import {encryptBody,encryptedEncoding} from './message-crypto';

export function createMessageRouter(io:Server) {
  const router=Router();
  for(const action of ['edit','delete'] as const)router.post(`/messages/:id/${action}`,async(req,res)=>{
    const id=z.coerce.number().int().positive().parse(req.params.id),userId=res.locals.session.userId;
    const body=action==='edit'?z.object({body:z.string().trim().max(4000)}).strict().parse(req.body).body:'';
    const result=await db.$transaction(async tx=>{
      const old=await tx.message.findUnique({where:{id},include:{attachment:true}});
      if(!old)throw new HttpError(404,'Сообщение не найдено');
      if(old.senderId!==userId)throw new HttpError(403,'Можно менять только свои сообщения');
      await membership(userId,old.conversationId);
      if(old.deletedAt&&action==='edit')throw new HttpError(409,'Сообщение уже удалено');
      if(action==='edit'&&!body&&!old.attachmentId)throw new HttpError(400,'Сообщение не может быть пустым');
      const message=await tx.message.update({where:{id},data:action==='edit'?{body:encryptBody(body,old),bodyEncoding:encryptedEncoding,editedAt:new Date()}:{body:encryptBody('',old),bodyEncoding:encryptedEncoding,deletedAt:old.deletedAt||new Date()},include:messageInclude});
      if(action==='delete'&&old.attachmentId)await tx.attachment.delete({where:{id:old.attachmentId}});
      return {message:serializeMessage(message),storageKey:action==='delete'?old.attachment?.storageKey:null};
    });
    if(result.storageKey)await removeStoredFile(result.storageKey);
    const members=await db.conversationMember.findMany({where:{conversationId:result.message.conversationId}});
    io.to(members.map(m=>`user:${m.userId}`)).emit('message:update',result.message);
    res.json(result.message);
  });
  return router;
}
