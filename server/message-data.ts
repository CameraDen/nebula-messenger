export const attachmentSelect = {id:true, originalName:true, mimeType:true, kind:true, size:true} as const;
import {decryptBody} from './message-crypto';
export const messageInclude = {attachment:{select:attachmentSelect}} as const;

export function serializeMessage<T extends {deletedAt:Date|null;body:string;bodyEncoding:string;conversationId:string;senderId:string;clientMessageId:string;format:string}>(message:T) {
  const {bodyEncoding,...publicMessage}=message;
  return {...publicMessage,body:message.deletedAt?'':decryptBody(message),...(message.deletedAt?{attachment:null}:{})};
}
