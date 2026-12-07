import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { verifiedRegistration } from './helpers/registration.js';
const folder = await mkdtemp(path.join(tmpdir(), 'grx-media-test-'));
process.env.SQLITE_PATH = path.join(folder, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(folder, 'uploads');
process.env.ADMIN_PASSWORD = 'testing-admin-password';
process.env.SESSION_SECRET = 'test-session-secret-at-least-thirty-two-characters';
process.env.ERP_SERVICE_KEY = 'test-erp-key-at-least-thirty-two-characters';
process.env.DB_CLIENT = 'sqlite';
process.env.NODE_ENV = 'test';
process.env.PUBLIC_ORIGIN = 'http://localhost:5173';
process.env.MEDIA_STORAGE = 'local';
process.env.OSS_ACCESS_KEY_ID = '';
process.env.OSS_ACCESS_KEY_SECRET = '';
const { initializeDatabase, closeDatabase, execute, query } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { detectMedia } = await import('../server/assets.js');
let server: Server,
  base: string,
  adminCookie = '',
  viewerCookie = '';
const headers = () => ({
  'Content-Type': 'application/json',
  'X-Requested-With': 'GRXMedia',
  Cookie: adminCookie,
});
before(async () => {
  await initializeDatabase();
  const app = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});
test('reject non-video ISO containers presented as MP4', () => {
  const bytes = Buffer.alloc(40);
  bytes.write('ftyp', 4);
  bytes.write('heic', 8);
  assert.equal(detectMedia(bytes), null);
  bytes.write('mp42', 8);
  assert.equal(detectMedia(bytes)?.mime, 'video/mp4');
});
test('self registration validates input, creates only viewer access and appears in ERP account management', async () => {
  const registration = {
    username: 'Self.Partner',
    password: '123456',
    ...(await verifiedRegistration('Self.Partner')),
  };
  const post = (body: Record<string, unknown>, extra: Record<string, string> = {}) =>
    fetch(`${base}/api/viewer/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia', ...extra },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await post({ ...registration, confirmPassword: 'different-password' })).status,
    400,
  );
  assert.equal((await post({ ...registration, username: 'ab' })).status, 400);
  assert.equal(
    (await post({ ...registration, password: 'short', confirmPassword: 'short' })).status,
    400,
  );
  assert.equal((await post({ ...registration, displayName: '  ' })).status, 400);
  assert.equal((await post(registration, { Origin: 'https://untrusted.invalid' })).status, 403);
  let response = await post(
    { ...registration, enabled: false, role: 'admin', remark: 'tampered', sessionVersion: 999 },
    { Origin: 'http://127.0.0.1:5173' },
  );
  assert.equal(response.status, 201);
  const created = (await response.json()).user;
  assert.equal(created.username, 'self.partner');
  assert.equal(created.enabled, true);
  assert.equal(created.displayName, 'self.partner');
  assert.equal(created.remark, '用户自主注册');
  assert.ok(!('passwordHash' in created));
  assert.ok(!('role' in created));
  const cookie = response.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  const viewer = cookie.split(';')[0]!;
  response = await fetch(`${base}/api/viewer/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({ username: 'self.partner', password: '123456' }),
  });
  assert.equal(response.status, 200);
  assert.equal(
    (await (await fetch(`${base}/api/viewer/session`, { headers: { Cookie: viewer } })).json())
      .authenticated,
    true,
  );
  assert.equal((await fetch(`${base}/api/assets`, { headers: { Cookie: viewer } })).status, 200);
  assert.equal(
    (await fetch(`${base}/api/admin/h5-accounts`, { headers: { Cookie: viewer } })).status,
    401,
  );
  response = await post({ ...registration, username: 'self.partner' });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /已被使用/);
  const adminHeaders = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'GRXMedia',
    'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!,
  };
  const accounts = await (
    await fetch(`${base}/api/admin/h5-accounts?q=self.partner`, { headers: adminHeaders })
  ).json();
  assert.equal(accounts.items.length, 1);
  assert.equal(accounts.items[0].id, created.id);
  const [stored] = await query('SELECT passwordHash FROM h5_accounts WHERE id=?', [created.id]);
  assert.match(stored!.passwordHash, /^scrypt:/);
  assert.notEqual(stored!.passwordHash, registration.password);
  await fetch(`${base}/api/admin/h5-accounts/${created.id}`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal((await fetch(`${base}/api/assets`, { headers: { Cookie: viewer } })).status, 401);
  await fetch(`${base}/api/admin/h5-accounts/${created.id}`, {
    method: 'DELETE',
    headers: adminHeaders,
  });
});
test('password viewing requires admin access, follows resets and recovers legacy accounts after login', async () => {
  const adminHeaders = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'GRXMedia',
    'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!,
  };
  const publicHeaders = { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' };
  const post = (endpoint: string, body: unknown, auth: Record<string, string> = publicHeaders) =>
    fetch(`${base}${endpoint}`, { method: 'POST', headers: auth, body: JSON.stringify(body) });
  const assertPublic = (user: Record<string, unknown>) => {
    for (const key of ['password', 'passwordHash', 'passwordEncrypted']) assert.ok(!(key in user));
  };
  const response = await post('/api/viewer/register', {
    username: 'password-view',
    ...(await verifiedRegistration('password-view')),
    password: '123456',
  });
  assert.equal(response.status, 201);
  const user = (await response.json()).user;
  assertPublic(user);
  const cookie = response.headers.get('set-cookie')!.split(';')[0]!;
  const endpoint = `/api/admin/h5-accounts/${user.id}/password`;
  assert.equal((await post(endpoint, {})).status, 401);
  assert.equal((await post(endpoint, {}, { ...publicHeaders, Cookie: cookie })).status, 401);
  assert.equal((await fetch(`${base}${endpoint}`, { headers: adminHeaders })).status, 404);
  assert.equal(
    (
      await fetch(`${base}${endpoint}`, {
        method: 'POST',
        headers: { ...adminHeaders, Origin: 'https://untrusted.invalid' },
        body: '{}',
      })
    ).status,
    403,
  );
  const reveal = async (password: string) => {
    const result = await post(endpoint, {}, adminHeaders);
    assert.equal(result.status, 200);
    assert.match(result.headers.get('cache-control')!, /no-store/);
    assert.equal((await result.json()).password, password);
  };
  await reveal('123456');
  const accounts = await (
    await fetch(`${base}/api/admin/h5-accounts?q=password-view`, { headers: adminHeaders })
  ).json();
  assert.equal(accounts.items[0].passwordAvailable, true);
  assertPublic(accounts.items[0]);
  assertPublic(
    (await (await fetch(`${base}/api/viewer/session`, { headers: { Cookie: cookie } })).json())
      .user,
  );
  const [stored] = await query(
    'SELECT passwordHash,passwordEncrypted FROM h5_accounts WHERE id=?',
    [user.id],
  );
  assert.match(stored!.passwordHash, /^scrypt:/);
  assert.notEqual(stored!.passwordEncrypted, '123456');
  await execute('UPDATE h5_accounts SET passwordEncrypted=NULL WHERE id=?', [user.id]);
  assert.equal((await post(endpoint, {}, adminHeaders)).status, 409);
  let login = await post('/api/viewer/login', {
    username: 'password-view',
    password: 'wrong-password',
  });
  assert.equal(login.status, 401);
  assert.equal((await post(endpoint, {}, adminHeaders)).status, 409);
  login = await post('/api/viewer/login', { username: 'password-view', password: '123456' });
  assert.equal(login.status, 200);
  assertPublic((await login.json()).user);
  await reveal('123456');
  const reset = await fetch(`${base}/api/admin/h5-accounts/${user.id}`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ password: '654321' }),
  });
  assert.equal(reset.status, 200);
  assertPublic(await reset.json());
  await reveal('654321');
  assert.equal(
    (await (await fetch(`${base}/api/viewer/session`, { headers: { Cookie: cookie } })).json())
      .authenticated,
    false,
  );
  assert.equal(
    (await post('/api/viewer/login', { username: 'password-view', password: '123456' })).status,
    401,
  );
  await execute('UPDATE h5_accounts SET passwordEncrypted=? WHERE id=?', [
    'v1.corrupt.ciphertext.value',
    user.id,
  ]);
  assert.equal((await post(endpoint, {}, adminHeaders)).status, 503);
  await fetch(`${base}/api/admin/h5-accounts/${user.id}`, {
    method: 'DELETE',
    headers: adminHeaders,
  });
  assert.equal((await post(endpoint, {}, adminHeaders)).status, 404);
  const longPassword = '密'.repeat(128);
  const longResult = await post(
    '/api/admin/h5-accounts',
    { username: 'long-password', password: longPassword },
    adminHeaders,
  );
  assert.equal(longResult.status, 201);
  const longUser = await longResult.json();
  assertPublic(longUser);
  const longReveal = await post(`/api/admin/h5-accounts/${longUser.id}/password`, {}, adminHeaders);
  assert.equal(longReveal.status, 200);
  assert.equal((await longReveal.json()).password, longPassword);
  await fetch(`${base}/api/admin/h5-accounts/${longUser.id}`, {
    method: 'DELETE',
    headers: adminHeaders,
  });
});

