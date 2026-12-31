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

test('ERP point edits propagate to the storefront, without repricing submitted orders', async () => {
  const url = base + '/api/admin/mall-points';
  const patch = (points: unknown, headers: Record<string, string> = admin) =>
    fetch(url, { method: 'PATCH', headers, body: JSON.stringify({ model: 'P0000001', points }) });
  const read = async () =>
    (await (await fetch(base + '/api/catalog/mall-points', { headers: viewer })).json()).P0000001;
  assert.equal(
    (
      await patch(1, {
        ...viewer,
        'Content-Type': 'application/json',
        'X-Requested-With': 'GRXMedia',
      })
    ).status,
    401,
  );
  assert.equal((await patch(-1)).status, 400);
  assert.equal((await patch(1.5)).status, 400);
  assert.equal((await patch(320)).status, 200);
  assert.equal(await read(), 320);
  const requestId = crypto.randomUUID();
  const submit = (value: number) =>
    fetch(base + '/api/selections', {
      method: 'POST',
      headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
      body: JSON.stringify({
        requestId,
        items: [{ model: 'P0000001', quantity: 2 }],
        expectedPoints: { P0000001: value },
      }),
    });
  assert.equal((await submit(400)).status, 422);
  const response = await submit(320);
  assert.equal(response.status, 201);
  const { number } = await response.json();
  assert.equal((await patch('按定制报价')).status, 200);
  assert.equal(await read(), '按定制报价');
  assert.equal((await submit(320)).status, 200);
  const data = await (
    await fetch(base + '/api/admin/selections?q=' + number, { headers: admin })
  ).json();
  assert.equal(data.items[0].lines[0].points, 320);
});

test('only the assigned customer code can claim an order, once, after submission', async () => {
  const [account] = await query('SELECT id FROM h5_accounts WHERE username=?', [
    'publication.viewer',
  ]);
  const update = await fetch(base + '/api/admin/h5-accounts/' + account.id, {
    method: 'PATCH',
    headers: admin,
    body: JSON.stringify({ customerCode: '0005' }),
  });
  assert.equal(update.status, 200);
  const login = await fetch(base + '/api/viewer/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({ username: 'publication.viewer', password: '123456' }),
  });
  assert.equal(login.status, 200);
  viewer = { Cookie: login.headers.get('set-cookie')!.split(';')[0]! };
  const post = await fetch(base + '/api/selections', {
    method: 'POST',
    headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({
      requestId: crypto.randomUUID(),
      items: [{ model: 'P0000002', quantity: 1 }],
    }),
  });
  assert.equal(post.status, 201);
  const { number } = await post.json();
  const send = (body: object, headers: Record<string, string> = admin) =>
    fetch(base + '/api/admin/order-notices', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  const claim = { action: 'claim', codes: ['0005'], since: originalTime };
  assert.equal(
    (
      await send(claim, {
        ...viewer,
        'Content-Type': 'application/json',
        'X-Requested-With': 'GRXMedia',
      })
    ).status,
    403,
  );
  assert.equal((await (await send({ ...claim, codes: ['0006'] })).json()).order, null);
  const jobs = await Promise.all(
    [send(claim), send(claim)].map(async (r) => (await (await r).json()).order),
  );
  const found = jobs.filter(Boolean);
  assert.equal(found.length, 1);
  assert.equal(found[0].number, number);
  const done = { action: 'finish', salesName: '销售甲', lease: found[0].lease, result: 'sent' };
  assert.equal((await send(done)).status, 200);
  assert.equal((await send(done)).status, 409);
  assert.equal((await (await send(claim)).json()).order, null);
  const { items } = await (
    await fetch(base + '/api/admin/selections?q=' + number, { headers: admin })
  ).json();
  assert.equal(items[0].noticeState, 'sent');
  assert.equal(items[0].salesName, '销售甲');
});

