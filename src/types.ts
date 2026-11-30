export type User={id:string;email:string;displayName:string;bio:string;avatarUrl:string|null};
export type Attachment={id:string;originalName:string;mimeType:string;kind:'file'|'image'|'gif';size:number};
export type Message={id:number;conversationId:string;senderId:string;body:string;createdAt:string;clientMessageId:string;attachment:Attachment|null;editedAt:string|null;deletedAt:string|null};
export type Conversation={id:string;updatedAt:string;members:{user:User;userId:string}[];messages:Message[]};
export type Page={messages:Message[];nextCursor:number|null};