test('complete account, publication, protected media and revocation flow', async () => {
  assert.equal((await fetch(`${base}/api/assets`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/h5-accounts`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/metadata-options`)).status, 401);
  assert.equal(
    (
      await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
    ).status,
    403,
  );
  let response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_PASSWORD }),
  });
  assert.equal(response.status, 200);
  adminCookie = response.headers.get('set-cookie')!.split(';')[0]!;
  response = await fetch(`${base}/api/admin/h5-accounts`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      username: 'partner01',
      displayName: 'Partner',
      password: '123456',
      enabled: true,
    }),
  });
  assert.equal(response.status, 201);
  const user = await response.json();
  assert.ok(!('passwordHash' in user));
  response = await fetch(`${base}/api/admin/h5-accounts`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      username: 'partner01',
      displayName: 'Duplicate',
      password: 'long-enough-password',
    }),
  });
  assert.equal(response.status, 409);
  response = await fetch(`${base}/api/viewer/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username: 'partner01', password: '123456' }),
  });
  assert.equal(response.status, 200);
  viewerCookie = response.headers.get('set-cookie')!.split(';')[0]!;
  const upload = async (bad = false, legacy = false) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      name: 'Test PNG',
      kind: 'image',
      type: 'Product',
      series: 'GR-Pro',
      model: 'GR-MT11',
      sku: '6808008011',
      platform: 'IG',
      creator: 'rider',
      theme: 'INSTALLATION',
      source: 'RAW',
      status: 'draft',
    }))
      form.append(key, value);
    if (!legacy) {
      form.set('typeTags', JSON.stringify(['Product', 'Lifestyle', 'Product']));
      form.set('seriesTags', JSON.stringify(['GR-Pro', 'GR-Ultra']));
      form.set('modelTags', JSON.stringify(['GR-MT11', 'Fixture model']));
      form.set('sourceTypeTags', JSON.stringify(['CTR', 'CTR-EDIT']));
      form.set('themeTags', JSON.stringify(['INSTALLATION', 'REVIEW', 'Custom theme']));
      form.set('sourceTags', JSON.stringify(['RAW', 'MIXED']));
      form.set('aspectRatioTags', JSON.stringify(['9:16', '16:9']));
      form.set('vehicleBrandTags', JSON.stringify(['Fixture brand', 'Other brand']));
      form.set('vehicleBrandModel', 'Fixture vehicle model');
      form.set('commercialUseStatusTags', JSON.stringify(['Permitted', 'Social Media Only']));
      form.set('licenseTerm', '2026-2027');
      form.set('operatorName', 'Untrusted body');
    }
    const bytes = bad
      ? Buffer.from('<script>alert(1)</script>')
      : Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
          'base64',
        );
    form.append('file', new Blob([bytes], { type: 'image/png' }), 'test.png');
    return fetch(`${base}/api/admin/assets`, {
      method: 'POST',
      headers: {
        Cookie: adminCookie,
        'X-Requested-With': 'GRXMedia',
        'X-ERP-Operator': 'Untrusted header',
      },
      body: form,
    });
  };
  assert.equal((await upload(true)).status, 400);
  response = await upload();
  assert.equal(response.status, 201);
  const asset = await response.json();
  assert.deepEqual(asset.typeTags, ['Product', 'Lifestyle']);
  assert.deepEqual(asset.seriesTags, ['GR-Pro', 'GR-Ultra']);
  assert.deepEqual(asset.modelTags, ['GR-MT11', 'Fixture model']);
  assert.deepEqual(asset.sourceTypeTags, ['CTR', 'CTR-EDIT']);
  assert.deepEqual(asset.themeTags, ['INSTALLATION', 'REVIEW', 'Custom theme']);
  assert.deepEqual(asset.sourceTags, ['RAW', 'MIXED']);
  assert.deepEqual(asset.aspectRatioTags, ['9:16', '16:9']);
  assert.deepEqual(asset.vehicleBrandTags, ['Fixture brand', 'Other brand']);
  assert.equal(asset.vehicleBrandModel, 'Fixture vehicle model');
  assert.deepEqual(asset.commercialUseStatusTags, ['Permitted', 'Social Media Only']);
  assert.equal(asset.licenseTerm, '2026-2027');
  assert.equal(asset.operatorName, 'admin');
  const options = await (
    await fetch(`${base}/api/admin/metadata-options`, { headers: headers() })
  ).json();
  const { type, series, model } = options;
  assert.deepEqual(type, ['Product', 'Lifestyle', 'B-Roll']);
  assert.deepEqual(series, [
    'GR-Pro',
    'GR-Ultra',
    'GR-Air',
    'Accessory',
    'Phone Case',
    'Car Mount',
  ]);
  for (const value of ['GR-MT6-L', 'GR-MW66-M8', 'PP20', 'Fixture model'])
    assert.ok(model.includes(value));
  assert.deepEqual(options.sku, ['6808008011']);
  assert.deepEqual(options.platform, ['IG']);
  assert.deepEqual(options.creator, ['rider']);
  assert.deepEqual(options.sourceType, [
    'OFF',
    'CTR',
    'CTR-EDIT',
    'CTR-MIX',
    'BRAND-MIX',
    'RAW',
    'ADS',
  ]);
  assert.deepEqual(options.source, ['MIXED', 'RAW', 'OFF']);
  for (const value of [
    'PRODUCT',
    'FEATURE',
    'RIDING',
    'EXHBITION',
    'MIXED',
    'CLOSE-UP SHOT',
    'INSTALLATION',
    'EXHIBITION',
    'REVIEW',
    'QUICK_RELEASE',
    'BRAND',
    'LIFESTYLE',
    'DAMPING',
    'UNSORTED',
    'Custom theme',
  ])
    assert.ok(options.theme.includes(value));
  assert.deepEqual(options.aspectRatio, ['9:16', '16:9']);
  assert.deepEqual(options.vehicleBrand, ['BMW', 'KTM', 'Fixture brand', 'Other brand']);
  assert.deepEqual(options.commercialUseStatus, ['Permitted', 'Social Media Only']);
  assert.equal(asset.platform, 'IG');
  assert.equal(asset.creator, 'rider');
  assert.equal(asset.theme, 'INSTALLATION');
  assert.equal(asset.source, 'RAW');
  assert.equal(
    (await fetch(`${base}${asset.url}`, { headers: { Cookie: viewerCookie } })).status,
    404,
  );
  assert.equal(
    (await (await fetch(`${base}/api/assets`, { headers: { Cookie: viewerCookie } })).json()).total,
    0,
  );
  const patchAsset = (body: unknown) =>
    fetch(`${base}/api/admin/assets/${asset.id}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify(body),
    });
  const clearedModels = await patchAsset({ modelTags: [] });
  assert.equal(clearedModels.status, 200);
  assert.deepEqual((await clearedModels.json()).modelTags, []);
  assert.equal((await patchAsset({ sourceTypeTags: [5] })).status, 400);
  assert.equal((await patchAsset({ aspectRatioTags: 'not-json' })).status, 400);
  assert.equal((await patchAsset({ vehicleBrandModel: 'x'.repeat(101) })).status, 400);
  assert.equal((await patchAsset({ licenseTerm: 'x'.repeat(201) })).status, 400);
  assert.equal((await patchAsset({ seriesTags: ['Custom series'] })).status, 400);
  assert.equal((await patchAsset({ commercialUseStatusTags: [5] })).status, 400);
  assert.equal(
    (
      await fetch(`${base}/api/admin/assets/${asset.id}`, {
        method: 'PATCH',
        headers: { Cookie: adminCookie, 'X-Requested-With': 'GRXMedia' },
      })
    ).status,
    400,
  );
  response = await patchAsset({ status: 'published', modelTags: ['GR-MT11', 'GR-MW65'] });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).seriesTags, ['GR-Pro', 'GR-Ultra']);
  const view = async (endpoint: string) => {
    const result = await fetch(`${base}/api/${endpoint}`, { headers: { Cookie: viewerCookie } });
    assert.equal(result.status, 200);
    return result.json();
  };
  let detail = await view(`assets/${asset.id}`);
  for (const key of [
    'sourceTypeTags',
    'themeTags',
    'sourceTags',
    'aspectRatioTags',
    'vehicleBrandTags',
    'vehicleBrandModel',
    'commercialUseStatusTags',
    'licenseTerm',
  ])
    assert.deepEqual(detail[key], asset[key]);
  response = await patchAsset({
    themeTags: [],
    sourceTypeTags: ['ADS', 'ads'],
    vehicleBrandModel: '',
  });
  assert.equal(response.status, 200);
  detail = await view(`assets/${asset.id}`);
  assert.deepEqual(detail.themeTags, []);
  assert.equal(detail.theme, '');
  assert.deepEqual(detail.sourceTypeTags, ['ads']);
  assert.equal(detail.vehicleBrandModel, '');
  assert.deepEqual(detail.sourceTags, ['RAW', 'MIXED']);
  assert.deepEqual(detail.aspectRatioTags, ['9:16', '16:9']);
  assert.deepEqual(detail.commercialUseStatusTags, ['Permitted', 'Social Media Only']);
  assert.equal(detail.licenseTerm, '2026-2027');
  response = await patchAsset({ commercialUseStatusTags: [], licenseTerm: '' });
  assert.equal(response.status, 200);
  detail = await response.json();
  assert.deepEqual(detail.commercialUseStatusTags, []);
  assert.equal(detail.commercialUseStatus, '');
  assert.equal(detail.licenseTerm, '');
  response = await patchAsset({ theme: 'REVIEW', source: '' });
  assert.equal(response.status, 200);
  detail = await response.json();
  assert.deepEqual(detail.themeTags, ['REVIEW']);
  assert.deepEqual(detail.sourceTags, []);
  for (const params of [
    'kind=image&type=Product&series=GR-Pro&model=GR-MT11',
    'kind=image&type=Lifestyle&series=GR-Ultra&model=GR-MW65',
    'q=gr-mw65',
  ]) {
    const result = await view(`assets?${params}`);
    assert.equal(result.total, 1);
    assert.deepEqual(
      result.items.map((item: { id: string }) => item.id),
      [asset.id],
    );
  }
  assert.equal((await view('assets?q=fixture+model')).total, 0);
  const catalog = await view('catalog?kind=image&type=Lifestyle&series=GR-Ultra');
  assert.equal(catalog.total, 1);
  assert.deepEqual(catalog.models, [
    { name: 'GR-MT11', count: 1 },
    { name: 'GR-MW65', count: 1 },
  ]);
  response = await upload(false, true);
  assert.equal(response.status, 201);
  const legacy = await response.json();
  assert.deepEqual(legacy.modelTags, ['GR-MT11']);
  await execute(
    "UPDATE assets SET typeTags=NULL, seriesTags=NULL, modelTags=NULL, themeTags=NULL, sourceTags=NULL, sourceType=NULL, sourceTypeTags=NULL, aspectRatio=NULL, aspectRatioTags=NULL, vehicleBrand=NULL, vehicleBrandTags=NULL, vehicleBrandModel=NULL, commercialUseStatus=NULL, commercialUseStatusTags=NULL, licenseTerm=NULL, operatorName=NULL, status='published' WHERE id=?",
    [legacy.id],
  );
  const legacyResult = await view('assets?type=Product&series=GR-Pro&model=GR-MT11');
  assert.equal(legacyResult.total, 2);
  assert.deepEqual(
    legacyResult.items.find((item: { id: string }) => item.id === legacy.id).modelTags,
    ['GR-MT11'],
  );
  const oldAsset = legacyResult.items.find((item: { id: string }) => item.id === legacy.id);
  assert.deepEqual(oldAsset.themeTags, ['INSTALLATION']);
  assert.deepEqual(oldAsset.sourceTags, ['RAW']);
  assert.deepEqual(oldAsset.sourceTypeTags, []);
  assert.deepEqual(oldAsset.aspectRatioTags, []);
  assert.deepEqual(oldAsset.vehicleBrandTags, []);
  assert.equal(oldAsset.vehicleBrandModel, '');
  assert.deepEqual(oldAsset.commercialUseStatusTags, []);
  assert.equal(oldAsset.licenseTerm, '');
  assert.equal(oldAsset.operatorName, '');
  response = await fetch(`${base}/api/admin/assets/${legacy.id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ name: 'Updated legacy' }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).themeTags, ['INSTALLATION']);
  assert.equal(
    (await view('catalog?type=Product&series=GR-Pro')).models.find(
      (item: { name: string }) => item.name === 'GR-MT11',
    ).count,
    2,
  );
  await execute('UPDATE assets SET series=?, seriesTags=? WHERE id=?', [
    'Legacy series',
    '["Legacy series"]',
    legacy.id,
  ]);
  response = await fetch(`${base}/api/admin/assets/${legacy.id}`, {
    method: 'PATCH',
    headers: {
      ...headers(),
      'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!,
      'X-ERP-Operator': encodeURIComponent('张三 ERP'),
    },
    body: JSON.stringify({ name: 'Keep legacy series', operatorName: 'spoofed' }),
  });
  assert.equal(response.status, 200);
  const preserved = await response.json();
  assert.deepEqual(preserved.seriesTags, ['Legacy series']);
  assert.equal(preserved.operatorName, '张三 ERP');
  assert.deepEqual(
    (await (await fetch(`${base}/api/admin/metadata-options`, { headers: headers() })).json())
      .series,
    options.series,
  );
  response = await fetch(`${base}/api/admin/assets/${legacy.id}`, {
    method: 'PATCH',
    headers: {
      ...headers(),
      'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!,
      'X-ERP-Operator': '%',
    },
    body: JSON.stringify({ status: 'draft' }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).operatorName, 'ERP 管理员');
  await fetch(`${base}/api/admin/assets/${legacy.id}`, { method: 'DELETE', headers: headers() });
  assert.equal((await fetch(`${base}${asset.url}`)).status, 401);
  assert.equal(
    (await fetch(`${base}${asset.url}`, { headers: { Cookie: viewerCookie, Range: 'bytes=0-7' } }))
      .status,
    206,
  );
  assert.equal(
    (await fetch(`${base}/api/assets/${asset.id}/download`, { headers: { Cookie: viewerCookie } }))
      .status,
    200,
  );
  assert.equal(
    (await fetch(`${base}/api/admin/assets`, { headers: { Cookie: viewerCookie } })).status,
    401,
  );
  assert.equal(
    (
      await fetch(`${base}/api/admin/assets`, {
        headers: { 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY! },
      })
    ).status,
    200,
  );
  response = await fetch(`${base}/api/admin/h5-accounts/${user.id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ password: '12345' }),
  });
  assert.equal(response.status, 400);
  response = await fetch(`${base}/api/admin/h5-accounts/${user.id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ password: '654321' }),
  });
  assert.equal(response.status, 200);
  assert.equal(
    (await fetch(`${base}/api/assets`, { headers: { Cookie: viewerCookie } })).status,
    401,
  );
  response = await fetch(`${base}/api/viewer/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username: 'partner01', password: '654321' }),
  });
  assert.equal(response.status, 200);
  viewerCookie = response.headers.get('set-cookie')!.split(';')[0]!;
  await fetch(`${base}/api/admin/h5-accounts/${user.id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(
    (await fetch(`${base}/api/assets`, { headers: { Cookie: viewerCookie } })).status,
    401,
  );
  response = await fetch(`${base}/api/viewer/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username: 'partner01', password: '654321' }),
  });
  assert.equal(response.status, 401);
  await fetch(`${base}/api/admin/assets/${asset.id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ status: 'draft' }),
  });
  response = await fetch(`${base}/api/assets/${asset.id}`, { headers: { Cookie: viewerCookie } });
  assert.equal(response.status, 401);
  await fetch(`${base}/api/admin/h5-accounts/${user.id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ enabled: true }),
  });
  response = await fetch(`${base}/api/viewer/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username: 'partner01', password: '654321' }),
  });
  viewerCookie = response.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal(
    (await fetch(`${base}/api/assets/${asset.id}`, { headers: { Cookie: viewerCookie } })).status,
    404,
  );
  assert.equal(
    (await fetch(`${base}${asset.url}`, { headers: { Cookie: viewerCookie } })).status,
    404,
  );
  assert.equal(
    (await fetch(`${base}/api/assets/${asset.id}/download`, { headers: { Cookie: viewerCookie } }))
      .status,
    404,
  );
  await fetch(`${base}/api/admin/assets/${asset.id}`, { method: 'DELETE', headers: headers() });
  assert.equal(
    (await (await fetch(`${base}/api/admin/assets`, { headers: headers() })).json()).total,
    0,
  );
});
