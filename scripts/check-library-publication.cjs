const { chromium } = require(
  process.env.PLAYWRIGHT_PACKAGE ||
    'C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const dist = path.resolve('dist');
  const server = http
    .createServer((req, res) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const file = pathname.startsWith('/assets/')
        ? path.join(dist, 'assets', path.basename(pathname))
        : path.join(dist, 'index.html');
      res.setHeader(
        'Content-Type',
        file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
      );
      res.end(fs.readFileSync(file));
    })
    .listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let onlyUnclassified = false;
  const unclassified = {
    id: 'unclassified',
    name: 'Unclassified image',
    kind: 'image',
    typeTags: [],
    seriesTags: [],
    modelTags: [],
    coverUrl: '',
    demo: false,
  };
  const classified = {
    ...unclassified,
    id: 'classified',
    name: 'Product image',
    typeTags: ['Product'],
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let data;
    if (url.pathname === '/api/viewer/session') data = { authenticated: true };
    else {
      const items = (onlyUnclassified ? [unclassified] : [unclassified, classified]).filter(
        (item) =>
          !url.searchParams.get('type') || item.typeTags.includes(url.searchParams.get('type')),
      );
      if (url.pathname === '/api/catalog')
        data = {
          total: items.length,
          images: items.length,
          videos: 0,
          types: items.includes(classified) ? [{ name: 'Product', count: 1 }] : [],
          series: [],
          models: [],
          demo: false,
        };
      else if (url.pathname === '/api/assets')
        data = { items, total: items.length, page: 1, pageSize: 12 };
      else throw new Error(`Unexpected fixture endpoint: ${url.pathname}`);
    }
    await route.fulfill({ json: data });
  });
  try {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      onlyUnclassified = false;
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.getByRole('button', { name: 'Images 2 assets', exact: true }).click();
      await page.getByRole('button', { name: '2 All assets', exact: true }).click();
      await page.locator('.ref-asset').nth(1).waitFor();
      assert.equal(await page.locator('.ref-asset').count(), 2);
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await page.getByRole('heading', { name: 'SELECT TYPE', exact: true }).waitFor();
      await page.getByRole('button', { name: '1 Product', exact: true }).click();
      await page.getByRole('heading', { name: 'SELECT SERIES', exact: true }).waitFor();
      await page.getByRole('button', { name: '1 All assets', exact: true }).click();
      await page.locator('.ref-asset').waitFor();
      assert.equal(await page.locator('.ref-asset').count(), 1);
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await page.getByRole('heading', { name: 'SELECT SERIES', exact: true }).waitFor();
      onlyUnclassified = true;
      await page.goto(`http://127.0.0.1:${server.address().port}/?kind=image&stage=type`);
      await page.getByRole('button', { name: '1 All assets', exact: true }).click();
      await page.getByRole('heading', { name: 'Unclassified image', exact: true }).waitFor();
      assert.equal(await page.locator('.ref-empty').count(), 0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false);
      fs.mkdirSync('test-results', { recursive: true });
      await page.screenshot({
        path: `test-results/published-unclassified-${width}.png`,
        fullPage: true,
      });
    }
    assert.deepEqual(errors, []);
    console.log(
      'H5 and PC browser checks passed: All assets includes unclassified records, filters and Back preserve scope, and mobile has no horizontal overflow.',
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
