import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedRegistration } from './helpers/registration.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-publication-test-'));
process.env.SQLITE_PATH = path.join(folder, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(folder, 'uploads');
process.env.DB_CLIENT = 'sqlite';
process.env.MEDIA_STORAGE = 'local';
process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'testing-admin-password';
process.env.SESSION_SECRET = 'test-session-secret-at-least-thirty-two-characters';
process.env.ERP_SERVICE_KEY = 'test-erp-key-at-least-thirty-two-characters';
process.env.OSS_ACCESS_KEY_ID = '';
process.env.OSS_ACCESS_KEY_SECRET = '';
const { initializeDatabase, closeDatabase, execute, query } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { assetMetadata } = await import('../server/assets.js');
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
  'base64',
);
const originalTime = '2026-01-01T00:00:00.000Z';
const admin = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'GRXMedia',
  'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!,
  'X-ERP-Operator': encodeURIComponent('素材操作员'),
};
let server: Server, base: string, viewer: { Cookie: string };
before(async () => {
  await initializeDatabase();
  const app = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const registered = await fetch(`${base}/api/viewer/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({
      username: 'publication.viewer',
      password: '123456',
      ...(await verifiedRegistration('publication.viewer')),
    }),
  });
  assert.equal(registered.status, 201);
  viewer = { Cookie: registered.headers.get('set-cookie')!.split(';')[0]! };
  // More than two ERP pages, with no classification metadata on imported records.
  for (let index = 0; index < 28; index++) {
    const id = `publication-${index}`;
    const row = {
      ...assetMetadata({
        name: `素材 ${index}`,
        kind: 'image',
        status: index ? 'draft' : 'published',
      }),
      id,
      filename: `${id}.png`,
      originalName: `${id}.png`,
      mime: 'image/png',
      size: png.length,
      demo: 0,
      operatorName: '原操作人',
      createdAt: originalTime,
      updatedAt: originalTime,
    };
    await execute(
      `INSERT INTO assets (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
        .map(() => '?')
        .join(',')})`,
      Object.values(row),
    );
    await writeFile(path.join(process.env.UPLOAD_DIR!, `${id}.png`), png);
  }
});
after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});

test('publish all spans every page, preserves metadata, and supports direct unpublish/re-publish', async () => {
  const endpoint = `${base}/api/admin/assets/publish-all`;
  const jsonHeaders = { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' };
  for (const headers of [jsonHeaders, { ...jsonHeaders, ...viewer }]) {
    assert.equal((await fetch(endpoint, { method: 'POST', headers, body: '{}' })).status, 401);
  }
  assert.equal(
    (
      await fetch(endpoint, {
        method: 'POST',
        headers: { ...admin, Origin: 'https://untrusted.invalid' },
        body: '{}',
      })
    ).status,
    403,
  );
  const before = await (await fetch(`${base}/api/assets`, { headers: viewer })).json();
  assert.equal(before.total, 1);
  assert.equal((await query("SELECT id FROM assets WHERE status='draft'")).length, 27);
  const result = await fetch(endpoint, { method: 'POST', headers: admin, body: '{}' });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { published: 27 });
  const list = await (await fetch(`${base}/api/assets`, { headers: viewer })).json();
  assert.equal(list.total, 28);
  assert.equal(list.items.length, 12);
  const last = await (await fetch(`${base}/api/assets?page=3`, { headers: viewer })).json();
  assert.equal(last.items.length, 4);
  const catalog = await (await fetch(`${base}/api/catalog?kind=image`, { headers: viewer })).json();
  assert.equal(catalog.total, 28);
  assert.deepEqual(catalog.types, []);
  assert.deepEqual(catalog.series, []);
  assert.deepEqual(catalog.models, []);
  const [existing] = await query('SELECT * FROM assets WHERE id=?', ['publication-0']);
  assert.equal(existing!.operatorName, '原操作人');
  assert.equal(existing!.updatedAt, originalTime);
  const changed = await query('SELECT * FROM assets WHERE id<>?', ['publication-0']);
  for (const row of changed) {
    assert.equal(row.status, 'published');
    assert.equal(row.operatorName, '素材操作员');
    assert.notEqual(row.updatedAt, originalTime);
    assert.equal(row.createdAt, originalTime);
    for (const field of ['type', 'series', 'model']) {
      assert.equal(row[field], '');
      assert.equal(row[`${field}Tags`], '[]');
    }
  }
  assert.deepEqual(
    await (await fetch(endpoint, { method: 'POST', headers: admin, body: '{}' })).json(),
    { published: 0 },
  );
  const file = `${base}/media/publication-27.png`;
  const download = `${base}/api/assets/publication-27/download`;
  assert.deepEqual(
    Buffer.from(await (await fetch(download, { headers: viewer })).arrayBuffer()),
    png,
  );
  const toggle = (status: string) =>
    fetch(`${base}/api/admin/assets/publication-27`, {
      method: 'PATCH',
      headers: admin,
      body: JSON.stringify({ status }),
    });
  const offShelf = await toggle('draft');
  assert.equal(offShelf.status, 200);
  assert.equal((await offShelf.json()).status, 'draft');
  assert.equal((await fetch(file, { headers: viewer })).status, 404);
  assert.equal((await fetch(download, { headers: viewer })).status, 404);
  const republished = await toggle('published');
  assert.equal(republished.status, 200);
  assert.deepEqual((await republished.json()).modelTags, []);
  assert.equal((await fetch(file, { headers: viewer })).status, 200);
});

test('model catalog filters draft media and groups published models', async () => {
  const url = `${base}/api/catalog/products`;
  assert.equal((await fetch(url)).status, 401);
  await execute(
    `UPDATE assets SET modelTags='["GR-01","GR-02"]',seriesTags='["GR-Pro"]',status='published' WHERE id IN ('publication-0','publication-1')`,
  );
  await execute(`UPDATE assets SET modelTags='["GR-03"]',status='draft' WHERE id='publication-2'`);
  const data = await (await fetch(url, { headers: viewer })).json();
  assert.deepEqual(data.series, ['GR-Pro']);
  assert.deepEqual(
    data.items.map((i: { model: string }) => i.model),
    ['GR-01', 'GR-02'],
  );
  assert.equal(data.items[0].count, 2);
  assert.equal(data.items[0].photos[0].thumb, '/media/publication-0.png');
  assert.deepEqual(Object.keys(data.items[0]).sort(), ['count', 'model', 'photos', 'series']);
});

test('H5 selections persist once per request, require authentication and appear in ERP search', async () => {
  const endpoint = base + '/api/selections',
    list = base + '/api/admin/selections';
  const requestId = crypto.randomUUID();
  const post = (quantity: number, model = 'GR-01', loggedIn = true) =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'GRXMedia',
        ...(loggedIn ? viewer : {}),
      },
      body: JSON.stringify({ requestId, items: [{ model, quantity }] }),
    });
  await execute(
    `UPDATE assets SET modelTags='["GR-01"]',seriesTags='["GR-Pro"]',status='published' WHERE id='publication-0'`,
  );
  assert.equal((await post(1, 'GR-01', false)).status, 401);
  assert.equal((await post(0)).status, 400);
  assert.equal((await post(1, 'unlisted')).status, 422);
  const result = await Promise.all([post(3), post(3)]);
  assert.deepEqual(result.map((r) => r.status).sort(), [200, 201]);
  const [a, b] = await Promise.all(result.map((r) => r.json()));
  assert.equal(a.number, b.number);
  assert.equal((await post(4)).status, 409);
  assert.equal((await fetch(list, { headers: viewer })).status, 401);
  const data = await (await fetch(list + '?q=GR-01', { headers: admin })).json();
  assert.equal(data.total, 1);
  assert.equal(data.items[0].number, a.number);
  assert.equal(data.items[0].username, 'publication.viewer');
  assert.equal(data.items[0].total, 3);
  assert.deepEqual(data.items[0].lines, [{ model: 'GR-01', series: ['GR-Pro'], quantity: 3 }]);
});
test('selection user totals and full history are scoped by account across pages', async () => {
  const list = base + '/api/admin/selections?';
  const read = async (params: string) => (await fetch(list + params, { headers: admin })).json();
  for (let i = 0; i < 22; i++) {
    const model = i === 0 ? 'ONLY-FIRST' : 'SECOND';
    await execute(
      `INSERT INTO h5_selections (number,accountId,requestId,username,displayName,createdAt,total,payload,selectionItems) VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        'test-' + i,
        i === 21 ? 'other' : 'repeat',
        crypto.randomUUID(),
        'buyer-' + i,
        'Same name',
        new Date(1800000000000 + i * 1000).toISOString(),
        2,
        '[]',
        JSON.stringify([{ model, series: [], quantity: 2 }]),
      ],
    );
  }
  const users = await read('view=users&q=ONLY-FIRST');
  assert.equal(users.total, 1);
  assert.equal(users.items[0].username, 'buyer-20');
  assert.equal(users.items[0].orders, 21);
  assert.equal(users.items[0].total, 42);
  assert.equal((await read('view=history&q=ONLY-FIRST')).total, 21);
  const tail = await read('view=history&accountId=repeat&page=2');
  assert.equal(tail.items.length, 1);
  assert.equal(tail.items[0].number, 'test-0');
  assert.equal((await read('view=history&accountId=other')).total, 1);
  assert.equal((await fetch(list + 'view=users', { headers: viewer })).status, 401);
});

