const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);

(async () => {
  const base = process.env.MEDIA_WEB_URL || 'http://127.0.0.1:3001';
  const serviceKey = fs
    .readFileSync('.env', 'utf8')
    .match(/^ERP_SERVICE_KEY=(.+)$/m)?.[1]
    .trim();
  assert.ok(serviceKey, 'Configure the local ERP service key first.');
  const headers = { 'X-ERP-Service-Key': serviceKey, 'X-Requested-With': 'GRXMedia' };
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const suffix = Date.now(),
    username = `download_${suffix}`,
    name = `Download check ${suffix}`;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
    'base64',
  );
  let accountId, assetId;
  try {
    const account = await context.request.post(`${base}/api/admin/h5-accounts`, {
      headers,
      data: { username, password: '123456', enabled: true },
    });
    assert.equal(account.status(), 201);
    accountId = (await account.json()).id;
    const asset = await context.request.post(`${base}/api/admin/assets`, {
      headers,
      multipart: {
        name,
        kind: 'image',
        status: 'published',
        type: 'Product',
        series: 'GR-Pro',
        model: 'GR-MT11',
        file: { name: '下载 original.png', mimeType: 'image/png', buffer: png },
      },
    });
    assert.equal(asset.status(), 201);
    assetId = (await asset.json()).id;
    await page.goto(`${base}/login`);
    const logo = page
      .locator('.login-brand img, .auth-logo img, img[src*="grxplore-logo"]')
      .first();
    await logo.waitFor();
    assert.equal(await logo.evaluate((img) => img.complete && img.naturalWidth > 0), true);
    await page.getByLabel('登录名', { exact: true }).fill(username);
    await page.getByLabel('密码', { exact: true }).fill('123456');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.waitForURL(`${base}/`);
    await page.goto(`${base}/?q=${encodeURIComponent(name)}`);
    await page.getByRole('heading', { name, exact: true }).waitFor();
    await page.locator('.asset-card').click();
    const download = page.getByRole('button', { name: 'Download original', exact: true });
    const event = page.waitForEvent('download');
    await download.click();
    const saved = await event;
    assert.equal(saved.suggestedFilename(), '下载 original.png');
    assert.deepEqual(fs.readFileSync(await saved.path()), png);
    await page
      .getByRole('status')
      .getByText('Downloaded: 下载 original.png', { exact: true })
      .waitFor();
    fs.mkdirSync('test-results', { recursive: true });
    await page.screenshot({
      path: path.resolve(`test-results/download-${new URL(base).port}-success.png`),
      fullPage: true,
    });
    await page.getByRole('button', { name: '关闭下载提示' }).click();
    const endpoint = `**/api/assets/${assetId}/download`;
    for (const scenario of [
      { status: 401, serverMessage: '登录失效', message: '登录已失效，请重新登录后下载' },
      { status: 502, serverMessage: 'OSS 文件暂时无法读取', message: 'OSS 文件暂时无法读取' },
    ]) {
      await page.route(endpoint, (route) =>
        route.fulfill({ status: scenario.status, json: { message: scenario.serverMessage } }),
      );
      await download.click();
      await page.getByRole('alert').getByText(scenario.message, { exact: true }).waitFor();
      assert.equal(
        await page.getByRole('status').count(),
        0,
        'Failures must not show a success notice',
      );
      assert.equal(await download.isEnabled(), true);
      await page.unroute(endpoint);
    }
    await page.route(endpoint, (route) => route.abort('failed'));
    await download.click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByRole('status').count(), 0);
    assert.equal(await download.isEnabled(), true);
    await page.unroute(endpoint);
    await page.getByRole('button', { name: '关闭下载提示' }).click();
    let requests = 0;
    await page.route(endpoint, async (route) => {
      requests++;
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.fulfill({ contentType: 'image/png', body: png });
    });
    const delayedDownload = page.waitForEvent('download');
    await download.click();
    const busy = page.getByRole('button', { name: 'Downloading…', exact: true });
    assert.equal(await busy.isDisabled(), true);
    await busy.evaluate((button) => button.click());
    const delayed = await delayedDownload;
    assert.deepEqual(fs.readFileSync(await delayed.path()), png);
    assert.equal(requests, 1, 'Repeated clicks must not duplicate a download');
    await page.getByRole('status').waitFor();
    for (const width of [375, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      `Download checks passed at ${base}: compiled Vue page, login, logo, original bytes and Unicode filename, green notice, HTTP/network failure feedback, busy state, duplicate prevention and responsive widths.`,
    );
  } finally {
    try {
      if (assetId)
        assert.equal(
          (
            await context.request.delete(`${base}/api/admin/assets/${assetId}`, { headers })
          ).status(),
          200,
        );
      if (accountId)
        assert.equal(
          (
            await context.request.delete(`${base}/api/admin/h5-accounts/${accountId}`, { headers })
          ).status(),
          200,
        );
    } finally {
      await browser.close();
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
