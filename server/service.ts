import { z } from 'zod';
import { db } from './db';
import { messageInclude, serializeMessage } from './message-data';
import {encryptBody,decryptBody,encryptedEncoding} from './message-crypto';
export class HttpError extends Error { constructor(public status:number,message:string){super(message);} }
export const idSchema = z.string().min(1).max(100);
export const messageSchema = z.object({conversationId:idSchema,body:z.string().trim().max(4000),format:z.enum(['plain','markdown']).default('plain'),clientMessageId:z.string().uuid(),attachmentId:idSchema.optional()}).strict().refine(data=>!!data.body||!!data.attachmentId);
export async function membership(userId:string,conversationId:string) {
  const member = await db.conversationMember.findUnique({where:{conversationId_userId:{conversationId,userId}}});
  if(!member) throw new HttpError(403,'Нет доступа к диалогу');
}
export async function saveMessage(userId:string,input:unknown) {
  const data = messageSchema.parse(input);
  await membership(userId,data.conversationId);
  return db.$transaction(async tx => {
    const existing = await tx.message.findUnique({where:{senderId_clientMessageId:{senderId:userId,clientMessageId:data.clientMessageId}},include:messageInclude});
    if(existing) {
      if(existing.conversationId!==data.conversationId) throw new HttpError(409,'Идентификатор уже использован');
      if(existing.deletedAt)return serializeMessage(existing);
      if(decryptBody(existing)!==data.body||existing.format!==data.format||existing.attachmentId!==(data.attachmentId||null))throw new HttpError(409,'Идентификатор уже использован');
      return serializeMessage(existing);
    }
    if(data.attachmentId){
      const file=await tx.attachment.findUnique({where:{id:data.attachmentId},include:{message:true}});
      if(!file||file.ownerId!==userId||file.conversationId!==data.conversationId)throw new HttpError(403,'Нет доступа к вложению');
      if(file.message)throw new HttpError(409,'Этот файл уже отправлен');
    }
    const message = await tx.message.create({data:{...data,senderId:userId,body:encryptBody(data.body,{...data,senderId:userId}),bodyEncoding:encryptedEncoding},include:messageInclude});
    await tx.conversation.update({where:{id:data.conversationId},data:{updatedAt:message.createdAt}});
    return serializeMessage(message);
  });
}
