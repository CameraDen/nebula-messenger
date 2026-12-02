import {useEffect,useState} from 'react';
import type {Socket} from 'socket.io-client';
import {api} from './api';
import {Dialog,time} from './components';
import {FormattedText} from './FormattedText';
import type {Message,User} from './types';
type Saved=Message&{sender:User;conversation:{id:string;type:string;title:string|null}};
export function SavedMessages({socket,onClose,onOpen}:{socket:Socket;onClose:()=>void;onOpen:(id:string)=>void}){
  const [items,setItems]=useState<Saved[]>([]),[cursor,setCursor]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function load(older=false){
    setBusy(true);setError('');
    try{const data=await api<{items:Saved[];nextCursor:number|null}>(`/bookmarks${older&&cursor?`?cursor=${cursor}`:''}`);setItems(old=>older?[...old,...data.items.filter(item=>!old.some(x=>x.id===item.id))]:data.items);setCursor(data.nextCursor);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  useEffect(()=>{const refresh=()=>void load();void load();socket.on('bookmark:update',refresh).on('message:update',refresh);return()=>{socket.off('bookmark:update',refresh).off('message:update',refresh);};},[]);
  async function remove(id:number){try{await api(`/messages/${id}/bookmark`,{saved:false});setItems(old=>old.filter(item=>item.id!==id));}catch(e){setError((e as Error).message);}}
  return <Dialog title="Избранные сообщения" onClose={onClose}><div className="settings-body saved-messages">
    <p className="muted">Ваш личный список. Другие участники не видят, какие сообщения вы сохранили. Сначала показаны более новые сообщения.</p>
    {items.map(item=><article className="settings-section" key={item.id}><h4>{item.conversation.title||'Личный диалог'} · {item.sender.displayName}</h4><small className="muted">{time(item.createdAt)}</small><div className="message-body"><FormattedText body={item.body} format={item.format}/></div>{item.attachment&&<a href={`/api/attachments/${item.attachment.id}`} download>{item.attachment.originalName}</a>}<div className="security-buttons"><button type="button" className="ghost-btn" onClick={()=>onOpen(item.conversationId)}>Открыть чат</button><button type="button" className="ghost-btn" onClick={()=>void remove(item.id)}>Убрать из избранного</button></div></article>)}
    {!busy&&!items.length&&<p>Пока нет сохранённых сообщений. Нажмите «В избранное» под сообщением в чате.</p>}
    {error&&<p className="error" role="alert">{error}</p>}{busy&&<p role="status">Загрузка…</p>}
    {cursor&&<button type="button" className="ghost-btn" disabled={busy} onClick={()=>void load(true)}>Загрузить ещё</button>}
  </div></Dialog>;
}
