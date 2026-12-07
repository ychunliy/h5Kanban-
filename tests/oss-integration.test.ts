import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedRegistration } from './helpers/registration.js';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { Readable } from 'node:stream';
import type { OssStorage } from '../server/oss-storage.js';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-oss-test-'));
process.env.SQLITE_PATH = path.join(folder, 'test.sqlite');
process.env.UPLOAD_DIR = path.join(folder, 'uploads');
process.env.DB_CLIENT = 'sqlite';
process.env.MEDIA_STORAGE = 'oss';
process.env.SESSION_SECRET = 'test-session-secret-at-least-thirty-two-characters';
process.env.ERP_SERVICE_KEY = 'test-erp-key-at-least-thirty-two-characters';

const { initializeDatabase, closeDatabase, query } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { MediaStorageError } = await import('../server/oss-storage.js');
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
  'base64',
);
const video = Buffer.alloc(64);
video.write('ftyp', 4);
video.write('mp42', 8);
const historicalImage = 'Images/2026/旧素材 100% #1.png';
const historicalVideo = 'Videos/旧视频.mp4';
const objects = new Map([
  [historicalImage, png],
  [historicalVideo, video],
]);
let failCover = false;
const storage: OssStorage = {
  bucket: 'grx-media-lib',
  async list(prefix, cursor) {
    if (prefix === 'Videos/')
      return { objects: [{ key: historicalVideo, size: video.length }], nextCursor: null };
    assert.equal(prefix, 'Images/');
    if (cursor) {
      assert.equal(cursor, 'page+2/=');
      return { objects: [{ key: historicalImage, size: png.length }], nextCursor: null };
    }
    return {
      objects: [
        { key: 'Images/subfolder/', size: 0 },
        { key: 'Images/other.svg', size: 100 },
        { key: 'EICMA-images/excluded.png', size: 100 },
      ],
      nextCursor: 'page+2/=',
    };
  },
  async put(key, filename) {
    if (failCover && key.startsWith('ERP/Covers/'))
      throw new MediaStorageError(502, '模拟封面上传失败');
    objects.set(key, await readFile(filename));
  },
  async read(key, { head, range }) {
    const data = objects.get(key);
    if (!data) throw new MediaStorageError(404, 'OSS 文件不存在');
    if (range) {
      assert.equal(range, 'bytes=0-7');
      return {
        status: 206,
        headers: { 'content-range': `bytes 0-7/${data.length}`, 'content-length': '8' },
        stream: Readable.from(data.subarray(0, 8)),
      };
    }
    return {
      status: 200,
      headers: { 'content-length': String(data.length) },
      stream: head ? undefined : Readable.from(data),
    };
  },
  async remove(key) {
    objects.delete(key);
  },
};

const admin = { 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY, 'X-Requested-With': 'GRXMedia' };
const content = { 'Content-Type': 'application/json' };
let server: Server, base: string, viewer: { Cookie: string };

