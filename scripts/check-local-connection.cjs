const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const assert = require('node:assert/strict');
const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);

(async () => {
  const erp = process.argv[2];
  if (!erp) throw new Error('Pass local ERP repository root.');
  const requireERP = createRequire(path.resolve(erp, 'backend/package.json'));
  const env = Object.fromEntries(
    fs
      .readFileSync(path.join(erp, 'backend/.env'), 'utf8')
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i), line.slice(i + 1).trim()];
      }),
  );
  const secret = process.env.JWT_SECRET || env.JWT_SECRET;
  if (!secret) throw new Error('Local ERP JWT_SECRET must be configured.');
  const token = requireERP('jsonwebtoken').sign(
    { id: 999999, username: 'local-connectivity-check', role: 'super_admin', department_id: null },
    secret,
    { expiresIn: '5m' },
  );
  const base = 'http://127.0.0.1:5174',
    h5 = 'http://127.0.0.1:5173';
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addInitScript((token) => {
    localStorage.setItem('token', token);
    localStorage.setItem(
      'userInfo',
      JSON.stringify({ role: 'super_admin', username: 'local-connectivity-check' }),
    );
  }, token);
  const headers = { Authorization: `Bearer ${token}` };
  const accounts = [],
    assets = [],
    failures = [],
    errors = [];
  const folder = path.resolve('test-results');
  fs.mkdirSync(folder, { recursive: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const watch = (page) => {
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.url().includes('/api/') && response.status() >= 400)
        failures.push({ path: new URL(response.url()).pathname, status: response.status() });
    });
  };
  watch(page);
  const waitResponse = (pathname, method = 'GET', status = 200) =>
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === pathname &&
        response.request().method() === method &&
        response.status() === status,
    );
  const field = (label) =>
    page
      .locator('.el-dialog .el-form-item')
      .filter({ has: page.locator('.el-form-item__label').getByText(label, { exact: true }) });
  const choose = async (label, value) => {
    await field(label).locator('.el-select__wrapper').click();
    await page
      .locator('.el-select-dropdown:visible .el-select-dropdown__item')
      .filter({ hasText: value })
      .getByText(value, { exact: true })
      .click();
    await field(label).locator('.el-form-item__label').click();
  };
  const suffix = Date.now();
  const username = `local_erp_${suffix}`,
    selfName = `local_self_${suffix}`,
    assetName = `Local connection ${suffix}`;
  let viewerContext;
  try {
    const materialLoad = waitResponse('/api/media-admin/assets');
    await page.goto(`${base}/materials`);
    await materialLoad;
    const accountLoad = waitResponse('/api/media-admin/h5-accounts');
    await page.goto(`${base}/h5-login-info`);
    await accountLoad;
    await page.getByRole('button', { name: '新增登录账号', exact: true }).click();
    await field('登录名（至少3位）').getByRole('textbox').fill(username);
    await field('密码（至少6位）').locator('input').fill('123456');
    const created = waitResponse('/api/media-admin/h5-accounts', 'POST', 201);
    await page.getByRole('button', { name: '保存', exact: true }).click();
    accounts.push((await (await created).json()).id);
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByText(username, { exact: true }).waitFor();
    const accountRow = page.locator('.el-table__body tr').filter({ hasText: username });
    const viewPassword = async (expected) => {
      await accountRow.getByRole('button', { name: '查看密码', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: '查看密码', exact: true });
      await dialog.waitFor();
      const inputs = dialog.locator('input');
      assert.equal(await inputs.nth(0).inputValue(), username);
      assert.equal(await inputs.nth(1).inputValue(), expected);
      await dialog.getByRole('button', { name: '关闭', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(
        await page
          .locator('.el-dialog input[readonly]')
          .evaluateAll((inputs) => inputs.every((input) => input.value === '')),
        true,
      );
      assert.ok(!(await page.locator('body').innerText()).includes(expected));
    };
    await viewPassword('123456');
    await accountRow.getByRole('button', { name: '编辑 / 重置密码', exact: true }).click();
    await field('重置密码（留空不修改）').locator('input').fill('234567');
    const reset = waitResponse(`/api/media-admin/h5-accounts/${accounts[0]}`, 'PATCH');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await reset;
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await viewPassword('234567');
    await page.screenshot({
      path: path.join(folder, 'connected-erp-accounts.png'),
      fullPage: true,
    });

    viewerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const viewer = await viewerContext.newPage();
    viewer.setDefaultTimeout(12000);
    watch(viewer);
    await viewer.goto(`${h5}/login`);
    await viewer.getByLabel('登录名', { exact: true }).fill(username);
    await viewer.getByLabel('密码', { exact: true }).fill('234567');
    await viewer.getByRole('button', { name: '登录', exact: true }).click();
    await viewer.waitForURL(`${h5}/`);
    await viewer.getByRole('button', { name: '退出素材库' }).click();
    await viewer.waitForURL('**/login');
    await viewer.goto(`${h5}/register`);
    await viewer.getByLabel('登录名', { exact: true }).fill(selfName);
    await viewer.getByLabel('密码', { exact: true }).fill('654321');
    const registered = viewer.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/viewer/register' &&
        response.request().method() === 'POST',
    );
    await viewer.getByRole('button', { name: '注册', exact: true }).click();
    const registration = await registered;
    assert.equal(registration.status(), 201);
    accounts.push((await registration.json()).user.id);
    await viewer.waitForURL(`${h5}/`);
    const userSearch = waitResponse('/api/media-admin/h5-accounts');
    await page.getByPlaceholder('搜索登录名').fill(selfName);
    await page.getByRole('button', { name: '查询', exact: true }).click();
    await userSearch;
    await page.getByText(selfName, { exact: true }).waitFor();

    const materialReload = waitResponse('/api/media-admin/assets');
    await page.goto(`${base}/materials`);
    await materialReload;
    const metadata = waitResponse('/api/media-admin/metadata-options');
    const products = waitResponse('/api/products');
    await page.getByRole('button', { name: '上传素材', exact: true }).click();
    await Promise.all([metadata, products]);
    assert.equal(await page.locator('.el-dialog input[type=file]').count(), 1);
    assert.equal(await page.getByText('视频封面（可选，10MB以内）', { exact: true }).count(), 0);
    await page
      .locator('.el-dialog input[type=file]')
      .first()
      .setInputFiles({
        name: 'connectivity.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
          'base64',
        ),
      });
    await field('Product / 素材名称').getByRole('textbox').fill(assetName);
    await choose('Type / 内容类型', 'Product');
    await choose('Series / 系列', 'GR-Pro');
    await page.waitForFunction(() => !document.querySelector('.el-dialog .el-select__loading'));
    await choose('Model / 型号', 'GR-MT11');
    assert.equal(await field('关联 ERP 产品').count(), 0);
    assert.equal(await field('Creator / 创作者').count(), 0);
    for (const [label, value] of [
      ['SKU', 'MANUAL-SKU-001'],
      ['Platform / 平台', 'IG'],
      ['Vehicle Brand Model / 车辆型号', 'Test model'],
      ['License Term / 授权期限', '2026-2027'],
    ]) {
      assert.equal(await field(label).getByRole('combobox').count(), 0);
      await field(label).getByRole('textbox').fill(value);
    }
    const choices = {
      'Source Type / 来源类型': ['CTR', 'CTR-EDIT'],
      'Theme / 主题': ['REVIEW', 'INSTALLATION'],
      'Source / 来源': ['RAW', 'MIXED'],
      'Aspect ratio / 画幅比例': ['9:16', '16:9'],
      'Vehicle Brand / 车辆品牌': ['BMW', 'KTM'],
      'Commercial Use Status / 商用状态': ['Permitted', 'Social Media Only'],
    };
    const dictionaries = await (
      await context.request.get(`${base}/api/media-admin/metadata-options`, { headers })
    ).json();
    assert.deepEqual(dictionaries.sourceType, [
      'OFF',
      'CTR',
      'CTR-EDIT',
      'CTR-MIX',
      'BRAND-MIX',
      'RAW',
      'ADS',
    ]);
    assert.ok(dictionaries.theme.includes('QUICK_RELEASE'));
    assert.ok(dictionaries.source.includes('OFF'));
    assert.deepEqual(dictionaries.series, [
      'GR-Pro',
      'GR-Ultra',
      'GR-Air',
      'Accessory',
      'Phone Case',
      'Car Mount',
    ]);
    assert.deepEqual(dictionaries.aspectRatio.slice(0, 2), ['9:16', '16:9']);
    assert.deepEqual(dictionaries.vehicleBrand.slice(0, 2), ['BMW', 'KTM']);
    assert.deepEqual(dictionaries.commercialUseStatus.slice(0, 2), [
      'Permitted',
      'Social Media Only',
    ]);
    for (const [label, values] of Object.entries(choices))
      for (const value of values) {
        const input = field(label).getByRole('combobox');
        await input.fill(value);
        await page
          .locator('.el-select-dropdown:visible .el-select-dropdown__item')
          .getByText(value, { exact: true })
          .click();
        await input.press('Escape');
      }
    await field('Product / 素材名称').getByRole('textbox').focus();
    await page.screenshot({
      path: path.join(folder, 'connected-erp-material-fields.png'),
      fullPage: true,
    });
    const uploaded = waitResponse('/api/media-admin/assets', 'POST', 201);
    await page.getByRole('button', { name: '保存并发布', exact: true }).click();
    const uploadedAsset = await (await uploaded).json();
    assets.push(uploadedAsset.id);
    const expected = {
      sourceTypeTags: ['CTR', 'CTR-EDIT'],
      themeTags: ['REVIEW', 'INSTALLATION'],
      sourceTags: ['RAW', 'MIXED'],
      aspectRatioTags: ['9:16', '16:9'],
      vehicleBrandTags: ['BMW', 'KTM'],
      commercialUseStatusTags: ['Permitted', 'Social Media Only'],
      licenseTerm: '2026-2027',
      vehicleBrandModel: 'Test model',
      sku: 'MANUAL-SKU-001',
      platform: 'IG',
      operatorName: 'local-connectivity-check',
    };
    for (const [key, value] of Object.entries(expected))
      assert.deepEqual(uploadedAsset[key], value, key);
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByText(assetName, { exact: true }).first().waitFor();
    const assetRow = page.locator('.el-table__body tr').filter({ hasText: assetName }).first();
    assert.ok((await assetRow.innerText()).includes('local-connectivity-check'));
    await assetRow.getByRole('button', { name: '编辑', exact: true }).click();
    for (const [label, values] of Object.entries(choices))
      assert.deepEqual(await field(label).locator('.el-tag__content').allTextContents(), values);
    assert.equal(await field('SKU').getByRole('textbox').inputValue(), 'MANUAL-SKU-001');
    await page.getByRole('button', { name: '取消', exact: true }).click();
    const preview = await context.request.get(
      `${base}/api/media-admin${uploadedAsset.url.replace('/media/', '/file/')}`,
      { headers },
    );
    assert.equal(preview.status(), 200);
    await page.screenshot({
      path: path.join(folder, 'connected-erp-materials.png'),
      fullPage: true,
    });
    await viewer.goto(`${h5}/?q=${encodeURIComponent(assetName)}`);
    await viewer.getByRole('heading', { name: assetName, exact: true }).waitFor();
    await viewer.locator('.asset-card').click();
    await viewer.getByRole('dialog').waitFor();
    const detailFields = {
      'SOURCE TYPE': 'CTR、CTR-EDIT',
      THEME: 'REVIEW、INSTALLATION',
      SOURCE: 'RAW、MIXED',
      'ASPECT RATIO': '9:16、16:9',
      'VEHICLE BRAND': 'BMW、KTM',
      'VEHICLE BRAND MODEL': 'Test model',
      'COMMERCIAL USE STATUS': 'Permitted、Social Media Only',
      'LICENSE TERM': '2026-2027',
    };
    for (const [label, value] of Object.entries(detailFields))
      assert.equal(
        await viewer
          .locator('.ref-detail-fields div')
          .filter({ has: viewer.locator('dt').getByText(label, { exact: true }) })
          .locator('dd')
          .innerText(),
        value,
      );
    assert.equal(
      await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    assert.deepEqual(await viewer.locator('.ref-detail-fields dt').allTextContents(), [
      'PRODUCT',
      'SOURCE TYPE',
      'TYPE',
      'SERIES',
      'MODEL',
      'SKU',
      'IMAGE',
      'PLATFORM',
      'THEME',
      'SOURCE',
      'ASPECT RATIO',
      'VEHICLE BRAND',
      'VEHICLE BRAND MODEL',
      'COMMERCIAL USE STATUS',
      'LICENSE TERM',
    ]);
    assert.ok(!(await viewer.getByRole('dialog').innerText()).includes('local-connectivity-check'));
    const mobileFont = await viewer
      .locator('.ref-detail-fields dd')
      .first()
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    assert.equal(
      await viewer.locator('.ref-original-link').getAttribute('href'),
      `${h5}${uploadedAsset.url}`,
    );
    const downloadPromise = viewer.waitForEvent('download');
    await viewer.getByRole('button', { name: 'Download original', exact: true }).click();
    const downloaded = await downloadPromise;
    assert.equal(downloaded.suggestedFilename(), 'connectivity.png');
    assert.deepEqual(
      fs.readFileSync(await downloaded.path()),
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
        'base64',
      ),
    );
    await viewer
      .getByRole('status')
      .getByText('Downloaded: connectivity.png', { exact: true })
      .waitFor();
    await viewer.screenshot({
      path: path.join(folder, 'connected-h5-material.png'),
      fullPage: true,
    });
    await viewer.setViewportSize({ width: 1440, height: 1000 });
    const pcFont = await viewer
      .locator('.ref-detail-fields dd')
      .first()
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    assert.equal(mobileFont, pcFont + 2);
    for (const width of [375, 390, 768, 1440]) {
      await viewer.setViewportSize({ width, height: 1000 });
      assert.equal(
        await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      assert.equal(
        await viewer.getByRole('dialog').evaluate((node) => node.scrollWidth <= node.clientWidth),
        true,
      );
    }
    await viewer.screenshot({
      path: path.join(folder, 'connected-pc-material.png'),
      fullPage: true,
    });
    await viewer.getByRole('button', { name: '关闭详情', exact: true }).click();
    const published = await (
      await context.request.get(`${base}/api/media-admin/assets?pageSize=50`, { headers })
    ).json();
    const demo = published.items.find((item) => item.demo && item.status === 'published');
    if (demo) {
      await viewer.goto(`${h5}/?q=${encodeURIComponent(demo.name)}`);
      await viewer.getByRole('heading', { name: demo.name, exact: true }).waitFor();
      await viewer.locator('.asset-card').first().click();
      await viewer.getByRole('dialog').waitFor();
      assert.equal(
        await viewer.getByRole('button', { name: 'Download original', exact: true }).isDisabled(),
        true,
      );
      assert.ok(
        (await viewer.locator('.ref-original').innerText()).includes('演示素材没有可下载的原文件'),
      );
      await viewer.screenshot({
        path: path.join(folder, 'connected-demo-download.png'),
        fullPage: true,
      });
    }
    const aliasLogin = await context.request.post('http://localhost:5173/api/viewer/login', {
      headers: { Origin: 'http://localhost:5173', 'X-Requested-With': 'GRXMedia' },
      data: { username, password: '234567' },
      timeout: 10000,
    });
    assert.equal(aliasLogin.status(), 200);
    assert.deepEqual(failures, []);
    assert.deepEqual(errors, []);
    console.log(
      'Live local connection passed: ERP accounts, H5 login and registration, fixed series, metadata multi-select, automatic operator, saved field order, cover upload removed, original file download with byte and success notice checks, mobile fonts +2px, responsive layout, and demo download state. No mocked API responses.',
    );
  } finally {
    const cleanup = [];
    try {
      for (const [resource, ids] of [
        ['assets', assets],
        ['h5-accounts', accounts],
      ])
        for (const id of ids) {
          try {
            const result = await context.request.delete(
              `${base}/api/media-admin/${resource}/${id}`,
              { headers, timeout: 10000 },
            );
            assert.equal(result.status(), 200);
          } catch (error) {
            cleanup.push(`${resource}/${id}: ${error.message}`);
          }
        }
    } finally {
      await browser.close();
    }
    if (cleanup.length) throw new Error(`Test cleanup incomplete: ${cleanup.join('; ')}`);
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
