import { useState, type FormEvent } from 'react';
import { api } from './api';
import { Avatar, Dialog } from './components';
import { AvatarSettings } from './AvatarSettings';
import { SecuritySettings } from './SecuritySettings';
import { defaultSettings, type UserSettings } from '../shared/settings';
import type { User } from './types';

interface SettingsDialogProps {
  user: User;
  settings: UserSettings | null;
  settingsError: string;
  onReload: () => void;
  onClose: () => void;
  onSettingsSaved: (settings: UserSettings) => void;
  onProfileSaved: (user: User) => void;
  onLogout: () => void;
  onPasswordChanged: () => void;
}

export function SettingsDialog(props: SettingsDialogProps) {
  const [tab, setTab] = useState<'appearance' | 'profile' | 'security'>('appearance');
  return (
    <Dialog title="Настройки" onClose={props.onClose}>
      <div className="settings-tabs" role="tablist" aria-label="Разделы настроек" onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const order=['appearance','profile','security'] as const;
        const next=event.key==='Home'?order[0]:event.key==='End'?order[2]:order[(order.indexOf(tab)+(event.key==='ArrowRight'?1:2))%3];
        setTab(next);
        document.getElementById(`${next}-tab`)?.focus();
      }}>
        <button id="appearance-tab" role="tab" tabIndex={tab === 'appearance' ? 0 : -1} aria-selected={tab === 'appearance'} aria-controls="appearance-panel" onClick={() => setTab('appearance')}>Оформление и чат</button>
        <button id="profile-tab" role="tab" tabIndex={tab === 'profile' ? 0 : -1} aria-selected={tab === 'profile'} aria-controls="profile-panel" onClick={() => setTab('profile')}>Мой профиль</button>
        <button id="security-tab" role="tab" tabIndex={tab === 'security' ? 0 : -1} aria-selected={tab === 'security'} aria-controls="security-panel" onClick={() => setTab('security')}>Безопасность</button>
      </div>
      {tab === 'appearance' ? (
        <section id="appearance-panel" role="tabpanel" aria-labelledby="appearance-tab" className="settings-body">
          {props.settings ? <PreferencesForm settings={props.settings} onSaved={props.onSettingsSaved} /> : (
            <div className="settings-feedback" role="status">
              {props.settingsError || 'Загружаем настройки…'}
              {props.settingsError && <button className="ghost-btn" onClick={props.onReload}>Повторить загрузку</button>}
            </div>
          )}
        </section>
      ) : tab==='profile' ? (
        <section id="profile-panel" role="tabpanel" aria-labelledby="profile-tab" className="settings-body">
          <ProfileForm user={props.user} onSaved={props.onProfileSaved} />
          <button className="danger-btn" onClick={props.onLogout}>Выйти из аккаунта</button>
        </section>
      ) : <section id="security-panel" role="tabpanel" aria-labelledby="security-tab" className="settings-body"><SecuritySettings onPasswordChanged={props.onPasswordChanged}/></section>}
    </Dialog>
  );
}

function PreferencesForm({ settings, onSaved }: { settings: UserSettings; onSaved: (value: UserSettings) => void }) {
  const [values, setValues] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function change<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    setValues(previous => ({ ...previous, [key]: value }));
    setSaved(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const result = await api<UserSettings>('/settings', values);
      setValues(result);
      onSaved(result);
      setSaved(true);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="settings-form">
      <fieldset disabled={busy}>
        <legend>Оформление</legend>
        <div className="settings-fields">
          <div className="field"><label htmlFor="theme">Тема</label><select id="theme" value={values.theme} onChange={event => change('theme', event.target.value as UserSettings['theme'])}><option value="dark">Тёмная</option><option value="light">Светлая</option><option value="ocean">Океан</option></select></div>
          <div className="field"><label htmlFor="font-size">Размер текста сообщений</label><select id="font-size" value={values.fontSize} onChange={event => change('fontSize', event.target.value as UserSettings['fontSize'])}><option value="small">Мелкий</option><option value="medium">Обычный</option><option value="large">Крупный</option></select></div>
        </div>
        <label className="settings-check"><input type="checkbox" checked={values.compact} onChange={event => change('compact', event.target.checked)} /><span>Компактный вид диалогов и сообщений</span></label>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Поведение чата</legend>
        <label className="settings-check"><input type="checkbox" checked={values.enterToSend} onChange={event => change('enterToSend', event.target.checked)} /><span>Отправлять по Enter<small>При выключении используйте кнопку «Отправить» или Ctrl + Enter.</small></span></label>
        <label className="settings-check"><input type="checkbox" checked={values.showPresence} onChange={event => change('showPresence', event.target.checked)} /><span>Показывать онлайн-статусы собеседников<small>Определяет отображение индикаторов в вашем интерфейсе.</small></span></label>
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p className="settings-feedback success" role="status">Настройки сохранены</p>}
      <div className="settings-footer"><button type="button" className="ghost-btn" disabled={busy} onClick={() => { setValues({ ...defaultSettings }); setSaved(false); }}>По умолчанию</button><button className="primary-btn" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить настройки'}</button></div>
    </form>
  );
}

function ProfileForm({ user, onSaved }: { user: User; onSaved: (value: User) => void }) {
  const [name, setName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      onSaved(await api<User>('/profile', { displayName: name, bio }));
      setSaved(true);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="settings-form">
      <div className="profile-large"><Avatar user={user} /><div><h3>{user.displayName}</h3><p>{user.email}</p></div></div>
      <AvatarSettings user={user} onSaved={onSaved}/>
      <div className="field"><label htmlFor="display-name">Отображаемое имя</label><input id="display-name" required maxLength={60} value={name} onChange={event => { setName(event.target.value); setSaved(false); }} /></div>
      <div className="field"><label htmlFor="profile-bio">О себе</label><textarea id="profile-bio" maxLength={160} rows={3} value={bio} onChange={event => { setBio(event.target.value); setSaved(false); }} placeholder="Короткий статус для собеседников" /></div>
      <small className="muted">{bio.length} / 160</small>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p className="settings-feedback success" role="status">Профиль сохранён</p>}
      <button className="primary-btn" disabled={busy || !name.trim()}>{busy ? 'Сохраняем…' : 'Сохранить профиль'}</button>
    </form>
  );
}
