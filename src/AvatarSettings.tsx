import { useEffect, useRef, useState } from 'react';
import { api, uploadFile } from './api';
import type { User } from './types';

export function AvatarSettings({user,onSaved}:{user:User;onSaved:(user:User)=>void}) {
  const input=useRef<HTMLInputElement>(null),controller=useRef<AbortController|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[progress,setProgress]=useState(0);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function upload(file:File) {
    setError('');
    if(!file.size||file.size>5*1024*1024){setError('Выберите изображение до 5 МБ');return;}
    setBusy(true);setProgress(0);controller.current=new AbortController();
    try{onSaved(await uploadFile<User>('/profile/avatar',file,controller.current.signal,setProgress));}
    catch(error){if((error as Error).name!=='AbortError')setError((error as Error).message);}finally{setBusy(false);}
  }
  async function remove() {
    setBusy(true);setError('');
    try{onSaved(await api<User>('/profile/avatar/remove',{}));}catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }
  return <div className="avatar-settings">
    <input ref={input} hidden type="file" aria-label="Загрузить аватар" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void upload(file);}}/>
    <div className="avatar-buttons"><button type="button" className="ghost-btn" disabled={busy} onClick={()=>input.current?.click()}>Загрузить аватар</button>{user.avatarUrl&&<button type="button" className="ghost-btn" disabled={busy} onClick={()=>void remove()}>Убрать аватар</button>}</div>
    <small className="muted">JPEG, PNG, WebP или GIF до 5 МБ. Аватар сохраняется как квадратное изображение; GIF используется без анимации.</small>
    {busy&&<p role="status">{progress===100?'Обработка…':`Загрузка: ${progress}%`}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
  </div>;
}
