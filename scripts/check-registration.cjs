const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const base = process.env.LOCAL_MEDIA_URL || 'http://127.0.0.1:5173';
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const key = fs
    .readFileSync('.env', 'utf8')
    .match(/^ERP_SERVICE_KEY=(.+)$/m)[1]
    .trim();
  const adminHeaders = { 'X-ERP-Service-Key': key, 'X-Requested-With': 'GRXMedia' };
  const folder = path.resolve('test-results');
  fs.mkdirSync(folder, { recursive: true });
  const username = 'self_browser_' + Date.now(),
    password = '123456';
  let accountId;
  const checkForm = async (mode) => {
    assert.equal(await page.locator('.auth-form input').count(), 2);
    assert.equal(await page.locator('.site-header, .site-footer, .login-intro').count(), 0);
    const logo = page.getByRole('img', { name: 'GRXPLORE', exact: true });
    await logo.waitFor();
    await logo.evaluate((img) => img.decode());
    for (const width of [1440, 768, 390, 375]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        mode + ' overflow at ' + width,
      );
      const brandBox = await logo.boundingBox(),
        formBox = await page.locator('.auth-form').boundingBox();
      assert.ok(brandBox.y + brandBox.height < formBox.y, 'Logo must appear above the form');
      if (width < 768)
        assert.ok(
          Math.abs(brandBox.x + brandBox.width / 2 - width / 2) < 1,
          'Mobile logo must be centered',
        );
      else assert.equal(brandBox.x, 40, 'Desktop logo must be placed at top left');
      if (width === 1440 || width === 390)
        await page.screenshot({
          path: path.join(folder, mode + '-' + width + '.png'),
          fullPage: true,
        });
    }
  };
  try {
    await page.goto(base + '/login?redirect=' + encodeURIComponent('/?kind=image'));
    await checkForm('login');
    await page.getByRole('link', { name: '注册账号', exact: true }).click();
    await page.getByRole('heading', { name: '注册账号', exact: true }).waitFor();
    assert.ok(page.url().includes('redirect='));
    await checkForm('registration');
    await page.getByLabel('登录名', { exact: true }).fill(username);
    const passwordInput = page.getByLabel('密码', { exact: true });
    await passwordInput.fill('12345');
    let requests = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/viewer/register')) requests++;
    });
    await page.getByRole('button', { name: '注册', exact: true }).click();
    assert.equal(await passwordInput.evaluate((input) => input.validity.tooShort), true);
    assert.equal(requests, 0);
    await passwordInput.fill(password);
    await page.getByRole('button', { name: '显示密码', exact: true }).click();
    assert.equal(await passwordInput.getAttribute('type'), 'text');
    await page.getByRole('button', { name: '隐藏密码', exact: true }).click();
    assert.equal(await passwordInput.getAttribute('type'), 'password');
    const registered = page.waitForResponse((response) =>
      response.url().endsWith('/api/viewer/register'),
    );
    await page.getByRole('button', { name: '注册', exact: true }).click();
    const registration = await registered;
    assert.equal(registration.status(), 201);
    accountId = (await registration.json()).user.id;
    await page.waitForURL(base + '/?kind=image');
    await page.getByRole('button', { name: '退出素材库' }).waitFor();
    const userSession = await (await context.request.get(base + '/api/viewer/session')).json();
    assert.equal(userSession.authenticated, true);
    assert.equal(userSession.user.username, username);
    const list = await (
      await context.request.get(base + '/api/admin/h5-accounts?q=' + username, {
        headers: adminHeaders,
      })
    ).json();
    assert.equal(list.items[0].id, accountId);
    assert.equal(list.items[0].remark, '用户自主注册');
    assert.equal(list.items[0].passwordAvailable, true);
    await page.getByRole('button', { name: '退出素材库' }).click();
    await page.waitForURL(base + '/login');
    await page.getByRole('link', { name: '注册账号', exact: true }).click();
    await page.getByLabel('登录名', { exact: true }).fill(username);
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: '此登录账号已存在' }).waitFor();
    await page.getByRole('link', { name: '去登录', exact: true }).click();
    await page.getByLabel('登录名', { exact: true }).fill(username);
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.waitForURL(base + '/');
    assert.deepEqual(errors, []);
    console.log(
      'Minimal login and registration passed at 375, 390, 768 and 1440 pixels: two inputs, six-character password, visibility toggle, self-registration, redirect, ERP listing, duplicate feedback and login.',
    );
  } finally {
    if (!accountId) {
      const response = await context.request.get(base + '/api/admin/h5-accounts?q=' + username, {
        headers: adminHeaders,
      });
      if (response.ok())
        accountId = (await response.json()).items.find(
          (account) => account.username === username,
        )?.id;
    }
    if (accountId)
      await context.request.delete(base + '/api/admin/h5-accounts/' + accountId, {
        headers: adminHeaders,
      });
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
