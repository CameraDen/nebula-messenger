import { useEffect,useState,type FormEvent } from 'react';
import { api } from './api';

type SessionInfo={count:number;currentExpiresAt:string};
export function SecuritySettings({onPasswordChanged}:{onPasswordChanged:()=>void}) {
  const [info,setInfo]=useState<SessionInfo|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revoking,setRevoking]=useState(false);
  const [currentPassword,setCurrentPassword]=useState(''),[newPassword,setNewPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[saving,setSaving]=useState(false);
  async function refresh(){setError('');try{setInfo(await api<SessionInfo>('/auth/sessions'));}catch(error){setError((error as Error).message);}}
  useEffect(()=>{void refresh();},[]);
  async function revoke(){
    setRevoking(true);setError('');setNotice('');
    try{const result=await api<{revoked:number}>('/auth/sessions/revoke-others',{});setNotice(`Завершено других сеансов: ${result.revoked}`);await refresh();}
    catch(error){setError((error as Error).message);}finally{setRevoking(false);}
  }
  async function change(event:FormEvent){
    event.preventDefault();setError('');setNotice('');
    if(newPassword!==confirmation){setError('Новый пароль и подтверждение не совпадают');return;}
    if(new TextEncoder().encode(newPassword).length>72){setError('Новый пароль должен занимать не более 72 байт UTF-8');return;}
    setSaving(true);
    try{await api('/auth/password',{currentPassword,newPassword});onPasswordChanged();}
    catch(error){setError((error as Error).message);}finally{setSaving(false);}
  }
  return <div className="security-settings">
    <section className="settings-section"><h4>Сеансы аккаунта</h4>
      <p className="muted">{info?`Активных сеансов: ${info.count}`:'Загружаем сеансы…'}</p>
      {info&&<p className="muted">Текущий сеанс действует до {new Date(info.currentExpiresAt).toLocaleString('ru-RU')}.</p>}
      <p className="muted">Другие браузеры и профили входят отдельно. Вкладки одного профиля используют общий сеанс.</p>
      <div className="security-buttons"><button type="button" className="ghost-btn" disabled={revoking||saving} onClick={()=>void refresh()}>Обновить сведения о сеансах</button><button type="button" className="ghost-btn" disabled={revoking||saving||!info||info.count<=1} onClick={()=>void revoke()}>{revoking?'Завершаем…':'Завершить другие сеансы'}</button></div>
    </section>
    <form className="settings-form" onSubmit={change}>
      <fieldset disabled={saving||revoking}><legend>Смена пароля</legend>
        <p className="muted">После смены пароля все сеансы завершатся. Потребуется войти заново на каждом устройстве.</p>
        <div className="field"><label htmlFor="current-password">Текущий пароль</label><input id="current-password" type="password" autoComplete="current-password" required maxLength={72} value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/></div>
        <div className="field"><label htmlFor="new-password">Новый пароль</label><input id="new-password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={newPassword} onChange={event=>setNewPassword(event.target.value)}/></div>
        <div className="field"><label htmlFor="confirm-password">Повторите новый пароль</label><input id="confirm-password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={confirmation} onChange={event=>setConfirmation(event.target.value)}/></div>
      </fieldset>
      <button className="primary-btn" disabled={saving||revoking}>{saving?'Меняем пароль…':'Изменить пароль и выйти'}</button>
    </form>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status" className="settings-feedback success">{notice}</p>}
  </div>;
}
