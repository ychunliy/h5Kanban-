const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const dist = path.resolve(process.argv[2], 'frontend/dist');
  const server = http
    .createServer((req, res) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const file = pathname.startsWith('/assets/')
        ? path.join(dist, path.basename('assets'), path.basename(pathname))
        : path.join(dist, 'index.html');
      if (!fs.existsSync(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        'Content-Type',
        file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
      );
      res.end(fs.readFileSync(file));
    })
    .listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await context.addInitScript(() => {
    localStorage.setItem('token', 'local-browser-fixture');
    localStorage.setItem(
      'userInfo',
      JSON.stringify({ username: 'Preview admin', role: 'super_admin' }),
    );
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requests = [],
    writes = [],
    uploads = [];
  let publications = 0;
  // Fixture responses exercise real ERP components without reading a production database.
  const productRows = Array.from({ length: 51 }, (_, i) => ({
    id: i + 1,
    product_name: `Fixture product ${i + 1}`,
    series: 'GR-Pro',
    model: `GR-MT${i + 1}`,
    sku: `SKU-${i + 1}`,
  }));
  const asset = {
    id: 'fixture-asset',
    name: 'GRX_CTR_IG_sample.png',
    originalName: 'GRX_CTR_IG_sample.png',
    kind: 'image',
    typeTags: ['Lifestyle'],
    seriesTags: ['GR-Pro'],
    modelTags: ['GR-MT51'],
    sourceTypeTags: ['CTR'],
    themeTags: ['RIDING'],
    sourceTags: ['RAW'],
    aspectRatioTags: [],
    vehicleBrandTags: [],
    vehicleBrandModel: '',
    commercialUseStatusTags: [],
    licenseTerm: '',
    operatorName: 'Preview admin',
    sku: 'SKU-51',
    platform: 'IG',
    creator: 'fixture.rider',
    status: 'published',
    demo: false,
    createdAt: new Date().toISOString(),
    url: '/media/fixture.png',
    coverUrl: '/media/fixture.png',
  };
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      pathname = url.pathname;
    requests.push({ pathname, search: url.search, method: req.method() });
    let data;
    if (pathname === '/api/products') {
      const rows =
        url.searchParams.get('series') === 'GR-Ultra'
          ? [
              {
                id: 90,
                product_name: 'Ultra fixture',
                series: 'GR-Ultra',
                model: 'GR-MW65',
                sku: 'ULTRA-65',
              },
            ]
          : productRows;
      const p = Number(url.searchParams.get('page') || 1),
        size = Number(url.searchParams.get('pageSize') || 50);
      data = {
        code: 200,
        data: { list: rows.slice((p - 1) * size, p * size), total: rows.length },
      };
    } else if (pathname === '/api/product-series')
      data = {
        code: 200,
        data: [
          { id: 1, name: 'GR-Pro' },
          { id: 2, name: 'GR-Ultra' },
        ],
      };
    else if (pathname === '/api/media-admin/metadata-options')
      data = {
        type: ['Product', 'Lifestyle', 'B-Roll'],
        series: ['GR-Air', 'Car Mount', 'Unwanted custom series'],
        model: ['GR-MT6-L', 'PP20'],
        sku: [],
        platform: ['IG', 'Fixture platform'],
        creator: ['fixture.rider'],
        theme: ['RIDING', 'REVIEW'],
        source: ['RAW', 'MIXED'],
        sourceType: ['CTR', 'RAW'],
        aspectRatio: ['9:16', '16:9'],
        vehicleBrand: ['BMW', 'KTM'],
        commercialUseStatus: ['Permitted', 'Social Media Only'],
      };
    else if (pathname === '/api/media-admin/assets' && req.method() === 'GET')
      data = { items: [asset], total: 1, page: 1, pageSize: 12 };
    else if (pathname === '/api/media-admin/assets' && req.method() === 'POST') {
      uploads.push(req.postDataBuffer());
      data = asset;
    } else if (pathname === '/api/media-admin/assets/publish-all' && req.method() === 'POST') {
      publications++;
      data = { published: asset.status === 'draft' ? 1 : 0 };
      asset.status = 'published';
    } else if (pathname === '/api/media-admin/assets/fixture-asset' && req.method() === 'PATCH') {
      const body = req.postDataJSON();
      writes.push(body);
      Object.assign(asset, body);
      data = asset;
    } else {
      await route.fulfill({
        status: 404,
        json: { message: `Unexpected fixture endpoint: ${pathname}` },
      });
      return;
    }
    await route.fulfill({ json: data });
  });
  const field = (label) =>
    page
      .locator('.el-dialog .el-form-item')
      .filter({ has: page.locator('.el-form-item__label').getByText(label, { exact: true }) });
  const choose = async (label, value) => {
    const input = field(label).getByRole('combobox');
    await input.fill(value);
    const listId = await input.getAttribute('aria-controls');
    await page
      .locator(`[id="${listId}"]`)
      .getByRole('option', { name: value, exact: true })
      .click();
    await input.press('Escape');
    await field(label).locator('.el-form-item__label').click();
  };
  const tags = (label) => field(label).locator('.el-tag__content').allTextContents();
  const waitForOptions = () =>
    page.waitForFunction(() => !document.querySelector('.el-dialog .el-select__loading'));
  try {
    await page.goto(`${base}/materials`);
    await page.getByRole('heading', { name: '素材管理' }).waitFor();
    const expectedHeaders = [
      'Product / 素材名称',
      'Source Type / 来源类型',
      'Type / 内容类型',
      'Series / 系列',
      'Model / 型号',
      'SKU',
      'Video / 图片链接',
      'Platform / 平台',
      '操作人',
      'Theme / 主题',
      'Source / 来源',
      'Aspect ratio / 画幅比例',
      'Vehicle Brand / 车辆品牌',
      'Vehicle Brand Model / 车辆型号',
      'Commercial Use Status / 商用状态',
      'License Term / 授权期限',
      'Status / 发布状态',
      '操作',
    ];
    assert.deepEqual(
      await page.locator('.el-table__header-wrapper th .cell').allTextContents(),
      expectedHeaders,
    );
    await page.getByRole('button', { name: '编辑', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    await waitForOptions();
    assert.ok(
      requests.some((req) => req.pathname === '/api/products' && req.search.includes('page=2')),
      'Product options must load the second page',
    );
    assert.ok(!requests.some((req) => req.pathname === '/api/product-series'));
    assert.equal(await field('Creator / 创作者').count(), 0);
    const namePreview = field('Product / 素材名称（自动生成）').getByRole('textbox');
    assert.equal(await namePreview.getAttribute('readonly'), '');
    assert.equal(
      await namePreview.inputValue(),
      'CTR_Lifestyle_GR-Pro_GR-MT51_SKU-51_IG_RIDING_RAW',
    );
    const seriesInput = field('Series / 系列').getByRole('combobox');
    assert.deepEqual(await tags('Series / 系列'), ['GR-Pro']);
    await seriesInput.fill('Unwanted custom series');
    await page.locator('.el-select-dropdown:visible .el-select-dropdown__empty').waitFor();
    await seriesInput.press('Enter');
    await seriesInput.press('Escape');
    assert.deepEqual(await tags('Series / 系列'), ['GR-Pro']);
    await seriesInput.fill('');
    await seriesInput.click();
    const listId = await seriesInput.getAttribute('aria-controls');
    assert.deepEqual(await page.locator(`[id="${listId}"]`).getByRole('option').allTextContents(), [
      'GR-Pro',
      'GR-Ultra',
      'GR-Air',
      'Accessory',
      'Phone Case',
      'Car Mount',
    ]);
    await seriesInput.press('Escape');
    await choose('Type / 内容类型', 'B-Roll');
    await choose('Series / 系列', 'GR-Ultra');
    await waitForOptions();
    await choose('Model / 型号', 'GR-MW65');
    await choose('Model / 型号', 'PP20');
    await choose('Model / 型号', 'GR-MT51');
    await choose('Model / 型号', 'GR-MT51');
    const modelInput = field('Model / 型号').getByRole('combobox');
    await modelInput.fill('Custom model');
    await modelInput.press('Enter');
    await modelInput.press('Escape');
    assert.equal(await field('关联 ERP 产品').count(), 0);
    await field('SKU').getByRole('textbox').fill('ULTRA-65');
    assert.deepEqual(await tags('Type / 内容类型'), ['Lifestyle', 'B-Roll']);
    assert.deepEqual(await tags('Series / 系列'), ['GR-Pro', 'GR-Ultra']);
    assert.deepEqual(
      new Set(await tags('Model / 型号')),
      new Set(['GR-MT51', 'GR-MW65', 'PP20', 'Custom model']),
    );
    await field('Platform / 平台').getByRole('textbox').fill('Fixture platform');
    await field('Vehicle Brand Model / 车辆型号').getByRole('textbox').fill('Vehicle model');
    await field('License Term / 授权期限').getByRole('textbox').fill('2026-2027');
    for (const [label, values] of Object.entries({
      'Aspect ratio / 画幅比例': ['9:16', '16:9'],
      'Vehicle Brand / 车辆品牌': ['BMW', 'KTM'],
      'Commercial Use Status / 商用状态': ['Permitted', 'Social Media Only'],
    }))
      for (const value of values) await choose(label, value);
    await choose('Theme / 主题', 'REVIEW');
    await choose('Source / 来源', 'MIXED');
    await choose('Source Type / 来源类型', 'RAW');
    const expectedName =
      'CTR+RAW_Lifestyle+B-Roll_GR-Pro+GR-Ultra_GR-MW65+PP20+GR-MT51+Custom-model_ULTRA-65_Fixture-platform_RIDING+REVIEW_RAW+MIXED_9x16+16x9_BMW+KTM_Vehicle-model_Permitted+Social-Media-Only';
    assert.equal(await namePreview.inputValue(), expectedName);
    await field('License Term / 授权期限').getByRole('textbox').fill('Does not affect the name');
    assert.equal(await namePreview.inputValue(), expectedName);
    await field('License Term / 授权期限').getByRole('textbox').fill('2026-2027');
    const folder = path.resolve('test-results');
    fs.mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: path.join(folder, 'erp-material-options.png'), fullPage: true });
    await page.getByRole('button', { name: '保存并发布' }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].name, expectedName);
    assert.ok((await page.locator('.el-table__body-wrapper').innerText()).includes(expectedName));
    assert.deepEqual(writes[0].typeTags, ['Lifestyle', 'B-Roll']);
    assert.deepEqual(writes[0].seriesTags, ['GR-Pro', 'GR-Ultra']);
    assert.deepEqual(
      new Set(writes[0].modelTags),
      new Set(['GR-MT51', 'GR-MW65', 'PP20', 'Custom model']),
    );
    assert.equal(writes[0].sku, 'ULTRA-65');
    assert.equal(writes[0].platform, 'Fixture platform');
    assert.deepEqual(writes[0].sourceTags, ['RAW', 'MIXED']);
    assert.deepEqual(writes[0].themeTags, ['RIDING', 'REVIEW']);
    assert.deepEqual(writes[0].sourceTypeTags, ['CTR', 'RAW']);
    assert.equal(writes[0].vehicleBrandModel, 'Vehicle model');
    assert.deepEqual(writes[0].aspectRatioTags, ['9:16', '16:9']);
    assert.deepEqual(writes[0].vehicleBrandTags, ['BMW', 'KTM']);
    assert.deepEqual(writes[0].commercialUseStatusTags, ['Permitted', 'Social Media Only']);
    assert.equal(writes[0].licenseTerm, '2026-2027');
    assert.ok(!('creator' in writes[0]));
    assert.ok(!('operatorName' in writes[0]));
    await page.getByRole('button', { name: '编辑', exact: true }).click();
    assert.equal(await namePreview.inputValue(), expectedName);
    assert.deepEqual(await tags('Type / 内容类型'), writes[0].typeTags);
    assert.deepEqual(await tags('Series / 系列'), writes[0].seriesTags);
    assert.deepEqual(await tags('Model / 型号'), writes[0].modelTags);
    assert.equal(await field('SKU').getByRole('textbox').inputValue(), 'ULTRA-65');
    assert.deepEqual(await tags('Theme / 主题'), ['RIDING', 'REVIEW']);
    assert.deepEqual(await tags('Commercial Use Status / 商用状态'), [
      'Permitted',
      'Social Media Only',
    ]);
    assert.equal(
      await field('License Term / 授权期限').getByRole('textbox').inputValue(),
      '2026-2027',
    );
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    // Incomplete classification must not open the editor or block direct publication.
    asset.typeTags = [];
    asset.seriesTags = [];
    asset.modelTags = [];
    await page.getByRole('button', { name: '下架', exact: true }).click();
    await page.getByRole('button', { name: '发布', exact: true }).waitFor();
    assert.equal(asset.status, 'draft');
    assert.equal(await page.getByRole('dialog').count(), 0);
    await page.getByRole('button', { name: '发布', exact: true }).click();
    await page.getByRole('button', { name: '下架', exact: true }).waitFor();
    assert.equal(asset.status, 'published');
    assert.deepEqual(writes.at(-1), { status: 'published' });
    assert.equal(await page.getByRole('dialog').count(), 0);
    await page.getByRole('button', { name: '编辑', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    assert.deepEqual(await tags('Type / 内容类型'), []);
    assert.deepEqual(await tags('Series / 系列'), []);
    assert.deepEqual(await tags('Model / 型号'), []);
    assert.equal(await field('SKU').getByRole('textbox').inputValue(), 'ULTRA-65');
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '下架', exact: true }).click();
    await page.getByRole('button', { name: '发布', exact: true }).waitFor();
    await page.getByRole('button', { name: '全部发布', exact: true }).click();
    await page.getByRole('button', { name: '下架', exact: true }).waitFor();
    assert.equal(publications, 1);
    assert.equal(asset.status, 'published');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.ok(!(await page.locator('.materials').innerText()).includes('草稿'));
    await page.getByRole('tab', { name: 'Videos 视频' }).click();
    assert.ok(
      requests.some(
        (req) => req.pathname === '/api/media-admin/assets' && req.search.includes('kind=video'),
      ),
    );
    await page.getByRole('button', { name: '上传素材', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await namePreview.inputValue(), 'Lifestyle');
    await page.locator('.el-dialog input[type="file"]').setInputFiles({
      name: 'raw-original.png.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
        'base64',
      ),
    });
    assert.equal(await namePreview.inputValue(), 'Lifestyle');
    await choose('Source Type / 来源类型', 'CTR');
    assert.equal(await namePreview.inputValue(), 'CTR_Lifestyle');
    await page.getByRole('button', { name: '保存并发布', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(uploads.length, 1);
    assert.match(uploads[0].toString(), /name="name"\r\n\r\nCTR_Lifestyle\r\n/);
    assert.match(uploads[0].toString(), /filename="raw-original\.png\.png"/);
    assert.deepEqual(errors, []);
    console.log(
      'ERP browser checks passed: live readonly name preview, ordered multi-select and blank fields, edit/save/list backfill, multipart upload naming, unchanged license/status behavior, and publication actions.',
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
