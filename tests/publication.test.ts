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