before(async () => {
  await initializeDatabase();
  await closeDatabase();
  await initializeDatabase();
  server = (await createApp(storage)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const response = await fetch(`${base}/api/viewer/register`, {
    method: 'POST',
    headers: { ...content, 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({
      username: 'oss-viewer',
      ...(await verifiedRegistration('oss-viewer')),
      displayName: '素材库访客',
      password: '123456',
      confirmPassword: '123456',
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

test('historical import is scoped, paged and idempotent and preserves source objects', async () => {
  const endpoint = `${base}/api/admin/oss-import`;
  const preview = (prefix: string, cursor = '') =>
    fetch(`${endpoint}?${new URLSearchParams({ prefix, ...(cursor ? { cursor } : {}) })}`, {
      headers: admin,
    });
  const write = (prefix: string, cursor?: string) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { ...admin, ...content, 'X-ERP-Operator': encodeURIComponent('导入管理员') },
      body: JSON.stringify({ prefix, cursor }),
    });
  assert.equal((await fetch(`${endpoint}?prefix=Images%2F`, { headers: viewer })).status, 401);
  assert.equal((await write('EICMA-images/')).status, 400);
  const first = await (await preview('Images/')).json();
  assert.equal(first.skipped, 3);
  assert.equal(first.nextCursor, 'page+2/=');
  const second = await (await preview('Images/', first.nextCursor)).json();
  assert.equal(second.pending, 1);
  assert.equal(second.sample[0].key, historicalImage);
  assert.equal((await query('SELECT id FROM assets')).length, 0);
  assert.equal((await (await write('Images/', first.nextCursor)).json()).added, 1);
  assert.equal((await (await write('Videos/')).json()).added, 1);
  const [image] = await query('SELECT * FROM assets WHERE ossKey=?', [historicalImage]);
  assert.equal(image?.status, 'draft');
  assert.equal(image?.operatorName, '导入管理员');
  const catalog = await fetch(`${base}/api/assets`, { headers: viewer });
  assert.equal((await catalog.json()).total, 0);
  const media = `${base}/media/${image!.filename}`;
  assert.equal((await fetch(media, { headers: viewer })).status, 404);
  assert.equal((await fetch(media, { headers: admin })).status, 200);
  const update = (body: object) =>
    fetch(`${base}/api/admin/assets/${image!.id}`, {
      method: 'PATCH',
      headers: { ...admin, ...content },
      body: JSON.stringify(body),
    });
  const withoutCategories = await update({ status: 'published' });
  assert.equal(withoutCategories.status, 200);
  const unclassified = await withoutCategories.json();
  assert.deepEqual(unclassified.typeTags, []);
  assert.deepEqual(unclassified.seriesTags, []);
  assert.deepEqual(unclassified.modelTags, []);
  const published = await update({
    name: '已整理的素材',
    type: 'Product',
    series: 'GR-Pro',
    model: 'GR-MT11',
    status: 'published',
  });
  assert.equal(published.status, 200);
  const asset = await published.json();
  assert.equal(asset.importedFromOss, true);
  assert.ok(!('ossKey' in asset));
  assert.equal((await (await write('Images/', first.nextCursor)).json()).alreadyImported, 1);
  assert.equal(
    (await query('SELECT name FROM assets WHERE id=?', [image!.id]))[0]?.name,
    'Product_GR-Pro_GR-MT11',
  );
  assert.equal((await fetch(media, { headers: viewer })).status, 200);
  assert.equal(
    (await fetch(`${base}/api/admin/assets/${image!.id}`, { method: 'DELETE', headers: admin }))
      .status,
    200,
  );
  assert.ok(objects.has(historicalImage));
});

test('ERP video and cover must be stored before publication and support viewer Range requests', async () => {
  const upload = () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      name: 'ERP 视频',
      kind: 'video',
      type: 'Installation',
      series: 'GR-Pro',
      model: 'GR-MT11',
      status: 'published',
    }))
      form.set(key, value);
    form.set('file', new Blob([video]), 'erp.mp4');
    form.set('cover', new Blob([png]), 'cover.png');
    return fetch(`${base}/api/admin/assets`, { method: 'POST', headers: admin, body: form });
  };
  failCover = true;
  assert.equal((await upload()).status, 502);
  assert.ok(![...objects.keys()].some((key) => key.startsWith('ERP/')));
  assert.equal((await (await fetch(`${base}/api/assets`, { headers: viewer })).json()).total, 0);
  failCover = false;
  const response = await upload();
  assert.equal(response.status, 201);
  const asset = await response.json();
  assert.equal((await (await fetch(`${base}/api/catalog`, { headers: viewer })).json()).videos, 1);
  assert.equal((await fetch(`${base}${asset.url}`)).status, 401);
  const media = await fetch(`${base}${asset.url}`, { headers: { ...viewer, Range: 'bytes=0-7' } });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get('content-range'), `bytes 0-7/${video.length}`);
  assert.deepEqual(Buffer.from(await media.arrayBuffer()), video.subarray(0, 8));
  const cover = await fetch(`${base}${asset.coverUrl}`, { method: 'HEAD', headers: viewer });
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get('content-type'), 'image/png');
  const download = await fetch(`${base}/api/assets/${asset.id}/download`, { headers: viewer });
  assert.match(
    download.headers.get('content-disposition')!,
    /attachment.*Installation_GR-Pro_GR-MT11\.mp4/,
  );
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), video);
  await fetch(`${base}/api/admin/assets/${asset.id}`, {
    method: 'PATCH',
    headers: { ...content, ...admin },
    body: JSON.stringify({ status: 'draft' }),
  });
  assert.equal((await fetch(`${base}${asset.url}`, { headers: viewer })).status, 404);
  assert.equal(
    (await fetch(`${base}/api/admin/assets/${asset.id}`, { method: 'DELETE', headers: admin }))
      .status,
    200,
  );
  assert.ok(![...objects.keys()].some((key) => key.startsWith('ERP/')));
  assert.deepEqual(await readdir(process.env.UPLOAD_DIR!), []);
});
