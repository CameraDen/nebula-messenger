import {useEffect,useState} from 'react';
import {api} from './api';
import {Avatar,Dialog} from './components';
import type {Conversation,User} from './types';

export function GroupDialog({onClose,onCreated}:{onClose:()=>void;onCreated:(group:Conversation)=>void}){
  const [title,setTitle]=useState(''),[search,setSearch]=useState(''),[results,setResults]=useState<User[]>([]),[members,setMembers]=useState<User[]>([]);
  const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;setResults([]);setLoading(!!search.trim());
    const timer=setTimeout(()=>{if(!search.trim())return;void api<User[]>(`/users?search=${encodeURIComponent(search)}`).then(data=>{if(active)setResults(data);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});},250);
    return ()=>{active=false;clearTimeout(timer);};
  },[search]);
  async function create(){
    setSaving(true);setError('');
    try{onCreated(await api<Conversation>('/conversations/group',{title,memberIds:members.map(p=>p.id)}));}
    catch(e){setError((e as Error).message);}finally{setSaving(false);}
  }
  return <Dialog title="Новая группа" onClose={onClose}><form className="settings-body" onSubmit={e=>{e.preventDefault();void create();}}>
    <div className="field"><label htmlFor="group-title">Название группы</label><input id="group-title" autoFocus required maxLength={80} value={title} disabled={saving} onChange={e=>setTitle(e.target.value)}/></div>
    <p className="muted">Выберите от 2 до 19 собеседников. Вы также войдёте в группу. Участники получат доступ ко всей её истории.</p>
    <div className="group-members" aria-label="Выбранные участники">{members.map(p=><button type="button" className="ghost-btn" key={p.id} disabled={saving} aria-label={`Убрать ${p.displayName}`} onClick={()=>setMembers(old=>old.filter(m=>m.id!==p.id))}>{p.displayName} ×</button>)}</div>
    <div className="field"><label htmlFor="group-search">Найти участника</label><input id="group-search" maxLength={100} value={search} disabled={saving} onChange={e=>{setSearch(e.target.value);setError('');}} placeholder="Имя или email"/></div>
    <div className="group-results">{results.map(p=>{const selected=members.some(m=>m.id===p.id);return <button type="button" className="person-card" key={p.id} disabled={saving||(!selected&&members.length>=19)} aria-pressed={selected} onClick={()=>setMembers(old=>selected?old.filter(m=>m.id!==p.id):[...old,p])}><Avatar user={p}/><div><h4>{p.displayName}</h4><small>{p.email}</small></div><span>{selected?'✓':'＋'}</span></button>;})}</div>
    <p className="muted" role="status">{loading?'Ищем…':search.trim()&&!results.length?'Никого не найдено.':`Выбрано: ${members.length} из 19`}</p>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="primary-btn" disabled={saving||members.length<2||!title.trim()}>{saving?'Создаём…':'Создать группу'}</button>
  </form></Dialog>;
}
