import type { Message } from './types';

// A delayed HTTP history response must not undo a newer socket update.
export function mergeMessages(messages:Message[]) {
  const result=new Map<number,Message>();
  const version=(message:Message)=>Math.max(...[message.createdAt,message.editedAt,message.deletedAt].filter(Boolean).map(value=>Date.parse(value!)));
  for(const message of messages){
    const previous=result.get(message.id);
    if(previous?.deletedAt&&!message.deletedAt)continue;
    if(previous&&version(previous)>version(message))continue;
    result.set(message.id,message);
  }
  return [...result.values()].sort((a,b)=>a.id-b.id);
}
