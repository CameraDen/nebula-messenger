import {test,expect,type Page} from '@playwright/test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
const oldOrigin='http://127.0.0.1:4175',newOrigin='http://127.0.0.1:4176';
const password='compare-password-123';
async function register(page:Page,origin:string,name:string,email:string){
  await page.goto(origin);await page.getByRole('button',{name:'Создать аккаунт',exact:true}).click();
  await page.getByLabel('Имя',{exact:true}).fill(name);await page.getByLabel('Email',{exact:true}).fill(email);
  await page.getByLabel('Пароль · от 10 символов').fill(password);await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Диалоги',exact:true})).toBeVisible();
}
async function login(page:Page,origin:string,email:string,value=password){
  await page.goto(origin);await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Пароль · от 10 символов').fill(value);
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Диалоги',exact:true})).toBeVisible();
}
test('both real versions preserve messaging, while current adds session and password controls',async({browser})=>{
  const errors:string[]=[];const tag=Date.now();
  for(const [label,origin] of [['previous',oldOrigin],['current',newOrigin]]){
    const ca=await browser.newContext({viewport:{width:1366,height:900}}),cb=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const a=await ca.newPage(),b=await cb.newPage();
    a.on('pageerror',e=>errors.push(e.message));b.on('pageerror',e=>errors.push(e.message));
    const email=`${label}-a-${tag}@example.com`,peerEmail=`${label}-b-${tag}@example.com`;
    await register(a,origin,'Алиса',email);await register(b,origin,'Борис',peerEmail);
    await a.getByRole('button',{name:'Найти человека',exact:true}).first().click();await a.getByLabel('Поиск по имени или email').fill(peerEmail);
    await a.getByRole('button',{name:/Борис/}).click();
    await a.getByLabel('Сообщение',{exact:true}).fill(`Рабочая версия ${label}`);await a.getByRole('button',{name:'Отправить',exact:true}).click();
    await b.getByRole('button',{name:/Алиса/}).click();await expect(b.getByRole('log').getByText(`Рабочая версия ${label}`,{exact:true})).toBeVisible();
    await b.getByLabel('Сообщение',{exact:true}).fill('Ответ собеседника');await b.getByRole('button',{name:'Отправить',exact:true}).click();
    await expect(a.getByRole('log').getByText('Ответ собеседника',{exact:true})).toBeVisible();
    await a.getByLabel('Прикрепить файл',{exact:true}).setInputFiles({name:'comparison.txt',mimeType:'text/plain',buffer:Buffer.from('real file in '+label)});
    await expect(a.locator('.pending-file')).toContainText('comparison.txt');await a.getByRole('button',{name:'Отправить',exact:true}).click();
    await expect(b.getByRole('log').getByRole('link',{name:/comparison.txt/})).toBeVisible();
    await b.reload();await b.getByRole('button',{name:/Алиса/}).click();await expect(b.getByRole('log').getByText(`Рабочая версия ${label}`,{exact:true})).toBeVisible();
    await a.screenshot({path:`artifacts/compare/${label}-chat.png`,fullPage:true});
    await a.getByRole('button',{name:'Открыть настройки',exact:true}).click();
    if(label==='previous'){
      await expect(a.getByRole('tab',{name:'Безопасность',exact:true})).toHaveCount(0);
      await a.screenshot({path:'artifacts/compare/previous-settings.png',fullPage:true});
    }else{
      const cc=await browser.newContext({viewport:{width:390,height:844}}),c=await cc.newPage();
      c.on('pageerror',e=>errors.push(e.message));await login(c,origin,email);
      await a.getByRole('tab',{name:'Безопасность',exact:true}).click();await expect(a.getByText('Активных сеансов: 2',{exact:true})).toBeVisible();
      await a.screenshot({path:'artifacts/compare/current-security.png',fullPage:true});
      await a.getByRole('button',{name:'Завершить другие сеансы',exact:true}).click();
      await expect(c.getByRole('heading',{name:'С возвращением',exact:true})).toBeVisible();
      await expect(c.getByRole('status')).toContainText('Этот сеанс завершён');
      await expect(a.getByText('Активных сеансов: 1',{exact:true})).toBeVisible();
      await login(c,origin,email);
      await a.getByLabel('Текущий пароль',{exact:true}).fill(password);
      await a.getByLabel('Новый пароль',{exact:true}).fill('new-compare-password-456');
      await a.getByLabel('Повторите новый пароль',{exact:true}).fill('new-compare-password-456');
      await a.getByRole('button',{name:'Изменить пароль и выйти',exact:true}).click();
      for(const page of [a,c]){
        await expect(page.getByRole('heading',{name:'С возвращением',exact:true})).toBeVisible();
        await expect(page.getByRole('status')).toContainText('Пароль изменён');
      }
      await a.getByLabel('Email',{exact:true}).fill(email);await a.getByLabel('Пароль · от 10 символов').fill(password);await a.getByRole('button',{name:'Войти',exact:true}).click();
      await expect(a.getByRole('alert')).toHaveText('Неверный email или пароль');
      await login(a,origin,email,'new-compare-password-456');
      await a.getByRole('button',{name:/Борис/}).click();await expect(a.getByRole('log').getByText('Ответ собеседника',{exact:true})).toBeVisible();
      await a.getByRole('button',{name:'Открыть настройки',exact:true}).click();await a.getByRole('tab',{name:'Безопасность',exact:true}).click();
      await a.setViewportSize({width:320,height:740});await expect(a.getByRole('button',{name:'Изменить пароль и выйти',exact:true})).toBeVisible();
      const panel=a.getByRole('dialog',{name:'Настройки',exact:true});expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      await a.screenshot({path:'artifacts/compare/current-security-mobile.png',fullPage:true});
      await cc.close();
    }
    await ca.close();await cb.close();
  }
  expect(errors).toEqual([]);
  const previous=JSON.parse(await readFile('artifacts/demo-data/previous/demo-manifest.json','utf8'));
  const current=JSON.parse(await readFile('artifacts/demo-data/current/demo-manifest.json','utf8'));
  const currentPackage=JSON.parse(await readFile('package.json','utf8'));
  expect(previous.version).toBe('1.2.0');expect(current.version).toBe(currentPackage.version);
  await mkdir('artifacts/compare',{recursive:true});
  await writeFile('artifacts/compare/proof.json',JSON.stringify({checkedAt:new Date().toISOString(),previous,current,passed:true,checks:['registration','two-user messaging','file sharing','persistent history','new security tab','revoke other sessions','password change','old password rejected','new password accepted','320px layout']},null,2));
});
