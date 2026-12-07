import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedRegistration } from './helpers/registration.js';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { Readable } from 'node:stream';
import type { OssStorage } from '../server/oss-storage.js';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-oss-source-'));
process.env.SQLITE_PATH = path.join(folder, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(folder, 'uploads');
process.env.DB_CLIENT = 'sqlite';
process.env.MEDIA_STORAGE = 'oss';
process.env.SESSION_SECRET = 'source-test-session-secret-at-least-thirty-two-characters';
process.env.ERP_SERVICE_KEY = 'source-test-erp-key-at-least-thirty-two-characters';

const { initializeDatabase, closeDatabase, query, execute } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { configuredOssImport, readOnlyImportSource, MediaStorageError } = await import(
  '../server/oss-storage.js'
);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
  'base64',
);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
const webp = Buffer.from('RIFF0000WEBPpreview');
const video = Buffer.alloc(64);
video.write('ftyp', 4);
video.write('mp42', 8);
const sourceImage = 'Images/原目录/旧素材 100% #1.png';
const sourceVideo = 'Videos/旧视频.mp4';
const sourceObjects = new Map([
  [sourceImage, png],
  [sourceVideo, video],
]);
// Matching keys in both buckets must never cause a source file to read from the upload bucket.
const uploadObjects = new Map([[sourceImage, Buffer.from('wrong bucket')]]);
const calls: { bucket: string; operation: string; key: string }[] = [];
let failCover = false;
function fakeStorage(bucket: string, objects: Map<string, Buffer>): OssStorage {
  return {
    bucket,
    async list(prefix) {
      calls.push({ bucket, operation: 'list', key: prefix });
      return {
        objects: [...objects]
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, data]) => ({ key, size: data.length })),
        nextCursor: null,
      };
    },
    async read(key, { head, range }) {
      calls.push({ bucket, operation: 'read', key });
      const data = objects.get(key);
      if (!data) throw new MediaStorageError(404, 'OSS 文件不存在');
      return range
        ? {
            status: 206,
            headers: { 'content-range': `bytes 0-7/${data.length}`, 'content-length': '8' },
            stream: Readable.from(data.subarray(0, 8)),
          }
        : {
            status: 200,
            headers: { 'content-length': String(data.length) },
            stream: head ? undefined : Readable.from(data),
          };
    },
    async snapshot(key) {
      calls.push({ bucket, operation: 'snapshot', key });
      if (!objects.has(key)) throw new MediaStorageError(404, 'OSS 文件不存在');
      return {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
        stream: Readable.from(jpeg),
      };
    },
    async preview(key, size) {
      calls.push({ bucket, operation: `preview-${size}`, key });
      if (!objects.has(key)) throw new MediaStorageError(404, 'OSS 文件不存在');
      return { status: 200, headers: {}, stream: Readable.from(webp) };
    },
    async put(key, filename) {
      calls.push({ bucket, operation: 'put', key });
      assert.equal(bucket, 'h5kanban-media-test');
      if (failCover && key.startsWith('ERP/Covers/'))
        throw new MediaStorageError(502, '模拟封面上传失败');
      objects.set(key, await readFile(filename));
    },
    async remove(key) {
      calls.push({ bucket, operation: 'remove', key });
      assert.equal(bucket, 'h5kanban-media-test');
      objects.delete(key);
    },
  };
}
const source = fakeStorage('grx-media-lib', sourceObjects);
const uploads = fakeStorage('h5kanban-media-test', uploadObjects);
const admin = { 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY, 'X-Requested-With': 'GRXMedia' };
const json = { ...admin, 'Content-Type': 'application/json' };
let server: Server, base: string, viewer: { Cookie: string };
before(async () => {
  await initializeDatabase();
  server = (await createApp(uploads, source)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const response = await fetch(`${base}/api/viewer/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({
      username: 'source-viewer',
      password: '123456',
      ...(await verifiedRegistration('source-viewer')),
    }),
  });
  assert.equal(response.status, 201);
  viewer = { Cookie: response.headers.get('set-cookie')!.split(';')[0]! };
});
after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});

test('import source exposes only Images/Videos reads and requires complete optional credentials', async () => {
  const reader = readOnlyImportSource(source);
  assert.ok(!('put' in reader));
  assert.ok(!('remove' in reader));
  await assert.rejects(reader.list('ERP/'), { status: 400 });
  await assert.rejects(reader.read('EICMA-images/hidden.png', { head: false }), { status: 404 });
  await assert.rejects(reader.snapshot!('EICMA-videos/hidden.mp4'), { status: 404 });
  await assert.rejects(reader.preview!('EICMA-images/hidden.png', 'card'), { status: 404 });
  const keys = [
    'OSS_IMPORT_BUCKET',
    'OSS_IMPORT_ACCESS_KEY_ID',
    'OSS_IMPORT_ACCESS_KEY_SECRET',
    'OSS_ACCESS_KEY_ID',
    'OSS_ACCESS_KEY_SECRET',
  ];
  const previous = keys.map((key) => process.env[key]);
  try {
    for (const key of keys) delete process.env[key];
    assert.equal(configuredOssImport(uploads), uploads);
    process.env.OSS_IMPORT_BUCKET = 'grx-media-lib';
    assert.throws(() => configuredOssImport(uploads), /complete AccessKey/);
    process.env.OSS_ACCESS_KEY_ID = 'test-placeholder-id';
    process.env.OSS_ACCESS_KEY_SECRET = 'test-placeholder-secret';
    const configured = configuredOssImport(uploads)!;
    assert.equal(configured.bucket, 'grx-media-lib');
    assert.ok(!('put' in configured));
    assert.ok(!('remove' in configured));
    process.env.OSS_IMPORT_ACCESS_KEY_ID = 'test-source-id';
    assert.throws(() => configuredOssImport(uploads), /complete AccessKey/);
    process.env.OSS_IMPORT_ACCESS_KEY_SECRET = 'test-source-secret';
    assert.equal(configuredOssImport(uploads)!.bucket, 'grx-media-lib');
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});

test('original bucket imports to drafts, publishes, previews and downloads without changing original files', async () => {
  const endpoint = `${base}/api/admin/oss-import`;
  const preview = await fetch(`${endpoint}?prefix=Images%2F`, { headers: admin });
  assert.equal(preview.status, 200);
  const page = await preview.json();
  assert.equal(page.bucket, 'grx-media-lib');
  assert.equal(page.pending, 1);
  assert.equal(page.sample[0].key, sourceImage);
  assert.equal((await query('SELECT id FROM assets')).length, 0);
  for (const prefix of ['Images/', 'Videos/']) {
    const result = await fetch(endpoint, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ prefix }),
    });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).added, 1);
  }
  for (const [key, data] of sourceObjects) {
    const [row] = await query('SELECT * FROM assets WHERE ossKey=?', [key]);
    assert.equal(row!.ossBucket, 'grx-media-lib');
    assert.equal(row!.status, 'draft');
    const url = `${base}/media/${row!.filename}`;
    const coverUrl = `${base}/api/assets/${row!.id}/cover`;
    const previewUrl = `${base}/api/assets/${row!.id}/preview`;
    if (key === sourceImage) {
      assert.equal((await fetch(previewUrl)).status, 401);
      assert.equal((await fetch(previewUrl, { headers: viewer })).status, 404);
    }
    if (key === sourceVideo) {
      assert.equal((await fetch(coverUrl)).status, 401);
      assert.equal((await fetch(coverUrl, { headers: viewer })).status, 404);
    }
    assert.equal((await fetch(url, { headers: viewer })).status, 404);
    assert.deepEqual(Buffer.from(await (await fetch(url, { headers: admin })).arrayBuffer()), data);
    const published = await fetch(`${base}/api/admin/assets/${row!.id}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({
        type: 'Product',
        series: 'GR-Pro',
        model: 'GR-MT11',
        status: 'published',
      }),
    });
    assert.equal(published.status, 200);
    if (key === sourceImage) {
      const asset = await published.json();
      assert.equal(asset.coverUrl, `/api/assets/${row!.id}/preview?size=card`);
      assert.equal(asset.previewUrl, `/api/assets/${row!.id}/preview?size=detail`);
      assert.equal(asset.url, `/media/${row!.filename}`);
      for (const size of ['card', 'detail']) {
        const preview = await fetch(`${previewUrl}?size=${size}`, { headers: viewer });
        assert.equal(preview.status, 200);
        assert.equal(preview.headers.get('content-type'), 'image/webp');
        assert.match(preview.headers.get('cache-control')!, /private, no-store/);
        assert.deepEqual(Buffer.from(await preview.arrayBuffer()), webp);
        assert.equal((await fetch(`${previewUrl}?size=${size}`, { headers: viewer })).status, 200);
        assert.equal(
          calls.filter((call) => call.operation === `preview-${size}` && call.key === key).length,
          1,
        );
      }
      assert.equal((await fetch(`${previewUrl}?size=9000`, { headers: viewer })).status, 400);
      await execute("UPDATE assets SET status='draft' WHERE id=?", [row!.id]);
      assert.equal((await fetch(previewUrl, { headers: viewer })).status, 404);
      await execute("UPDATE assets SET status='published' WHERE id=?", [row!.id]);
    }
    if (key === sourceVideo) {
      assert.equal((await fetch(previewUrl, { headers: viewer })).status, 404);
      const asset = await published.json();
      assert.equal(asset.coverUrl, `/api/assets/${row!.id}/cover`);
      const firstCover = await fetch(coverUrl, { headers: viewer });
      assert.equal(firstCover.status, 200);
      assert.equal(firstCover.headers.get('content-type'), 'image/jpeg');
      assert.match(firstCover.headers.get('cache-control')!, /private/);
      assert.deepEqual(Buffer.from(await firstCover.arrayBuffer()), jpeg);
      assert.equal((await fetch(coverUrl, { headers: viewer })).status, 200);
      assert.equal(
        calls.filter((call) => call.operation === 'snapshot' && call.key === key).length,
        1,
      );
      await execute("UPDATE assets SET status='draft' WHERE id=?", [row!.id]);
      assert.equal((await fetch(coverUrl, { headers: viewer })).status, 404);
      await execute("UPDATE assets SET status='published' WHERE id=?", [row!.id]);
    }
    const head = await fetch(url, { method: 'HEAD', headers: viewer });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(data.length));
    const range = await fetch(url, { headers: { ...viewer, Range: 'bytes=0-7' } });
    assert.equal(range.status, 206);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), data.subarray(0, 8));
    const download = await fetch(`${base}/api/assets/${row!.id}/download`, { headers: viewer });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition')!, /attachment/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), data);
    // A bucket not explicitly configured must never fall back to another bucket.
    for (const bucket of ['unconfigured-bucket', '', null]) {
      await execute('UPDATE assets SET ossBucket=? WHERE id=?', [bucket, row!.id]);
      assert.equal((await fetch(url, { headers: viewer })).status, 503);
    }
    await execute('UPDATE assets SET ossBucket=? WHERE id=?', ['grx-media-lib', row!.id]);
    assert.equal(
      (await fetch(`${base}/api/admin/assets/${row!.id}`, { method: 'DELETE', headers: admin }))
        .status,
      200,
    );
    assert.ok(sourceObjects.has(key));
  }
  assert.ok(
    calls
      .filter((call) => call.operation === 'list')
      .every((call) => call.bucket === source.bucket),
  );
  assert.ok(
    !calls.some(
      (call) => call.bucket === source.bucket && ['put', 'remove'].includes(call.operation),
    ),
  );
});