test('GR ledger: idempotent receipts, audited adjustments and atomic redemption', async () => {
  const ledger = base + '/api/admin/point-ledger';
  const post = (data: object) =>
    fetch(ledger, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ customer: '0005', ...data }),
    });
  const credit = {
    kind: 'u9',
    order: 'SO-1',
    amount: '32.5',
    original: '100',
    currency: 'USD',
    date: '2026-01-01',
  };
  const buy = (id: string, confirmRedemption = true, model = 'P0000002') =>
    fetch(base + '/api/selections', {
      method: 'POST',
      headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
      body: JSON.stringify({
        requestId: id,
        items: [{ model, quantity: 1 }],
        expectedPoints: { P0000002: 420, P0000001: '按定制报价' },
        confirmRedemption,
      }),
    });
  const old = [
    process.env.MALL_U9_CREDIT_ENABLED,
    process.env.MALL_REDEEM_ENABLED,
    process.env.MALL_GR_START,
  ];
  try {
    process.env.MALL_U9_CREDIT_ENABLED = 'false';
    assert.equal((await post(credit)).status, 403);
    process.env.MALL_U9_CREDIT_ENABLED = 'true';
    process.env.MALL_REDEEM_ENABLED = 'true';
    assert.equal((await post(credit)).status, 403);
    const send = (path: string, body: object) =>
      fetch(base + '/api/admin/' + path, {
        method: 'POST',
        headers: admin,
        body: JSON.stringify(body),
      });
    assert.equal(
      (await send('mall-stock', { model: 'P0000002', expected: null, units: 2 })).status,
      200,
    );
    const raw = {
      ...credit,
      original: '110',
      customer: '0005',
      freight: '10',
      receipt: '回款差额待核对',
    };
    assert.equal((await send('award-import', raw)).status, 201);
    assert.equal((await send('award-import', raw)).status, 200);
    const {
      items: [award],
    } = await (await fetch(base + '/api/admin/award-review', { headers: admin })).json();
    assert.equal(award.estimated, 32.5);
    assert.equal(
      (await (await fetch(base + '/api/catalog/wallet', { headers: viewer })).json()).balance,
      0,
    );
    const approve = {
      order: credit.order,
      revision: award.revision,
      freight: '10',
      note: '手续费已核实，已结清',
      settled: true,
    };
    delete process.env.MALL_GR_START;
    assert.equal((await send('award-review', approve)).status, 403);
    process.env.MALL_GR_START = '2026-01-01';
    assert.equal(
      (await send('award-import', { action: 'invalidate', orders: [credit.order] })).status,
      200,
    );
    assert.equal((await send('award-review', approve)).status, 409);
    assert.equal((await send('award-import', raw)).status, 201);
    const refreshed = await (
      await fetch(base + '/api/admin/award-review', { headers: admin })
    ).json();
    approve.revision = refreshed.items[0].revision;
    assert.equal((await send('award-review', approve)).status, 200);
    assert.equal((await send('award-review', approve)).status, 409);
    assert.equal((await send('award-import', { ...raw, original: '200' })).status, 409);
    assert.equal((await buy(crypto.randomUUID())).status, 409);
    const adjustment = {
      kind: 'manual',
      amount: '400',
      requestId: crypto.randomUUID(),
      reason: '测试调整',
    };
    assert.equal((await post(adjustment)).status, 201);
    assert.equal((await post(adjustment)).status, 200);
    assert.equal((await buy(crypto.randomUUID(), false)).status, 422);
    assert.equal((await buy(crypto.randomUUID(), true, 'P0000001')).status, 422);
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const results = await Promise.all(ids.map((id) => buy(id)));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await buy(ids[results.findIndex((r) => r.status === 201)]!)).status, 200);
    assert.equal(
      (await post({ ...adjustment, requestId: crypto.randomUUID(), amount: '-13' })).status,
      422,
    );
    const data = await (await fetch(ledger + '?customer=0005', { headers: admin })).json();
    assert.equal(data.total, 3);
    assert.equal(data.balance, 12.5);
    assert.equal(
      (await (await fetch(base + '/api/catalog/wallet', { headers: viewer })).json()).balance,
      12.5,
    );
  } finally {
    ['MALL_U9_CREDIT_ENABLED', 'MALL_REDEEM_ENABLED', 'MALL_GR_START'].forEach((k, i) => {
      if (old[i] === undefined) delete process.env[k];
      else process.env[k] = old[i];
    });
  }
});

