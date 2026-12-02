import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { api, ApiError, uploadFile } from './api';
import { emit } from './realtime';
import { createMessageId } from './message-id';
import { Dialog } from './components';
import type { Attachment, Message } from './types';
import type { UserSettings } from '../shared/settings';
import { gifCatalog } from '../shared/gifs';

type Payload={conversationId:string;body:string;format:'markdown';clientMessageId:string;attachmentId?:string};
const emojis=['😀','😂','❤️','👍','🎉','🔥','👋','🙏','😊','🤔','✅','🚀','🍌'];
export const fileSize=(size:number)=>size>=1024*1024?`${(size/1024/1024).toFixed(1)} МБ`:`${Math.max(1,Math.ceil(size/1024))} КБ`;

export function ChatComposer({conversationId,socket,connected,settings,onSent,onError}:{conversationId:string;socket:Socket;connected:boolean;settings:UserSettings;onSent:(message:Message)=>void;onError:(error:unknown)=>void}) {
  const [draft,setDraft]=useState(''),[attachment,setAttachment]=useState<Attachment|null>(null);
  const [uploading,setUploading]=useState(false),[progress,setProgress]=useState(0),[sending,setSending]=useState(false);
  const [failed,setFailed]=useState<Payload|null>(null),[error,setError]=useState(''),[gifOpen,setGifOpen]=useState(false),[emojiOpen,setEmojiOpen]=useState(false);
  const input=useRef<HTMLInputElement>(null),gifInput=useRef<HTMLInputElement>(null),textarea=useRef<HTMLTextAreaElement>(null);
  const controller=useRef<AbortController|null>(null),active=useRef(true),lastTyped=useRef(0),pending=useRef<{file:Attachment|null;sending:boolean}>({file:null,sending:false});
  pending.current={file:attachment,sending};
  useEffect(()=>{
    active.current=true;
    return ()=>{
      active.current=false;controller.current?.abort();
      const state=pending.current;
      if(state.file&&!state.sending)void api(`/attachments/${state.file.id}/discard`,{}).catch(()=>{});
    };
  },[]);
  const busy=uploading||sending||!!failed;
  function report(error:unknown){if(error instanceof ApiError&&error.status===401)onError(error);if(active.current)setError((error as Error).message);}
  async function discard() {
    if(!attachment)return;
    try{await api(`/attachments/${attachment.id}/discard`,{});setAttachment(null);setError('');}catch(error){report(error);}
  }
  async function upload(file:File,gif=false) {
    setGifOpen(false);setError('');
    if(!file.size||file.size>20*1024*1024){setError('Выберите непустой файл до 20 МБ');return;}
    if(attachment||busy)return;
    setUploading(true);setProgress(0);controller.current=new AbortController();
    try{
      const result=await uploadFile<Attachment>(`/conversations/${conversationId}/attachments${gif?'?kind=gif':''}`,file,controller.current.signal,setProgress);
      if(active.current)setAttachment(result);
      else void api(`/attachments/${result.id}/discard`,{}).catch(()=>{});
    }catch(error){if((error as Error).name!=='AbortError')report(error);}
    finally{if(active.current)setUploading(false);}
  }
  async function chooseGif(item:typeof gifCatalog[number]) {
    try{
      const response=await fetch(item.url);
      if(!response.ok)throw new Error('Не удалось открыть GIF');
      await upload(new File([await response.blob()],`${item.id}.gif`,{type:'image/gif'}),true);
    }catch(error){report(error);}
  }
  async function send(retry=false) {
    if(!connected||sending||uploading)return;
    const payload=retry?failed:{conversationId,body:draft.trim(),format:'markdown' as const,clientMessageId:createMessageId(),...(attachment?{attachmentId:attachment.id}:{})};
    if(!payload||(!payload.body&&!payload.attachmentId))return;
    setSending(true);setError('');pending.current.sending=true;
    try{
      const result=await emit<Message>(socket,'message:send',payload);
      pending.current.file=null;
      if(active.current){setDraft('');setAttachment(null);setFailed(null);onSent(result);socket.emit('typing:stop',{conversationId});textarea.current?.focus();}
    }catch(error){if(active.current)setFailed(payload);report(error);}
    finally{pending.current.sending=false;if(active.current)setSending(false);}
  }
  function change(value:string) {
    setDraft(value);
    if(connected&&Date.now()-lastTyped.current>1500){lastTyped.current=Date.now();socket.emit('typing:start',{conversationId});}
    if(!value)socket.emit('typing:stop',{conversationId});
  }
  function insertEmoji(emoji:string) {
    const field=textarea.current,start=field?.selectionStart??draft.length,end=field?.selectionEnd??draft.length;
    const value=draft.slice(0,start)+emoji+draft.slice(end);
    if(value.length>4000)return;
    change(value);setEmojiOpen(false);requestAnimationFrame(()=>{field?.focus();field?.setSelectionRange(start+emoji.length,start+emoji.length);});
  }
  function format(marker:string){
    const field=textarea.current,start=field?.selectionStart??draft.length,end=field?.selectionEnd??draft.length;
    const selected=draft.slice(start,end)||'текст';
    const value=draft.slice(0,start)+marker+selected+marker+draft.slice(end);
    if(value.length>4000)return;
    change(value);requestAnimationFrame(()=>{field?.focus();field?.setSelectionRange(start+marker.length,start+marker.length+selected.length);});
  }
  return <form className="composer" onSubmit={event=>{event.preventDefault();void send();}}>
    {error&&<div className="notice error" role="alert">{error}</div>}
    {failed&&<div className="notice error">Сообщение не подтверждено. Повтор не создаст дубликат.<button type="button" className="ghost-btn" disabled={sending||!connected} onClick={()=>void send(true)}>Повторить отправку</button></div>}
    {uploading&&<div className="upload-progress" role="status">{progress===100?'Обрабатываем файл…':`Загрузка: ${progress}%`}<progress max={100} value={progress}/><button type="button" className="ghost-btn" onClick={()=>controller.current?.abort()}>Отменить загрузку</button></div>}
    {attachment&&<div className="pending-file"><span>📎 {attachment.originalName} · {fileSize(attachment.size)}</span><button type="button" className="ghost-btn" aria-label="Убрать вложение" disabled={busy} onClick={()=>void discard()}>×</button></div>}
    <div className="composer-tools" aria-label="Вложения и эмодзи">
      <input ref={input} type="file" aria-label="Прикрепить файл" hidden onChange={event=>{const f=event.target.files?.[0];event.target.value='';if(f)void upload(f);}}/>
      <input ref={gifInput} type="file" accept="image/gif" aria-label="Загрузить GIF" hidden onChange={event=>{const f=event.target.files?.[0];event.target.value='';if(f)void upload(f,true);}}/>
      <button type="button" className="ghost-btn" disabled={busy||!!attachment||!connected} onClick={()=>input.current?.click()}>📎 Файл</button>
      <button type="button" className="ghost-btn" disabled={busy||!!attachment||!connected} onClick={()=>setGifOpen(true)}>GIF</button>
      <button type="button" className="ghost-btn" aria-label="Выбрать эмодзи" aria-expanded={emojiOpen} disabled={busy} onClick={()=>setEmojiOpen(!emojiOpen)}>☺</button>
      <small className="muted">До 20 МБ</small>
    </div>
    {emojiOpen&&<div className="emoji-picker" aria-label="Эмодзи">{emojis.map(emoji=><button type="button" key={emoji} aria-label={`Вставить ${emoji}`} onClick={()=>insertEmoji(emoji)}>{emoji}</button>)}</div>}
    <div className="format-tools" role="group" aria-label="Форматирование сообщения">{[['**','Жирный','B'],['*','Курсив','I'],['__','Подчёркнутый','U'],['~~','Зачёркнутый','S'],['`','Код','</>']].map(([marker,label,caption])=><button type="button" className="ghost-btn" key={label} aria-label={label} title={label} disabled={busy} onMouseDown={e=>e.preventDefault()} onClick={()=>format(marker)}>{caption}</button>)}<small className="muted">Выделите текст или введите разметку</small></div>
    <div className="composer-inner"><textarea ref={textarea} aria-label="Сообщение" maxLength={4000} value={draft} disabled={sending||!!failed} onChange={event=>change(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&(event.ctrlKey||event.metaKey||(settings.enterToSend&&!event.shiftKey))){event.preventDefault();void send();}}} placeholder={attachment?'Добавьте подпись…':'Напишите сообщение…'}/><button className="primary-btn send-btn" disabled={(!draft.trim()&&!attachment)||busy||!connected}>{sending?'Отправка…':'Отправить'}</button></div>
    <div className="sub">{settings.enterToSend?'Enter — отправить · Shift + Enter — новая строка':'Enter — новая строка · Ctrl + Enter — отправить'}</div>
    {gifOpen&&<Dialog title="Выбрать GIF" onClose={()=>setGifOpen(false)}><div className="settings-body"><p className="muted">Анимации Nebula доступны без внешних сервисов. Можно также загрузить свою GIF.</p><div className="gif-grid">{gifCatalog.map(item=><button type="button" key={item.id} className="gif-choice" onClick={()=>void chooseGif(item)}><img src={item.url} alt=""/><span>{item.title}</span></button>)}</div><button type="button" className="primary-btn" onClick={()=>{setGifOpen(false);gifInput.current?.click();}}>Загрузить свою GIF</button></div></Dialog>}
  </form>;
}
