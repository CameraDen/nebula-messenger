export const attachmentSelect = {id:true, originalName:true, mimeType:true, kind:true, size:true} as const;
export const messageInclude = {attachment:{select:attachmentSelect}} as const;

export function serializeMessage<T extends {deletedAt:Date|null;body:string}>(message:T) {
  return message.deletedAt ? {...message,body:'',attachment:null} : message;
}
