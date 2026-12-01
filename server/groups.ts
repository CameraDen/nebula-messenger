import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Server } from 'socket.io';
import { db,publicUser } from './db';
import { HttpError,idSchema } from './service';

export function createGroupRouter(io:Server){
  const router=Router();
  const limit=rateLimit({windowMs:60000,limit:10,keyGenerator:(_req,res)=>res.locals.session.userId,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Слишком много новых групп. Повторите через минуту.'}});
  router.post('/conversations/group',limit,async(req,res)=>{
    const data=z.object({title:z.string().trim().min(1).max(80),memberIds:z.array(idSchema).min(2).max(19)}).strict().parse(req.body);
    const me:string=res.locals.session.userId;
    if(new Set(data.memberIds).size!==data.memberIds.length||data.memberIds.includes(me))throw new HttpError(400,'Выберите разных участников, кроме себя');
    const group=await db.$transaction(async tx=>{
      if(await tx.user.count({where:{id:{in:data.memberIds}}})!==data.memberIds.length)throw new HttpError(404,'Участник не найден');
      return tx.conversation.create({data:{type:'group',title:data.title,directKey:`group:${randomUUID()}`,members:{create:[me,...data.memberIds].map(userId=>({userId}))}},include:{members:{include:{user:{select:publicUser}}},messages:true}});
    });
    for(const member of group.members)io.to(`user:${member.userId}`).emit('conversation:update');
    res.status(201).json(group);
  });
  return router;
}