test('new uploads and failed upload cleanup use only the test bucket', async () => {
  const upload = () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      name: '新素材',
      kind: 'video',
      type: 'Product',
      series: 'GR-Pro',
      model: 'GR-MT11',
      status: 'published',
    }))
      form.set(key, value);
    form.set('file', new Blob([video]), 'new.mp4');
    form.set('cover', new Blob([png]), 'cover.png');
    return fetch(`${base}/api/admin/assets`, { method: 'POST', headers: admin, body: form });
  };
  failCover = true;
  assert.equal((await upload()).status, 502);
  assert.ok(![...uploadObjects.keys()].some((key) => key.startsWith('ERP/')));
  failCover = false;
  const response = await upload();
  assert.equal(response.status, 201);
  const asset = await response.json();
  const [row] = await query('SELECT * FROM assets WHERE id=?', [asset.id]);
  assert.equal(row!.ossBucket, 'h5kanban-media-test');
  assert.deepEqual(
    Buffer.from(await (await fetch(`${base}${asset.url}`, { headers: viewer })).arrayBuffer()),
    video,
  );
  assert.equal(
    (await fetch(`${base}${asset.coverUrl}`, { method: 'HEAD', headers: viewer })).status,
    200,
  );
  assert.equal(
    (await fetch(`${base}/api/admin/assets/${asset.id}`, { method: 'DELETE', headers: admin }))
      .status,
    200,
  );
  assert.equal(sourceObjects.size, 2);
  assert.ok(![...uploadObjects.keys()].some((key) => key.startsWith('ERP/')));
  assert.ok(
    calls
      .filter((call) => ['put', 'remove'].includes(call.operation))
      .every((call) => call.bucket === 'h5kanban-media-test' && call.key.startsWith('ERP/')),
  );
  assert.deepEqual(await readdir(process.env.UPLOAD_DIR!), []);
});
