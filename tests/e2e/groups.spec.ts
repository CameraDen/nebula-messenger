import {test,expect,type Page} from '@playwright/test';
const artifactDir=`artifacts/${process.env.E2E_BROWSER_LABEL||'default'}`;
async function register(page:Page,name:string,email:string){
  await page.goto('/');await page.getByRole('button',{name:'Создать аккаунт',exact:true}).click();
  await page.getByLabel('Имя',{exact:true}).fill(name);await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Пароль · от 10 символов').fill('group-browser-123');
  await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();await expect(page.getByRole('heading',{name:'Диалоги',exact:true})).toBeVisible();
}
test('three users create a group, format messages, retain history and identify authors',async({browser})=>{
  const contexts=await Promise.all([1440,320,1000,1000].map(width=>browser.newContext({viewport:{width,height:900}})));
  const pages=await Promise.all(contexts.map(c=>c.newPage())),[a,b,c,d]=pages;
  const errors:string[]=[];for(const p of pages)p.on('pageerror',e=>errors.push(e.message));
  const tag=Date.now(),names=['Алиса Группа','Борис Группа','Вера Группа','Денис Вне'],emails=names.map((_,i)=>`group-${i}-${tag}@example.com`);
  for(let i=0;i<pages.length;i++)await register(pages[i],names[i],emails[i]);
  await a.getByRole('button',{name:'＋ Создать группу',exact:true}).click();
  await a.getByLabel('Название группы').fill('Учебная команда');
  await expect(a.getByRole('button',{name:'Создать группу',exact:true})).toBeDisabled();
  for(let i=1;i<=2;i++){
    await a.getByLabel('Найти участника').fill(emails[i]);
    await a.getByRole('button',{name:new RegExp(names[i])}).click();
  }
  await a.getByRole('button',{name:'Создать группу',exact:true}).click();
  await expect(a.locator('.chat-head h3')).toHaveText('Учебная команда');
  for(const p of [b,c])await p.getByRole('button',{name:'Учебная команда',exact:false}).click();
  await expect(d.getByRole('button',{name:/Учебная команда/})).toHaveCount(0);
  await b.getByRole('button',{name:'Участники',exact:true}).click();
  const members=b.getByRole('dialog',{name:'Участники группы',exact:true});
  for(const name of names.slice(0,3))await expect(members.getByRole('heading',{name:new RegExp(name)})).toBeVisible();
  await b.getByRole('button',{name:'Закрыть',exact:true}).click();
  await a.getByLabel('Сообщение',{exact:true}).fill('Важное');await a.getByLabel('Сообщение',{exact:true}).press('Control+A');
  await a.getByRole('button',{name:'Жирный',exact:true}).click();await expect(a.getByLabel('Сообщение',{exact:true})).toHaveValue('**Важное**');
  await a.getByRole('button',{name:'Отправить',exact:true}).click();
  for(const p of [a,b,c])await expect(p.getByRole('log').locator('strong')).toHaveText('Важное');
  await expect(b.getByRole('log').locator('.message-author')).toHaveText(names[0]);
  await b.getByLabel('Сообщение',{exact:true}).fill('*курсив* __линия__ ~~старое~~ `<img src=x>` <script>alert(1)</script>');
  await b.getByRole('button',{name:'Отправить',exact:true}).click();
  const log=a.getByRole('log');await expect(log.locator('em')).toHaveText('курсив');await expect(log.locator('u')).toHaveText('линия');await expect(log.locator('s')).toHaveText('старое');await expect(log.locator('code')).toHaveText('<img src=x>');
  expect(await log.locator('script,img').count()).toBe(0);
  await c.getByLabel('Сообщение',{exact:true}).fill('Ответ Веры');await c.getByRole('button',{name:'Отправить',exact:true}).click();
  await expect(log.getByText('Ответ Веры',{exact:true})).toBeVisible();await expect(log.locator('.message-author')).toHaveText(names.slice(0,3));
  await a.getByRole('log').getByRole('button',{name:'Изменить',exact:true}).click();await a.getByLabel('Изменённое сообщение').fill('**Обновлено**');await a.getByRole('log').getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(b.getByRole('log').locator('strong')).toHaveText('Обновлено');
  await c.reload();await c.getByRole('button',{name:/Учебная команда/}).click();await expect(c.getByRole('log').locator('strong')).toHaveText('Обновлено');
  await expect(c.getByRole('log').locator('em')).toHaveText('курсив');
  expect(await b.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await a.screenshot({path:`${artifactDir}/group-desktop.png`,fullPage:true});await b.screenshot({path:`${artifactDir}/group-mobile.png`,fullPage:true});
  expect(errors).toEqual([]);for(const context of contexts)await context.close();
});
