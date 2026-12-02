import { useState } from 'react';
import { api } from './api';
import { Avatar, time } from './components';
import { fileSize } from './ChatComposer';
import type { Message, User } from './types';
import { FormattedText } from './FormattedText';

export function messagePreview(message:Message|undefined) {
  if(!message)return 'Пока нет сообщений';
  if(message.deletedAt)return 'Сообщение удалено';
  return message.body|| (message.attachment?`${message.attachment.kind==='gif'?'GIF':'📎'} ${message.attachment.originalName}`:'Сообщение');
}
export function MessageItem({message,own,peer,showAuthor=false,saved=false,onBookmark,onUpdated,onMediaLoaded}:{message:Message;own:boolean;peer:User;showAuthor?:boolean;saved?:boolean;onBookmark?:(id:number,saved:boolean)=>void;onUpdated:(message:Message)=>void;onMediaLoaded:()=>void}) {
  const [editing,setEditing]=useState(false),[value,setValue]=useState(message.body),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save() {
    setBusy(true);setError('');
    try{onUpdated(await api<Message>(`/messages/${message.id}/edit`,{body:value}));setEditing(false);}
    catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }
  async function remove() {
    if(!window.confirm('Удалить сообщение у всех участников?'))return;
    setBusy(true);setError('');
    try{onUpdated(await api<Message>(`/messages/${message.id}/delete`,{}));}
    catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }
  async function bookmark(){
    setBusy(true);setError('');
    try{await api(`/messages/${message.id}/bookmark`,{saved:!saved});onBookmark?.(message.id,!saved);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <div className={`message ${own?'sent':''}`}>
    {!own&&<Avatar user={peer}/>}
    <div className="bubble">
      {showAuthor&&<div className="message-author">{peer.displayName}</div>}
      {message.deletedAt?<div className="message-deleted">Сообщение удалено</div>:<>
        {message.attachment&&<div className="message-attachment">
          {message.attachment.kind!=='file'&&<a href={`/api/attachments/${message.attachment.id}`} download><img className="attachment-preview" src={`/api/attachments/${message.attachment.id}?preview=1`} alt={message.attachment.originalName} onLoad={onMediaLoaded}/></a>}
          <a className="attachment-download" href={`/api/attachments/${message.attachment.id}`} download><span>↓ {message.attachment.originalName}</span><small>{message.attachment.kind==='gif'?'GIF · ':''}{fileSize(message.attachment.size)} · Скачать</small></a>
        </div>}
        {editing?<div className="message-edit"><textarea aria-label="Изменённое сообщение" maxLength={4000} value={value} disabled={busy} onChange={event=>setValue(event.target.value)}/>{message.format==='markdown'&&<small className="muted">**жирный** · *курсив* · __подчёркнутый__ · ~~зачёркнутый~~ · `код`</small>}<div><button type="button" className="ghost-btn" disabled={busy||(!value.trim()&&!message.attachment)} onClick={()=>void save()}>Сохранить</button><button type="button" className="ghost-btn" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button></div></div>:message.body&&<div className="message-body"><FormattedText body={message.body} format={message.format}/></div>}
        {own&&!editing&&<div className="message-actions"><button type="button" disabled={busy} onClick={()=>{setValue(message.body);setEditing(true);}}>Изменить</button><button type="button" disabled={busy} onClick={()=>void remove()}>Удалить</button></div>}
        {!editing&&<div className="message-actions"><button type="button" disabled={busy} aria-pressed={saved} onClick={()=>void bookmark()}>{saved?'★ В избранном':'☆ В избранное'}</button></div>}
      </>}
      {error&&<div className="error" role="alert">{error}</div>}
      <div className="time" title="Сохранено на сервере">{message.editedAt&&!message.deletedAt?'изменено · ':''}{time(message.createdAt)}</div>
    </div>
  </div>;
}
