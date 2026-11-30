import { test, expect } from '@playwright/test';
const artifactDir=`artifacts/${process.env.E2E_BROWSER_LABEL || 'default'}`;
test.beforeAll(async ({browser})=>{console.log('Browser version:',browser.version());});

for (const viewport of [{width:1440,height:900},{width:768,height:1024},{width:320,height:740}]) {
  test(`account settings persist and synchronize at ${viewport.width}px`, async ({browser}) => {
    const context = await browser.newContext({viewport});
    const page = await context.newPage();
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/');
    await page.getByRole('button',{name:'Создать аккаунт',exact:true}).click();
    await page.getByLabel('Имя',{exact:true}).fill('Настройки');
    await page.getByLabel('Email',{exact:true}).fill(`settings-${viewport.width}-${Date.now()}@example.com`);
    await page.getByLabel('Пароль · от 10 символов').fill('settings-password-123');
    await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Диалоги',exact:true})).toBeVisible();
    const mirror=await context.newPage();
    await mirror.goto('/');
    await expect(mirror.getByRole('heading',{name:'Диалоги',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Открыть настройки',exact:true}).click();
    await page.getByLabel('Тема',{exact:true}).selectOption('light');
    await page.getByLabel('Размер текста сообщений').selectOption('large');
    await page.getByLabel('Компактный вид диалогов и сообщений').check();
    await page.getByLabel('Отправлять по Enter').uncheck();
    await page.getByLabel('Показывать онлайн-статусы собеседников').uncheck();
    await page.getByRole('button',{name:'Сохранить настройки',exact:true}).click();
    await expect(page.getByText('Настройки сохранены',{exact:true})).toBeVisible();
    for (const tab of [page,mirror]) {
      await expect(tab.locator('body')).toHaveAttribute('data-theme','light');
      await expect(tab.locator('body')).toHaveAttribute('data-font-size','large');
      await expect(tab.locator('body')).toHaveClass('compact');
    }
    const dialog=page.getByRole('dialog',{name:'Настройки',exact:true});
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.locator('.settings-body').evaluate(el=>el.scrollTop=0);
    await dialog.screenshot({path:`${artifactDir}/dialog-${viewport.width}.png`});
    await page.screenshot({path:`${artifactDir}/settings-${viewport.width}.png`,fullPage:true});
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-theme','light');
    await page.getByRole('button',{name:'Открыть настройки',exact:true}).click();
    await expect(page.getByLabel('Тема',{exact:true})).toHaveValue('light');
    await expect(page.getByLabel('Отправлять по Enter')).not.toBeChecked();
    await page.getByLabel('Тема',{exact:true}).selectOption('ocean');
    await page.getByRole('button',{name:'Сохранить настройки',exact:true}).click();
    await expect(mirror.locator('body')).toHaveAttribute('data-theme','ocean');
    await page.getByRole('button',{name:'По умолчанию',exact:true}).click();
    await page.getByRole('button',{name:'Сохранить настройки',exact:true}).click();
    await expect(mirror.locator('body')).toHaveAttribute('data-theme','dark');
    await expect(mirror.locator('body')).not.toHaveClass('compact');
    await page.getByRole('tab',{name:'Мой профиль',exact:true}).click();
    await page.getByLabel('Отображаемое имя').fill('Имя после изменения');
    await page.getByLabel('О себе',{exact:true}).fill('Проверка профиля');
    await page.getByRole('button',{name:'Сохранить профиль',exact:true}).click();
    await expect(page.getByText('Профиль сохранён',{exact:true})).toBeVisible();
    await expect(mirror.locator('.profile-short strong')).toHaveText('Имя после изменения');
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    await page.getByRole('button',{name:'Открыть настройки',exact:true}).click();
    await page.getByRole('tab',{name:'Мой профиль',exact:true}).click();
    await expect(page.getByLabel('О себе',{exact:true})).toHaveValue('Проверка профиля');
    await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
    await expect(page.getByRole('heading',{name:'С возвращением',exact:true})).toBeVisible();
    expect(await page.locator('body').getAttribute('data-theme')).toBeNull();
    expect(errors).toEqual([]);
    await context.close();
  });
}