test('submitted cart is included in the ERP user summary and account history', async () => {
  const models = ['GR-MT7', 'GR-MT13', 'GR-MT11'];
  await execute('UPDATE assets SET modelTags=?,status=? WHERE id=?', [
    JSON.stringify(models),
    'published',
    'publication-1',
  ]);
  const items = models.map((model, i) => ({ model, quantity: [3, 2, 2][i] }));
  const submit = async () => {
    const response = await fetch(base + '/api/selections', {
      method: 'POST',
      headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
      body: JSON.stringify({ requestId: crypto.randomUUID(), items }),
    });
    assert.equal(response.status, 201);
    return (await response.json()).number;
  };
  const list = async (params: Record<string, string>) => {
    const response = await fetch(base + '/api/admin/selections?' + new URLSearchParams(params), {
      headers: admin,
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const before = (await list({ view: 'users', q: 'publication.viewer' })).items[0];
  const numbers = [await submit(), await submit()];
  const users = await list({ view: 'users', q: numbers[0] });
  assert.equal(users.total, 1);
  const user = users.items[0];
  assert.equal(user.orders, (before?.orders ?? 0) + 2);
  assert.equal(user.total, (before?.total ?? 0) + 14);
  const history = await list({ view: 'history', accountId: user.accountId });
  for (const number of numbers) {
    const order = history.items.find((r: { number: string }) => r.number === number);
    assert.equal(order.total, 7);
    assert.deepEqual(
      order.lines.map(({ model, quantity }: { model: string; quantity: number }) => ({
        model,
        quantity,
      })),
      items,
    );
  }
});

test('mall selections retain catalog units, points and custom quotes in ERP history', async () => {
  const response = await fetch(base + '/api/selections', {
    method: 'POST',
    headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({
      requestId: crypto.randomUUID(),
      items: [
        { model: 'P0000001', quantity: 2 },
        { model: 'P0000007', quantity: 1 },
      ],
    }),
  });
  assert.equal(response.status, 201);
  const { number } = await response.json();
  const data = await (
    await fetch(base + '/api/admin/selections?q=' + number, { headers: admin })
  ).json();
  const [display, custom] = data.items[0].lines;
  assert.equal(display.name, '发光桌面展架');
  assert.equal(display.unit, '个');
  assert.equal(display.points, 400);
  assert.equal(display.cny, 422.44);
  assert.equal(display.usd, 64.99);
  assert.equal(custom.points, '按定制报价');
  assert.equal(custom.cny, null);
  assert.equal(custom.usd, null);
});
