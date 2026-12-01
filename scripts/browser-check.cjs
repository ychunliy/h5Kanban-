const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    timeout: 15000,
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const env = fs.readFileSync('.env', 'utf8');
  const adminPassword = env.match(/^ADMIN_PASSWORD=(.+)$/m)[1].trim();
  const folder = path.resolve('test-results');
  fs.mkdirSync(folder, { recursive: true });
  let accountId, testAssetId;
  try {
    await page.goto('http://127.0.0.1:3002');
    try {
      await page.waitForURL('**/login**');
    } catch (error) {
      console.log(
        'Navigation diagnostics:',
        page.url(),
        await page.locator('body').innerText(),
        errors,
      );
      await page.screenshot({ path: path.join(folder, 'navigation-error.png') });
      throw error;
    }
    await page.screenshot({ path: path.join(folder, 'login-desktop.png'), fullPage: true });
    await page.goto('http://127.0.0.1:3002/admin');
    await page.getByLabel('账号', { exact: true }).fill('admin');
    await page.getByLabel('密码', { exact: true }).fill(adminPassword);
    await page.getByRole('button', { name: '进入工作台' }).click();
    await page.getByRole('heading', { name: '素材列表' }).waitFor();
    await page.screenshot({ path: path.join(folder, 'admin-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: '上传素材', exact: true }).click();
    await page.getByRole('heading', { name: '上传新素材' }).waitFor();
    await page.getByRole('button', { name: '关闭编辑' }).click();
    const accountResponse = await context.request.post(
      'http://127.0.0.1:3002/api/admin/h5-accounts',
      {
        headers: { 'X-Requested-With': 'GRXMedia' },
        data: {
          username: `browser_${Date.now()}`,
          displayName: '浏览器检查账号',
          password: 'browser-check-password',
          enabled: true,
        },
      },
    );
    assert.equal(accountResponse.status(), 201);
    const account = await accountResponse.json();
    accountId = account.id;
    await page.goto('http://127.0.0.1:3002/admin/h5-accounts');
    await page.getByText(account.username, { exact: true }).waitFor();
    const row = page.locator('.asset-table tbody tr').filter({ hasText: account.username });
    await row.getByRole('button', { name: '查看密码', exact: true }).click();
    const passwordDialog = page.getByRole('dialog', { name: '查看密码', exact: true });
    await passwordDialog.waitFor();
    const revealedPassword = passwordDialog.getByLabel('密码', { exact: true });
    assert.equal(await revealedPassword.inputValue(), 'browser-check-password');
    await passwordDialog.getByRole('button', { name: '关闭', exact: true }).click();
    await passwordDialog.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.password-dialog input').nth(1).inputValue(), '');
    await page.getByRole('button', { name: '编辑账号 ' + account.username, exact: true }).click();
    const editor = page.getByRole('dialog', { name: '编辑登录信息', exact: true });
    await editor.waitFor();
    assert.equal(await editor.getByText('姓名 / 名称', { exact: true }).count(), 0);
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await page.screenshot({ path: path.join(folder, 'accounts-desktop.png'), fullPage: true });
    await page.goto('http://127.0.0.1:3002/login');
    await page.getByLabel('登录名', { exact: true }).fill(account.username);
    await page.getByLabel('密码', { exact: true }).fill('browser-check-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.waitForURL('http://127.0.0.1:3002/');
    await page.locator('.ref-home-card').first().waitFor();
    for (const width of [375, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const cards = page.locator('.ref-home-card');
      const videoBox = await cards.nth(0).boundingBox(),
        imageBox = await cards.nth(1).boundingBox();
      if (width < 768) {
        assert.ok(
          imageBox.y >= videoBox.y + videoBox.height + 15,
          'Phone home cards must stack vertically',
        );
        assert.equal(imageBox.x, videoBox.x);
        const searchBox = await page.locator('.ref-search').boundingBox(),
          refreshBox = await page.locator('.ref-refresh').boundingBox();
        assert.equal(searchBox.y, refreshBox.y, 'Phone search and refresh must share one row');
      } else {
        assert.equal(imageBox.y, videoBox.y, 'Desktop home cards must share one row');
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      if (width === 390)
        await page.screenshot({
          path: path.join(folder, 'home-mobile-reference.png'),
          fullPage: true,
        });
    }
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.screenshot({ path: path.join(folder, 'home-desktop.png'), fullPage: true });
    await page.getByLabel('搜索素材', { exact: true }).fill('horizon');
    await page.waitForURL('**/?q=horizon');
    await page.getByRole('heading', { name: 'Find your own horizon' }).waitFor();
    await page.screenshot({ path: path.join(folder, 'library-desktop.png'), fullPage: true });
    assert.equal(await page.locator('.asset-card').count(), 1);
    await page.getByLabel('搜索素材', { exact: true }).fill('');
    await page.waitForURL('http://127.0.0.1:3002/');
    await page.locator('.ref-home-card').first().waitFor();
    await page.locator('.category-card').first().click();
    await page.locator('.browse-card').first().waitFor();
    await page.locator('.browse-card').first().click();
    await page.waitForURL('**stage=series**');
    await page.locator('.browse-card').first().waitFor();
    await page.locator('.browse-card').first().click();
    await page.waitForURL('**stage=model**');
    await page.locator('.browse-card').first().waitFor();
    await page.locator('.browse-card').first().click();
    await page.locator('.asset-card').first().waitFor();
    const resultUrl = page.url();
    await page.screenshot({
      path: path.join(folder, 'reference-results-desktop.png'),
      fullPage: true,
    });
    for (const width of [375, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `Horizontal overflow at ${width}`,
      );
      if (width === 390)
        await page.screenshot({ path: path.join(folder, 'library-mobile.png'), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.asset-card').first().click();
    await page.getByRole('dialog').waitFor();
    await page.screenshot({ path: path.join(folder, 'detail-mobile.png'), fullPage: true });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.getByRole('button', { name: '关闭详情' }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.locator('.ref-stage-model').waitFor();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.locator('.ref-stage-series').waitFor();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.locator('.ref-stage-type').waitFor();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.locator('.ref-home-card').first().waitFor();
    await page.screenshot({ path: path.join(folder, 'home-mobile.png'), fullPage: true });
    await page.goto(resultUrl);
    await page.locator('.asset-card').first().waitFor();
    const testAssetName = `Browser classification ${Date.now()}`;
    const upload = await context.request.post('http://127.0.0.1:3002/api/admin/assets', {
      headers: { 'X-Requested-With': 'GRXMedia' },
      multipart: {
        name: testAssetName,
        kind: 'image',
        status: 'published',
        typeTags: '["Product","B-Roll"]',
        seriesTags: '["GR-Pro","Car Mount"]',
        modelTags: '["GR-MT7","PP20"]',
        file: {
          name: 'fixture.png',
          mimeType: 'image/png',
          buffer: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
            'base64',
          ),
        },
      },
    });
    assert.equal(upload.status(), 201);
    testAssetId = (await upload.json()).id;
    for (const scenario of [
      { width: 1440, type: 'Product', series: 'GR-Pro', model: 'GR-MT7' },
      { width: 390, type: 'B-Roll', series: 'Car Mount', model: 'PP20' },
    ]) {
      await page.setViewportSize({ width: scenario.width, height: 844 });
      await page.goto('http://127.0.0.1:3002');
      await page.getByRole('button', { name: /^Images\b/ }).click();
      for (const label of [scenario.type, scenario.series, scenario.model]) {
        await page
          .locator('.browse-card')
          .filter({ has: page.getByRole('heading', { name: label, exact: true }) })
          .click();
      }
      const card = page
        .locator('.asset-card')
        .filter({ has: page.getByRole('heading', { name: testAssetName, exact: true }) });
      await card.click();
      const detail = page.getByRole('dialog');
      await detail.getByText('GR-MT7、PP20', { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.getByRole('button', { name: '关闭详情' }).click();
    }
    await page.getByRole('button', { name: '退出素材库' }).click();
    await page.waitForURL('**/login');
    await page.screenshot({ path: path.join(folder, 'login-mobile.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log(
      'Browser checks passed: desktop and phone find the same published asset using different selected categories; login, search, detail, and responsive widths pass.',
    );
  } finally {
    if (testAssetId)
      await context.request.delete(`http://127.0.0.1:3002/api/admin/assets/${testAssetId}`, {
        headers: { 'X-Requested-With': 'GRXMedia' },
      });
    if (accountId)
      await context.request.delete(`http://127.0.0.1:3002/api/admin/h5-accounts/${accountId}`, {
        headers: { 'X-Requested-With': 'GRXMedia' },
      });
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