test('ERP order transitions refund the original customer only once', async () => {
  const [order] = await query('SELECT number FROM h5_selections WHERE redeemed=420');
  const status = (number: string, status: string, reason = '') =>
    fetch(base + '/api/admin/order-status', {
      method: 'PATCH',
      headers: admin,
      body: JSON.stringify({ number, status, reason }),
    });
  assert.equal((await status(order.number, 'completed')).status, 409);
  assert.equal((await status(order.number, 'confirmed')).status, 200);
  assert.equal((await status(order.number, 'cancelled')).status, 409);
  await Promise.all([
    status(order.number, 'cancelled', '取消'),
    status(order.number, 'cancelled', '取消'),
  ]);
  assert.equal((await status(order.number, 'cancelled', '取消')).status, 200);
  assert.equal((await status(order.number, 'shipped')).status, 409);
  const records = await (
    await fetch(base + '/api/admin/selections?status=cancelled&q=' + order.number, {
      headers: admin,
    })
  ).json();
  assert.equal(records.total, 1);
  assert.equal(records.items[0].refunded, 420);
  const [old] = await query('SELECT number FROM h5_selections WHERE redeemed IS NULL LIMIT 1');
  assert.equal((await status(old.number, 'cancelled', '不退分')).status, 200);
  const bind = await fetch(base + '/api/admin/mall-sales', {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({ customerCode: '0005', name: '测试', openId: 'ou_test' }),
  });
  assert.equal(bind.status, 200);
  const customers = await (
    await fetch(base + '/api/admin/mall-customers', { headers: admin })
  ).json();
  assert.equal(customers[0].balance, 432.5);
  assert.equal(customers[0].returned, 420);
  assert.equal(customers[0].salesName, '测试');
});
test('dynamic products, stale edits, delisting and shipment', async () => {
  const save = (item: object) =>
    fetch(base + '/api/admin/mall-products', {
      method: 'POST',
      headers: admin,
      body: JSON.stringify(item),
    });
  const item = {
    model: 'TEST-01',
    image: 'data:image/jpeg;base64,/9j/2Q==',
    name: '测试',
    en: 'Test',
    unit: '个',
    category: '展示',
    categoryEn: 'Display',
    spec: '规格',
    published: true,
    cny: null,
    usd: null,
    points: 30,
  };
  const read = async () =>
    (await (await fetch(base + '/api/catalog/mall-products', { headers: viewer })).json()).find(
      (p: any) => p.model === item.model,
    );
  const buy = () =>
    fetch(base + '/api/selections', {
      method: 'POST',
      headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        items: [{ model: item.model, quantity: 1 }],
        expectedPoints: { [item.model]: 30 },
      }),
    });
  const created = await (await save(item)).json();
  const published = await read();
  assert.equal(published.name, item.name);
  const photo = await fetch(base + published.image, { headers: viewer });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.equal(Buffer.from(await photo.arrayBuffer()).toString('base64'), '/9j/2Q==');
  assert.equal((await save(item)).status, 409);
  const { number } = await (await buy()).json();
  assert.ok(number);
  assert.equal((await save({ ...created, published: false })).status, 200);
  assert.equal(await read(), undefined);
  assert.equal((await fetch(base + published.image, { headers: viewer })).status, 404);
  assert.equal((await buy()).status, 422);
  assert.equal((await save(created)).status, 409);
  for (const status of ['confirmed', 'shipped', 'cancelled', 'completed']) {
    const r = await fetch(base + '/api/admin/order-status', {
      method: 'PATCH',
      headers: admin,
      body: JSON.stringify({ number, status, reason: '测试' }),
    });
    assert.equal(r.status, status === 'cancelled' ? 409 : 200);
  }
});

