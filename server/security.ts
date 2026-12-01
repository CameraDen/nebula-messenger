import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Server } from 'socket.io';
import { db } from './db';
import { cookieHeader,passwordSchema } from './auth';
import { HttpError } from './service';

export function createSecurityRouter(io:Server) {
  const router=Router();
  const passwordLimit=rateLimit({windowMs:15*60000,limit:5,keyGenerator:(_req,res)=>res.locals.session.userId,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Слишком много попыток смены пароля. Повторите через 15 минут.'}});
  const revokeLimit=rateLimit({windowMs:60000,limit:10,keyGenerator:(_req,res)=>res.locals.session.userId,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Повторите через минуту.'}});
  router.get('/auth/sessions',async(_req,res)=>{
    const current=res.locals.session;
    const count=await db.session.count({where:{userId:current.userId,expiresAt:{gt:new Date()}}});
    res.setHeader('Cache-Control','no-store');
    res.json({count,currentExpiresAt:current.expiresAt});
  });
  router.post('/auth/sessions/revoke-others',revokeLimit,async(_req,res)=>{
    const current=res.locals.session;
    const others=await db.$transaction(async tx=>{
      const sessions=await tx.session.findMany({where:{userId:current.userId,tokenHash:{not:current.tokenHash}},select:{tokenHash:true}});
      await tx.session.deleteMany({where:{userId:current.userId,tokenHash:{in:sessions.map(s=>s.tokenHash)}}});
      return sessions;
    });
    for(const session of others){
      io.to(`session:${session.tokenHash}`).emit('auth:revoked',{reason:'other-sessions-ended'});
      io.in(`session:${session.tokenHash}`).disconnectSockets(true);
    }
    res.json({revoked:others.length});
  });
  router.post('/auth/password',passwordLimit,async(req,res)=>{
    const data=z.object({currentPassword:passwordSchema,newPassword:passwordSchema}).strict().parse(req.body);
    const current=res.locals.session;
    const before=await db.user.findUniqueOrThrow({where:{id:current.userId},select:{passwordHash:true}});
    if(!await bcrypt.compare(data.currentPassword,before.passwordHash))throw new HttpError(400,'Текущий пароль неверен');
    if(data.currentPassword===data.newPassword)throw new HttpError(400,'Новый пароль должен отличаться от текущего');
    const passwordHash=await bcrypt.hash(data.newPassword,12);
    await db.$transaction(async tx=>{
      const valid=await tx.session.findFirst({where:{tokenHash:current.tokenHash,expiresAt:{gt:new Date()}}});
      if(!valid)throw new HttpError(401,'Сессия истекла');
      const updated=await tx.user.updateMany({where:{id:current.userId,passwordHash:before.passwordHash},data:{passwordHash}});
      if(!updated.count)throw new HttpError(409,'Пароль уже изменён. Войдите снова');
      await tx.session.deleteMany({where:{userId:current.userId}});
    });
    res.setHeader('Set-Cookie',cookieHeader('',0));
    io.to(`user:${current.userId}`).emit('auth:revoked',{reason:'password-changed'});
    io.in(`user:${current.userId}`).disconnectSockets(true);
    res.json({ok:true});
  });
  return router;
}
