import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, ApiError } from './api';
import { Auth, Avatar, Dialog, time } from './components';
import { connect, emit } from './realtime';
import { ChatComposer } from './ChatComposer';
import { MessageItem, messagePreview } from './MessageItem';
import { mergeMessages as merge } from './message-state';
import { SettingsDialog } from './SettingsDialog';
import { GroupDialog } from './GroupDialog';
import { SavedMessages } from './SavedMessages';
import { conversationName,ConversationAvatar } from './conversations';
import { defaultSettings, type UserSettings } from '../shared/settings';
import type { User, Conversation, Message, Page } from './types';
import './prototype.css';
import './styles.css';
function App() {
    const [user, setUser] = useState<User | null>(null), [checking, setChecking] = useState(true), [startupError, setStartupError] = useState(''), [authNotice,setAuthNotice]=useState('');
    async function check() { setChecking(true); setStartupError(''); try {
        setUser(await api<User>('/auth/me'));
    }
    catch (e) {
        if (!(e instanceof ApiError && e.status === 401))
            setStartupError('Сервер недоступен. Проверьте соединение.');
    }
    finally {
        setChecking(false);
    } }
    useEffect(() => { void check(); }, []);
    if (checking)
        return <div className="empty">Подключаем Nebula…</div>;
    if (startupError)
        return <div className="empty" role="alert">{startupError}<button className="primary-btn" onClick={() => void check()}>Повторить</button></div>;
    return user ? <Messenger user={user} onUserUpdated={setUser} onLogout={(notice='')=>{setUser(null);setAuthNotice(previous=>notice||previous);}}/> : <Auth notice={authNotice} onLogin={user=>{setUser(user);setAuthNotice('');}}/>;
}
function Messenger({ user, onLogout, onUserUpdated }: {
    user: User;
    onLogout: (notice?:string) => void;
    onUserUpdated: (user: User) => void;
}) {
    const [preferences, setPreferences] = useState<UserSettings | null>(null), [settingsError, setSettingsError] = useState('');
    const settings = preferences ?? defaultSettings;
    async function loadSettings() { setSettingsError(''); try {
        setPreferences(await api<UserSettings>('/settings'));
    }
    catch (e) {
        setSettingsError((e as Error).message);
    } }
    useEffect(() => { document.body.dataset.theme = settings.theme; document.body.dataset.fontSize = settings.fontSize; document.body.classList.toggle('compact', settings.compact); }, [settings]);
    useEffect(() => () => { delete document.body.dataset.theme; delete document.body.dataset.fontSize; document.body.classList.remove('compact'); }, []);
    const [socket] = useState(connect), [connected, setConnected] = useState(false), [chats, setChats] = useState<Conversation[]>([]), [selected, setSelected] = useState<string | null>(null), [messages, setMessages] = useState<Message[]>([]), [cursor, setCursor] = useState<number | null>(null), [loading, setLoading] = useState(false), [chatsLoading, setChatsLoading] = useState(true), [error, setError] = useState(''), [online, setOnline] = useState<string[]>([]), [typing, setTyping] = useState<string[]>([]), [query, setQuery] = useState(''), [people, setPeople] = useState(false), [search, setSearch] = useState(''), [results, setResults] = useState<User[]>([]), [searching, setSearching] = useState(false), [profile, setProfile] = useState(false), [groupOpen,setGroupOpen]=useState(false), [membersOpen,setMembersOpen]=useState(false), [savedOpen,setSavedOpen]=useState(false), [savedIds,setSavedIds]=useState<Set<number>>(new Set()), [newMessages, setNewMessages] = useState(false);
    const current = useRef(selected);
    current.current = selected;
    const loaded = useRef(messages);
    loaded.current = messages;
    const viewport = useRef<HTMLDivElement>(null), nearBottom = useRef(true), scrollNext = useRef(false), requestVersion = useRef(0), typingTimer = useRef(new Map<string,ReturnType<typeof setTimeout>>()), historyBusy = useRef(false);
    const chat = chats.find(c => c.id === selected), peer = chat?.members.find(m => m.user.id !== user.id)?.user;
    const group=chat?.type==='group';
    function fail(e: unknown) { if (e instanceof ApiError && e.status === 401) {
        onLogout();
        return;
    } setError((e as Error).message || 'Не удалось подключиться'); }
    function bookmarkChanged(id:number,saved:boolean){setSavedIds(old=>{const next=new Set(old);if(saved)next.add(id);else next.delete(id);return next;});}
    async function loadBookmarks(id:string){try{const ids=await api<number[]>(`/bookmarks/ids?conversationId=${encodeURIComponent(id)}`);if(current.current===id)setSavedIds(new Set(ids));}catch(e){fail(e);}}
    async function refreshChats() { try {
        setChats(await api<Conversation[]>('/conversations'));
    }
    catch (e) {
        fail(e);
    }
    finally {
        setChatsLoading(false);
    } }
    async function history(id: string, reset: boolean) {
        const version = ++requestVersion.current;
        setLoading(true);
        try {
            if (!reset && loaded.current.length) {
                let after = loaded.current[0].id - 1;
                do {
                    const page = await api<{
                        messages: Message[];
                        nextAfter: number | null;
                    }>(`/conversations/${id}/messages?after=${after}&limit=100`);
                    if (current.current !== id || version !== requestVersion.current)
                        return;
                    setMessages(previous => merge([...previous, ...page.messages]));
                    if (nearBottom.current)
                        scrollNext.current = true;
                    else if (page.messages.length)
                        setNewMessages(true);
                    if (page.nextAfter === null)
                        break;
                    after = page.nextAfter;
                } while (true);
                return;
            }
            const page = await api<Page>(`/conversations/${id}/messages?limit=50`);
            if (current.current !== id || version !== requestVersion.current)
                return;
            if (reset) {
                setMessages(previous => merge([...previous, ...page.messages]));
                setCursor(page.nextCursor);
                scrollNext.current = true;
                nearBottom.current = true;
            }
            else {
                setMessages(previous => merge([...previous, ...page.messages]));
                setCursor(old => old ?? page.nextCursor);
                if (nearBottom.current)
                    scrollNext.current = true;
            }
        }
        catch (e) {
            fail(e);
        }
        finally {
            if (version === requestVersion.current)
                setLoading(false);
        }
    }
    useEffect(() => {
        const updateProfile = (updated: User) => { if (updated.id === user.id)
            onUserUpdated(updated); setChats(old => old.map(c => ({ ...c, members: c.members.map(m => m.user.id === updated.id ? { ...m, user: updated } : m) }))); setResults(old => old.map(p => p.id === updated.id ? updated : p)); };
        socket.on('auth:revoked',({reason}:{reason:string})=>onLogout(reason==='password-changed'?'Пароль изменён. Войдите с новым паролем.':'Этот сеанс завершён из другого браузера. Войдите снова.')).on('settings:update', setPreferences).on('profile:update', updateProfile).on('message:update', updateMessage);
        const incoming = (message: Message) => {
            void refreshChats();
            if (message.conversationId !== current.current)
                return;
            setMessages(old => merge([...old, message]));
            if (nearBottom.current)
                scrollNext.current = true;
            else
                setNewMessages(true);
        };
        const ready = () => { void loadSettings(); void api<User>('/auth/me').then(onUserUpdated).catch(fail); setConnected(true); setError(''); void refreshChats(); if (current.current) {
            void loadBookmarks(current.current);
            void history(current.current, false);
            void emit<{
                online: string[];
            }>(socket, 'conversation:join', { conversationId: current.current }).then(data => setOnline(old => [...new Set([...old, ...data.online])])).catch(fail);
        } };
        socket.on('connect', ready).on('disconnect', () => setConnected(false)).on('connect_error', (e) => { setConnected(false); setError(e.message === 'Требуется вход' ? 'Сессия недоступна. Войдите снова.' : 'Не удалось подключиться. Повторяем…'); if (e.message === 'Требуется вход')
            onLogout(); }).on('message:new', incoming).on('conversation:update', () => void refreshChats()).on('presence:snapshot', setOnline).on('presence:update', ({ userId, online }: {
            userId: string;
            online: boolean;
        }) => setOnline(old => online ? [...new Set([...old, userId])] : old.filter(id => id !== userId))).on('typing:update', ({ conversationId, userId:authorId, active }: {
            conversationId: string; userId:string;
            active: boolean;
        }) => {
            if (conversationId !== current.current)
                return;
            clearTimeout(typingTimer.current.get(authorId));
            typingTimer.current.delete(authorId);
            setTyping(old=>active?[...old.filter(id=>id!==authorId),authorId]:old.filter(id=>id!==authorId));
            if(active)typingTimer.current.set(authorId,setTimeout(()=>{setTyping(old=>old.filter(id=>id!==authorId));typingTimer.current.delete(authorId);},3000));
        });
        socket.on('bookmark:update',({messageId,saved}:{messageId:number;saved:boolean})=>bookmarkChanged(messageId,saved));
        socket.connect();
        void refreshChats();
        void loadSettings();
        return () => { socket.removeAllListeners(); socket.disconnect(); for(const timer of typingTimer.current.values())clearTimeout(timer);typingTimer.current.clear(); };
    }, []);
    useEffect(() => {
        setMessages([]);
        setCursor(null);
        setTyping([]);setMembersOpen(false);
        for(const timer of typingTimer.current.values())clearTimeout(timer);typingTimer.current.clear();
        setNewMessages(false);
        nearBottom.current = true;
        if (!selected)
            return;
        setSavedIds(new Set());void loadBookmarks(selected);
        void history(selected, true);
        if (socket.connected)
            void emit<{
                online: string[];
            }>(socket, 'conversation:join', { conversationId: selected }).then(data => setOnline(old => [...new Set([...old, ...data.online])])).catch(fail);
        return () => { if (socket.connected) {
            socket.emit('typing:stop', { conversationId: selected });
            socket.emit('conversation:leave', { conversationId: selected });
        } };
    }, [selected]);
    useLayoutEffect(() => { if (scrollNext.current && viewport.current) {
        viewport.current.scrollTop = viewport.current.scrollHeight;
        scrollNext.current = false;
    } }, [messages]);
    useEffect(() => {
        if (!people)
            return;
        let active = true;
        setSearching(true);
        setResults([]);
        const timer = setTimeout(() => { api<User[]>(`/users?search=${encodeURIComponent(search)}`).then(data => { if (active)
            setResults(data); }).catch(e => { if (active)
            fail(e); }).finally(() => { if (active)
            setSearching(false); }); }, 250);
        return () => { active = false; clearTimeout(timer); };
    }, [search, people]);
    useEffect(() => { if (!people && !profile)
        return; const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') {
        setPeople(false);
        setProfile(false);
    } }; document.addEventListener('keydown', escape); return () => document.removeEventListener('keydown', escape); }, [people, profile]);
    async function older() {
        if (!selected || !cursor || historyBusy.current)
            return;
        historyBusy.current = true;
        setLoading(true);
        const id = selected, before = viewport.current?.scrollHeight || 0, top = viewport.current?.scrollTop || 0;
        try {
            const page = await api<Page>(`/conversations/${id}/messages?cursor=${cursor}&limit=50`);
            if (current.current !== id)
                return;
            setMessages(old => merge([...page.messages, ...old]));
            setCursor(page.nextCursor);
            requestAnimationFrame(() => { if (viewport.current && current.current === id)
                viewport.current.scrollTop = top + viewport.current.scrollHeight - before; });
        }
        catch (e) {
            fail(e);
        }
        finally {
            historyBusy.current = false;
            setLoading(false);
        }
    }
    async function start(person: User) { try {
        const c = await api<Conversation>('/conversations', { userId: person.id });
        setChats(old => [c, ...old.filter(x => x.id !== c.id)]);
        setSelected(c.id);
        setPeople(false);
        setSearch('');
    }
    catch (e) {
        fail(e);
    } }
    function updateMessage(message: Message) {
        void refreshChats();
        if (message.conversationId === current.current)
            setMessages(old => merge([...old, ...old.filter(item=>item.id===message.id).map(()=>message)]));
    }
    function sent(message: Message) {
        void refreshChats();
        if (message.conversationId !== current.current)
            return;
        setMessages(old => merge([...old, message]));
        if (nearBottom.current)
            scrollNext.current = true;
        else
            setNewMessages(true);
    }
    async function logout() { try {
        await api('/auth/logout', {});
        onLogout();
    }
    catch (e) {
        fail(e);
    } }
    return <div className={`app ${selected ? 'has-chat' : ''}`}>
    <header className="topbar"><div className="brand"><div className="brand-badge">✦</div><span>Nebula</span></div><div className="top-search"><span className="search-icon">⌕</span><input aria-label="Поиск диалогов" placeholder="Поиск диалогов и групп…" value={query} onChange={e => setQuery(e.target.value)}/></div><button className="profile-short profile-button" aria-label="Открыть настройки" onClick={() => setProfile(true)}><div className="meta"><strong>{user.displayName}</strong><small>{connected ? 'в сети' : 'подключение…'}</small></div><Avatar user={user} online={connected}/></button></header>
    <div className="workspace"><nav className="rail" aria-label="Навигация"><button className="icon-btn active" title="Чаты" onClick={() => setSelected(null)}>💬</button><button className="icon-btn" title="Люди" onClick={() => setPeople(true)}>👥</button><button className="icon-btn" title="Настройки" onClick={() => setProfile(true)}>⚙</button><div className="rail-spacer"/><button className="icon-btn" title="Выйти" onClick={() => void logout()}>↪</button></nav>
    <aside className="sidebar"><div className="sidebar-head"><div className="sidebar-head-row"><div><h2>Диалоги</h2><div className="sub">Недавние — выше</div></div><button className="mini-btn" aria-label="Найти человека" onClick={() => setPeople(true)}>＋</button></div><input className="mobile-search" aria-label="Поиск диалогов на телефоне" placeholder="Поиск диалогов" value={query} onChange={e => setQuery(e.target.value)}/></div><div className="chat-shortcuts"><button className="ghost-btn" onClick={()=>setGroupOpen(true)}>＋ Создать группу</button><button className="ghost-btn" onClick={()=>setSavedOpen(true)}>★ Избранное</button></div><div className="chat-list">{chatsLoading ? <p className="empty-small">Загрузка диалогов…</p> : chats.length === 0 ? <div className="empty-small"><div className="empty-symbol">✦</div><h3>Начните разговор</h3><p>Найдите человека по имени или email и отправьте первое сообщение.</p><button className="primary-btn" onClick={() => setPeople(true)}>Найти человека</button></div> : chats.filter(c => conversationName(c,user.id).toLowerCase().includes(query.toLowerCase())||c.members.some(m=>m.userId!==user.id&&m.user.displayName.toLowerCase().includes(query.toLowerCase()))).map(c => { const p = c.members.find(m => m.user.id !== user.id)!.user; return <button key={c.id} className={`chat-item ${selected === c.id ? 'active' : ''}`} onClick={() => setSelected(c.id)}><ConversationAvatar chat={c} userId={user.id} online={settings.showPresence && online.includes(p.id)}/><div className="chat-preview"><h4>{conversationName(c,user.id)}</h4><p>{messagePreview(c.messages[0])}</p></div><time>{c.messages[0] ? time(c.messages[0].createdAt) : ''}</time></button>; })}</div><div className="sidebar-footer">{connected ? '● Соединение установлено' : '◌ Восстанавливаем соединение…'}</div></aside>
    <main className="chat">{error && <div className="notice error" role="alert">{error}<button className="ghost-btn" onClick={() => { setError(''); void refreshChats(); if (selected)
        void history(selected, false); }}>Повторить загрузку</button><button className="ghost-btn" aria-label="Закрыть ошибку" onClick={() => setError('')}>×</button></div>}{!connected && <div className="notice" role="status">Нет соединения. История обновится после подключения.</div>}
    {peer ? <><div className="chat-head"><div className="chat-contact"><button className="ghost-btn back" aria-label="Назад к диалогам" onClick={() => setSelected(null)}>←</button><ConversationAvatar chat={chat!} userId={user.id} online={settings.showPresence && online.includes(peer.id)}/><div><h3>{conversationName(chat!,user.id)}</h3><p>{group?`${chat!.members.length} участников`:settings.showPresence ? (online.includes(peer.id) ? 'в сети' : 'не в сети') : (peer.bio || 'Личный диалог')}</p></div></div><button type="button" className="ghost-btn members-button" onClick={()=>setMembersOpen(true)}>{group?'Участники':'О диалоге'}</button></div><div ref={viewport} className="messages" role="log" aria-label="Сообщения" aria-live="polite" onScroll={() => { const v = viewport.current; if (v) {
        nearBottom.current = v.scrollHeight - v.scrollTop - v.clientHeight < 90;
        if (nearBottom.current)
            setNewMessages(false);
    } }}>{cursor && <button className="ghost-btn older" disabled={loading} onClick={() => void older()}>Загрузить предыдущие</button>}{loading && <div className="muted">Загрузка истории…</div>}{!loading && messages.length === 0 && <div className="empty-small"><div className="empty-symbol">✧</div><h3>Здесь начинается разговор</h3><p>Отправьте первое сообщение в {group?'группу':'диалог'}.</p></div>}{messages.map(message => <MessageItem key={message.id} message={message} own={message.senderId === user.id} peer={chat!.members.find(m=>m.userId===message.senderId)?.user||peer} showAuthor={group} saved={savedIds.has(message.id)} onBookmark={bookmarkChanged} onUpdated={updateMessage} onMediaLoaded={() => { if (nearBottom.current && viewport.current)
        viewport.current.scrollTop = viewport.current.scrollHeight; }}/>)}</div>{newMessages && <button className="ghost-btn new-messages" onClick={() => { if (viewport.current)
        viewport.current.scrollTop = viewport.current.scrollHeight; setNewMessages(false); }}>Новые сообщения ↓</button>}<div className="typing" role="status">{typing.length?`${typing.map(id=>chat!.members.find(m=>m.userId===id)?.user.displayName||'Участник').join(', ')} ${typing.length===1?'печатает':'печатают'}…`:''}</div><ChatComposer key={selected!} conversationId={selected!} socket={socket} connected={connected} settings={settings} onSent={sent} onError={fail}/></> : <div className="empty"><div className="empty-symbol">✦</div><h2>Место для ваших разговоров</h2><p>Выберите диалог или найдите человека,<br />чтобы начать общение.</p><button className="primary-btn" onClick={() => setPeople(true)}>＋ Новый диалог</button></div>}</main>
    <aside className="rightbar"><div className="sidebar-head"><h2>Профиль</h2><div className="sub">{group?'Групповой чат':peer ? 'Собеседник' : 'Ваш аккаунт'}</div></div><div className="right-content">{group?<div className="profile-card group-info"><h3>{chat!.title}</h3><p>{chat!.members.length} участников</p>{chat!.members.map(m=><div className="group-person" key={m.userId}><Avatar user={m.user} online={settings.showPresence&&online.includes(m.userId)}/><span>{m.user.displayName}{m.userId===user.id?' (вы)':''}</span></div>)}</div>:<div className="profile-card"><div className="profile-large"><Avatar user={peer || user} online={peer ? settings.showPresence && online.includes(peer.id) : connected}/><div><h3>{(peer || user).displayName}</h3><p>{(peer || user).email}</p>{(peer || user).bio && <p className="profile-bio">{(peer || user).bio}</p>}</div></div></div>}<div className="profile-card about"><h3>Ближе, даже на расстоянии</h3><p>Личная переписка, которая остаётся с вами. История сохраняется на сервере.</p><span className="muted">✦ Nebula Messenger</span></div></div></aside></div>
    {people && <Dialog title="Люди и контакты" onClose={() => setPeople(false)}><div className="settings-body"><div className="field"><label htmlFor="people-search">Поиск по имени или email</label><input id="people-search" autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Введите имя или email"/></div><p className="muted">{searching ? 'Ищем…' : !search.trim() ? 'Введите имя зарегистрированного пользователя.' : results.length ? 'Выберите человека для личного диалога.' : 'Никого не найдено.'}</p>{results.map(p => <button className="person-card" key={p.id} onClick={() => void start(p)}><Avatar user={p}/><div><h4>{p.displayName}</h4><small>{p.email}</small></div></button>)}</div></Dialog>}
    {savedOpen&&<SavedMessages socket={socket} onClose={()=>setSavedOpen(false)} onOpen={id=>{setSelected(id);setSavedOpen(false);}}/>}
    {groupOpen&&<GroupDialog onClose={()=>setGroupOpen(false)} onCreated={c=>{setChats(old=>[c,...old.filter(x=>x.id!==c.id)]);setSelected(c.id);setGroupOpen(false);}}/>}
    {membersOpen&&chat&&<Dialog title={group?'Участники группы':'Участники диалога'} onClose={()=>setMembersOpen(false)}><div className="settings-body"><h3>{conversationName(chat,user.id)}</h3>{chat.members.map(m=><div className="person-card" key={m.userId}><Avatar user={m.user}/><div><h4>{m.user.displayName}{m.userId===user.id?' (вы)':''}</h4><small>{m.user.email}</small></div></div>)}</div></Dialog>}
    {profile && <SettingsDialog user={user} settings={preferences} settingsError={settingsError} onReload={() => void loadSettings()} onClose={() => setProfile(false)} onSettingsSaved={setPreferences} onProfileSaved={onUserUpdated} onPasswordChanged={()=>onLogout('Пароль изменён. Войдите с новым паролем.')} onLogout={() => void logout()}/>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
