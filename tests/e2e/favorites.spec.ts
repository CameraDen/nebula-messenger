import {test,expect,type Page} from '@playwright/test';
const dir=`artifacts/${process.env.E2E_BROWSER_LABEL||'default'}`;
async function register(page:Page,name:string,email:string){await page.goto('/');await page.getByRole('button',{name:'Создать аккаунт',exact:true}).click();await page.getByLabel('Имя',{exact:true}).fill(name);await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Пароль · от 10 символов').fill('favorite-password-123');await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();await expect(page.getByRole('heading',{name:'Диалоги',exact:true})).toBeVisible();}
test('banana, encrypted history and private favorites remain usable after reload',async({browser})=>{
  const ca=await browser.newContext({viewport:{width:1440,height:1000}}),cb=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const a=await ca.newPage(),b=await cb.newPage(),tag=Date.now(),email=`fav-b-${tag}@example.com`;
  await register(a,'Алиса',`fav-a-${tag}@example.com`);await register(b,'Борис',email);
  await a.getByRole('button',{name:'Найти человека',exact:true}).first().click();await a.getByLabel('Поиск по имени или email').fill(email);await a.getByRole('button',{name:/Борис/}).click();
  await a.getByLabel('Сообщение',{exact:true}).fill('Секретное сообщение ');await a.getByRole('button',{name:'Выбрать эмодзи',exact:true}).click();await a.getByRole('button',{name:'Вставить 🍌',exact:true}).click();
  await expect(a.getByLabel('Сообщение',{exact:true})).toHaveValue('Секретное сообщение 🍌');await a.getByRole('button',{name:'Отправить',exact:true}).click();
  await b.getByRole('button',{name:/Алиса/}).click();await expect(b.getByRole('log').getByText('Секретное сообщение 🍌',{exact:true})).toBeVisible();
  await b.getByRole('log').getByRole('button',{name:'☆ В избранное',exact:true}).click();await expect(b.getByRole('log').getByRole('button',{name:'★ В избранном',exact:true})).toBeVisible();
  await b.reload();await b.getByRole('button',{name:/Алиса/}).click();await expect(b.getByRole('log').getByRole('button',{name:'★ В избранном',exact:true})).toBeVisible();
  await b.getByRole('button',{name:'Назад к диалогам',exact:true}).click();await b.getByRole('button',{name:'★ Избранное',exact:true}).click();
  const saved=b.getByRole('dialog',{name:'Избранные сообщения',exact:true});await expect(saved.getByText('Секретное сообщение 🍌',{exact:true})).toBeVisible();
  await b.screenshot({path:`${dir}/favorites-mobile.png`,fullPage:true});
  await a.getByRole('button',{name:'★ Избранное',exact:true}).click();await expect(a.getByRole('dialog').getByText('Пока нет сохранённых сообщений.',{exact:false})).toBeVisible();await a.getByRole('button',{name:'Закрыть',exact:true}).click();
  await a.getByRole('log').getByRole('button',{name:'☆ В избранное',exact:true}).click();await a.getByRole('button',{name:'★ Избранное',exact:true}).click();
  await expect(a.getByRole('dialog').getByText('Секретное сообщение 🍌',{exact:true})).toBeVisible();await a.screenshot({path:`${dir}/favorites-desktop.png`,fullPage:true});
  await a.getByRole('button',{name:'Закрыть',exact:true}).click();await a.getByRole('log').getByRole('button',{name:'Изменить',exact:true}).click();await a.getByLabel('Изменённое сообщение').fill('Обновлено 🍌');await a.getByRole('log').getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(saved.getByText('Обновлено 🍌',{exact:true})).toBeVisible();await saved.getByRole('button',{name:'Убрать из избранного',exact:true}).click();await expect(saved.getByText('Пока нет сохранённых сообщений.',{exact:false})).toBeVisible();
  expect(await b.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await ca.close();await cb.close();
});
