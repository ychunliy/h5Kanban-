import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-email-browser-'));
Object.assign(process.env, {
  DB_CLIENT: 'sqlite',
  NODE_ENV: 'test',
  SQLITE_PATH: path.join(folder, 'test.sqlite'),
  UPLOAD_DIR: path.join(folder, 'uploads'),
  SESSION_SECRET: 'browser-email-only-secret-32-characters',
  MEDIA_STORAGE: 'local',
  OSS_ACCESS_KEY_ID: '',
  OSS_ACCESS_KEY_SECRET: '',
  PUBLIC_ORIGIN: 'http://localhost:5173',
});
const { initializeDatabase, closeDatabase, execute } = await import('../server/database.ts');
const { createApp } = await import('../server/app.ts');
const { hashPassword } = await import('../server/viewer-auth.ts');
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const messages = [];
await initializeDatabase();
const server = (
  await createApp(undefined, undefined, async (message) => {
    messages.push(message);
  })
).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const { config } = await import('../server/config.ts');
config.extraOrigins.push(base);
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
const errors = [];
await mkdir('test-results', { recursive: true });
try {
  for (const locale of ['zh-CN', 'en-US']) {
    const context = await browser.newContext({ locale, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    const zh = locale === 'zh-CN';
    const names = zh
      ? {
          register: '注册账号',
          identity: '用户名或邮箱',
          username: '登录名',
          email: '邮箱',
          password: '密码',
          code: '邮箱验证码',
          send: '获取验证码',
          login: '登录',
          forgot: '忘记密码？',
          reset: '重置密码',
          newPassword: '新密码',
          bind: '绑定邮箱',
          currentPassword: '当前密码',
        }
      : {
          register: 'Create account',
          identity: 'Username or email',
          username: 'Username',
          email: 'Email',
          password: 'Password',
          code: 'Email verification code',
          send: 'Send code',
          login: 'Sign in',
          forgot: 'Forgot password?',
          reset: 'Reset password',
          newPassword: 'New password',
          bind: 'Link email',
          currentPassword: 'Current password',
        };
    for (const route of ['/login', '/register', '/forgot-password']) {
      await page.goto(base + route);
      for (const width of [375, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          `${route} overflow at ${width}`,
        );
        const logo = page.getByAltText('GRXPLORE');
        await logo.evaluate((img) => img.decode());
        const brand = await logo.boundingBox(),
          form = await page.locator('.auth-form').boundingBox();
        assert.ok(brand.y + brand.height < form.y, `${route} logo overlaps form`);
        if (width === 390 && zh)
          await page.screenshot({
            path: `test-results/email-${route.slice(1)}-mobile.png`,
            fullPage: true,
          });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/register');
    const username = zh ? 'browser.zh' : 'browser.en',
      email = `${username}@example.test`;
    await page.getByLabel(names.username, { exact: true }).fill(username);
    await page.getByLabel(names.email, { exact: true }).fill(email);
    await page.getByLabel(names.password, { exact: true }).fill('browser-password');
    const codeResponse = page.waitForResponse((r) => r.url().endsWith('/register/code'));
    await page.getByRole('button', { name: names.send, exact: true }).click();
    assert.equal((await codeResponse).status(), 200);
    await page.getByLabel(names.code, { exact: true }).fill(messages.at(-1).code);
    await page.getByRole('button', { name: names.register, exact: true }).click();
    await page.waitForURL(base + '/');
    await page.getByRole('button', { name: zh ? '退出登录' : 'Sign out', exact: true }).click();
    await page.waitForURL(base + '/login');
    await page.getByLabel(names.identity, { exact: true }).fill(email.toUpperCase());
    await page.getByLabel(names.password, { exact: true }).fill('browser-password');
    await page.getByRole('button', { name: names.login, exact: true }).click();
    await page.waitForURL(base + '/');
    await page.getByRole('button', { name: zh ? '退出登录' : 'Sign out', exact: true }).click();
    await page.getByRole('link', { name: names.forgot, exact: true }).click();
    await page.getByLabel(names.username, { exact: true }).fill(username);
    await page.getByLabel(names.email, { exact: true }).fill(email);
    await page.getByLabel(names.newPassword, { exact: true }).fill('changed-browser-password');
    await execute('UPDATE h5_email_sends SET lastSentAt=0 WHERE email=?', [email]);
    const resetCode = page.waitForResponse((r) => r.url().endsWith('/password/code'));
    await page.getByRole('button', { name: names.send, exact: true }).click();
    assert.equal((await resetCode).status(), 200);
    await page.getByLabel(names.code, { exact: true }).fill(messages.at(-1).code);
    await page.getByRole('button', { name: names.reset, exact: true }).click();
    await page.waitForURL(base + '/login');
    await page.getByRole('status').waitFor();
    await page.getByLabel(names.identity, { exact: true }).fill(email);
    await page.getByLabel(names.password, { exact: true }).fill('changed-browser-password');
    await page.getByRole('button', { name: names.login, exact: true }).click();
    await page.waitForURL(base + '/');
    await context.close();
  }
  const now = new Date().toISOString();
  await execute(
    'INSERT INTO h5_accounts (id,username,displayName,passwordHash,enabled,sessionVersion,remark,createdAt,updatedAt) VALUES (?,?,?,?,1,1,?,?,?)',
    [
      'browser-legacy',
      'browser.legacy',
      'Legacy',
      await hashPassword('legacy-password'),
      '',
      now,
      now,
    ],
  );
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 375, height: 844 },
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/login');
  await page.getByLabel('用户名或邮箱', { exact: true }).fill('browser.legacy');
  await page.getByLabel('密码', { exact: true }).fill('legacy-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL(base + '/');
  await page.getByRole('link', { name: '绑定邮箱', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('link', { name: '绑定邮箱', exact: true }).click();
  await page.getByLabel('邮箱', { exact: true }).fill('legacy.browser@example.test');
  await page.getByLabel('当前密码', { exact: true }).fill('legacy-password');
  const bindingCode = page.waitForResponse((r) => r.url().endsWith('/email/code'));
  await page.getByRole('button', { name: '获取验证码', exact: true }).click();
  assert.equal((await bindingCode).status(), 200);
  await page.getByLabel('邮箱验证码', { exact: true }).fill(messages.at(-1).code);
  await page.screenshot({ path: 'test-results/email-bind-mobile.png', fullPage: true });
  await page.getByRole('button', { name: '绑定邮箱', exact: true }).click();
  await page.waitForURL(base + '/');
  assert.equal(await page.getByRole('link', { name: '绑定邮箱', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'Browser checks passed: Chinese/English registration, email login, password recovery, legacy email binding, mobile/desktop layouts. Mail delivery was simulated.',
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
}
