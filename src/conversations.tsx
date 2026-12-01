import {Avatar} from './components';
import type {Conversation} from './types';
export function conversationName(chat:Conversation,userId:string){return chat.type==='group'?chat.title||'Группа':chat.members.find(m=>m.userId!==userId)?.user.displayName||'Диалог';}
export function ConversationAvatar({chat,userId,online=false}:{chat:Conversation;userId:string;online?:boolean}){
  const peer=chat.members.find(m=>m.userId!==userId)?.user;
  return chat.type==='group'?<div className="avatar group-avatar" aria-label="Групповой чат">👥</div>:peer?<Avatar user={peer} online={online}/>:null;
}