test('cash quotes use Shanghai cutover, reserve stock, never debit points, release only once', async () => {
  const { cashOffer } = await import('../server/mall-management.js');
  const { materials } = await import('../shared/mall.js');
  const at = new Date('2026-12-31T16:00:00Z');
  const end = new Date('2027-12-31T16:00:00Z');
  assert.equal(cashOffer(materials[1]!, new Date(+end - 1)).cashCents, 7999);
  assert.equal(cashOffer(materials[1]!, end).cashCents, undefined);
  assert.equal(cashOffer(materials[0]!, new Date(+at - 1)).cashCents, undefined);
  assert.equal(cashOffer(materials[0]!, at).cashCents, 5199);
  assert.equal(cashOffer(materials[1]!, at).cashCents, 7999);
  assert.equal(cashOffer(materials[2]!, at).cashCents, 7999);
  assert.deepEqual(
    materials.filter((m) => cashOffer(m, at).discount).map((m) => m.model),
    ['P0000001', 'P0000002'],
  );
  for (const model of ['P0000007', 'P0000015'])
    assert.equal(cashOffer(materials.find((m) => m.model === model)!, at).cashCents, null);
  const original = process.env.MALL_CASH_ENABLED;
  process.env.MALL_CASH_ENABLED = 'true';
  try {
    const model = 'P0000003';
    assert.equal(
      (
        await fetch(base + '/api/admin/mall-stock', {
          method: 'POST',
          headers: admin,
          body: JSON.stringify({ model, units: 1, expected: null }),
        })
      ).status,
      200,
    );
    const buy = (amount: number) =>
      fetch(base + '/api/selections', {
        method: 'POST',
        headers: { ...viewer, 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
        body: JSON.stringify({
          cash: true,
          requestId: crypto.randomUUID(),
          items: [{ model, quantity: 1 }],
          expectedCash: { [model]: amount },
        }),
      });
    assert.equal((await buy(6399)).status, 422);
    const { number } = await (await buy(7999)).json();
    assert.ok(number);
    assert.equal((await buy(7999)).status, 409);
    const [row] = await query('SELECT * FROM h5_selections WHERE number=?', [number]);
    assert.equal(row.redeemed, null);
    assert.equal(row.purchaseMode, 'cash');
    const [snapshot] = JSON.parse(row.selectionItems);
    assert.equal(snapshot.support, 'msrp');
    assert.equal(snapshot.referencePoints, 1000);
    assert.equal(snapshot.spec, materials[2]!.spec);
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await fetch(base + '/api/admin/order-status', {
            method: 'PATCH',
            headers: admin,
            body: JSON.stringify({ number, status: 'cancelled', reason: '测试' }),
          })
        ).status,
        200,
      );
    assert.equal((await query('SELECT units FROM mall_stock WHERE model=?', [model]))[0].units, 1);
  } finally {
    if (original === undefined) delete process.env.MALL_CASH_ENABLED;
    else process.env.MALL_CASH_ENABLED = original;
  }
});
test('freeze, FEFO, restored batch expiry and 30/7/1 reminder claims', async () => {
  const { anniversary, expire, summary, posting } = await import('../server/lots.js');
  const { atomic } = await import('../server/database.js');
  assert.equal(anniversary('2028-02-28T18:00:00.000Z'), '2029-02-27T18:00:00.000Z');
  const send = (path: string, data: object) =>
    fetch(base + '/api/admin/' + path, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify(data),
    });
  const customer = '0005';
  assert.equal(
    (await send('point-controls', { customer, frozen: true, reason: '合同审核' })).status,
    200,
  );
  assert.equal((await summary(customer)).balance, 0);
  const { redemption } = await import('../server/lots.js');
  await assert.rejects(async () => atomic(await redemption(customer, 'H5-FROZEN', 1)));
  await send('point-controls', { customer, frozen: false, reason: '解除' });
  assert.equal((await summary(customer)).balance, 432.5);
  const claims = async () =>
    (await (await send('expiry-alerts', { codes: [customer] })).json()).alerts;
  for (const days of [30, 7, 1]) {
    await execute('UPDATE mall_lots SET expiresAt=? WHERE sourceRef=?', [
      new Date(Date.now() + days * 86400000 - 10000).toISOString(),
      'U9:SO-1',
    ]);
    assert.equal((await claims())[0].days, days);
    assert.equal((await claims()).length, 0);
  }
  await atomic(await redemption(customer, 'H5-LOT', 40));
  assert.equal(
    (await query('SELECT remaining FROM mall_lots WHERE sourceRef=?', ['U9:SO-1']))[0].remaining,
    0,
  );
  await execute('UPDATE mall_lots SET expiresAt=? WHERE sourceRef=?', [
    '2020-01-01T00:00:00.000Z',
    'U9:SO-1',
  ]);
  await atomic(await posting(customer, 'REFUND:H5-LOT', 40000000, '取消', '测试'));
  assert.equal((await summary(customer)).balance, 400);
  await expire(customer, '2099-01-01T00:00:00.000Z');
  await expire(customer, '2099-01-01T00:00:00.000Z');
  assert.equal((await summary(customer)).balance, 0);
  assert.equal(
    (await query('SELECT balance FROM mall_balances WHERE customerCode=?', [customer]))[0].balance,
    0,
  );
});
