import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedRegistration } from './helpers/registration.js';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { Readable } from 'node:stream';
import type { OssReader, MediaDeliveryOptions } from '../server/oss-storage.js';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-delivery-'));
Object.assign(process.env, {
  DB_CLIENT: 'sqlite',
  SQLITE_PATH: path.join(folder, 'test.sqlite'),
  UPLOAD_DIR: path.join(folder, 'uploads'),
  MEDIA_STORAGE: 'local',
  SESSION_SECRET: 'delivery-session-secret-at-least-thirty-two-characters',
  ERP_SERVICE_KEY: 'delivery-erp-secret-at-least-thirty-two-characters',
});
// Import config only after setting the isolated test paths.
const { initializeDatabase, closeDatabase, execute, query } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { readOnlyImportSource, configuredReader, MediaStorageError } = await import(
  '../server/oss-storage.js'
);
const calls: { bucket: string; key: string; options: MediaDeliveryOptions }[] = [];
let originalReads = 0;
let metadataReads = 0;
const source: OssReader = {
  bucket: 'source-bucket',
  deliveryOrigin: 'https://source.example',
  list: async (prefix) => ({
    objects:
      prefix === 'Images/'
        ? [{ key: 'Images/a.jpeg', size: 9_000_000 }]
        : [{ key: 'Videos/a.mp4', size: 50_000_000 }],
    nextCursor: null,
  }),
  read: async (key, options) => {
    if (options.head) {
      metadataReads++;
      if (key.endsWith('missing.mp4')) throw new MediaStorageError(404, 'OSS 文件不存在');
      return { status: 200, headers: { 'content-length': '50000000' } };
    }
    originalReads++;
    return { status: 200, headers: {}, stream: Readable.from('original') };
  },
  async signedUrl(key, options) {
    calls.push({ bucket: this.bucket, key, options });
    const url = new URL(key, 'https://source.example/');
    url.searchParams.set(
      'mode',
      options.preview || (options.snapshot ? 'cover' : options.downloadName ? 'download' : 'play'),
    );
    return url.href;
  },
};
const admin = { 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!, 'X-Requested-With': 'GRXMedia' };
let server: Server, base: string, viewer: { Cookie: string };
before(async () => {
  await initializeDatabase();
  server = (await createApp(undefined, source)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const response = await fetch(`${base}/api/viewer/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
    body: JSON.stringify({
      username: 'delivery-check',
      password: '123456',
      ...(await verifiedRegistration('delivery-check')),
    }),
  });
  assert.equal(response.status, 201);
  viewer = { Cookie: response.headers.get('set-cookie')!.split(';')[0]! };
  for (const prefix of ['Images/', 'Videos/']) {
    const imported = await fetch(`${base}/api/admin/oss-import`, {
      method: 'POST',
      headers: { ...admin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix }),
    });
    assert.equal(imported.status, 200);
  }
});
after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});

test('browser delivery checks login and publication before redirecting, supports media Range and avoids file proxying', async () => {
  const rows = await query('SELECT * FROM assets');
  for (const row of rows) {
    const urls = [
      `/media/${row.filename}`,
      `/api/assets/${row.id}/download`,
      row.kind === 'video'
        ? `/api/assets/${row.id}/cover`
        : `/api/assets/${row.id}/preview?size=card`,
    ];
    const prepareUrl = `${base}/api/assets/${row.id}/download-link`;
    assert.equal((await fetch(prepareUrl)).status, 401);
    assert.equal((await fetch(prepareUrl, { headers: viewer })).status, 404);
    for (const url of urls) {
      assert.equal((await fetch(`${base}${url}`, { redirect: 'manual' })).status, 401);
      assert.equal(
        (await fetch(`${base}${url}`, { headers: viewer, redirect: 'manual' })).status,
        404,
      );
    }
    await execute("UPDATE assets SET status='published' WHERE id=?", [row.id]);
    const prepared = await fetch(prepareUrl, { headers: viewer });
    assert.equal(prepared.status, 200);
    assert.match(prepared.headers.get('cache-control')!, /private, no-store/);
    assert.ok(
      prepared.headers
        .get('content-security-policy')!
        .includes("frame-src 'self' https://source.example"),
    );
    const downloadLink = await prepared.json();
    assert.equal(new URL(downloadLink.url).origin, source.deliveryOrigin);
    assert.equal(new URL(downloadLink.url).searchParams.get('mode'), 'download');
    assert.equal(downloadLink.filename, row.originalName);
    assert.equal(downloadLink.refreshAfterSeconds, 300);
    for (const url of urls) {
      const response = await fetch(`${base}${url}`, {
        headers: { ...viewer, Range: 'bytes=0-1' },
        redirect: 'manual',
      });
      assert.equal(response.status, 302);
      const destination = new URL(response.headers.get('location')!);
      assert.equal(destination.origin, source.deliveryOrigin);
      assert.equal(decodeURIComponent(destination.pathname.slice(1)), row.ossKey);
      assert.match(response.headers.get('cache-control')!, /private, no-store/);
      assert.ok(
        response.headers
          .get('content-security-policy')!
          .includes("media-src 'self' blob: https://source.example"),
      );
    }
    const downloadCall = calls.find((call) => call.key === row.ossKey && call.options.downloadName);
    assert.equal(downloadCall?.options.downloadName, row.originalName);
    const playbackCall = calls.find((call) => call.key === row.ossKey && call.options.inlineName);
    assert.equal(playbackCall?.options.inlineName, downloadLink.filename);
    await execute("UPDATE assets SET status='draft' WHERE id=?", [row.id]);
    assert.equal((await fetch(prepareUrl, { headers: viewer })).status, 404);
    for (const url of urls)
      assert.equal(
        (await fetch(`${base}${url}`, { headers: viewer, redirect: 'manual' })).status,
        404,
      );
    await execute("UPDATE assets SET ossBucket='unconfigured',status='published' WHERE id=?", [
      row.id,
    ]);
    assert.equal(
      (await fetch(`${base}${urls[0]}`, { headers: viewer, redirect: 'manual' })).status,
      503,
    );
    assert.equal((await fetch(prepareUrl, { headers: viewer })).status, 503);
  }
  assert.equal(originalReads, 0);
  assert.equal(metadataReads, 2);
  assert.ok(calls.every((call) => call.bucket === 'source-bucket'));
  await assert.rejects(
    readOnlyImportSource(source).signedUrl!('EICMA-videos/x.mp4', { mime: 'video/mp4' }),
    { status: 404 },
  );
});

test('download preparation reports missing originals and rejects keys outside the import folders', async () => {
  const [row] = await query('SELECT * FROM assets WHERE kind=?', ['video']);
  for (const [key, message] of [
    ['Videos/missing.mp4', 'OSS 文件不存在'],
    ['EICMA-videos/private.mp4', '素材不在允许读取的 OSS 目录中'],
  ]) {
    await execute("UPDATE assets SET ossBucket=?,ossKey=?,status='published' WHERE id=?", [
      source.bucket,
      key!,
      row!.id,
    ]);
    const response = await fetch(`${base}/api/assets/${row!.id}/download-link`, {
      headers: viewer,
    });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).message, message);
  }
  assert.equal(originalReads, 0);
});

test('local download preparation checks file existence without transferring file bytes', async () => {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
    'base64',
  );
  const form = new FormData();
  form.set('name', 'local-download');
  form.set('kind', 'image');
  form.set('status', 'published');
  form.set('file', new Blob([image]), '原图.png');
  const uploaded = await fetch(`${base}/api/admin/assets`, {
    method: 'POST',
    headers: admin,
    body: form,
  });
  assert.equal(uploaded.status, 201);
  const asset = await uploaded.json();
  const url = `${base}/api/assets/${asset.id}/download-link`;
  const prepared = await fetch(url, { headers: viewer });
  assert.equal(prepared.status, 200);
  assert.equal((await prepared.json()).url, `/api/assets/${asset.id}/download`);
  await execute('UPDATE assets SET demo=1 WHERE id=?', [asset.id]);
  assert.equal((await fetch(url, { headers: viewer })).status, 400);
  await execute('UPDATE assets SET demo=0 WHERE id=?', [asset.id]);
  await unlink(path.join(folder, 'uploads', asset.filename));
  const missing = await fetch(url, { headers: viewer });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).message, '原文件不存在');
});

test('V4 delivery URLs use a public HTTPS endpoint, fixed transforms and safe attachment names', async () => {
  const storage = configuredReader(
    {
      bucket: 'source-bucket',
      region: 'oss-cn-guangzhou',
      endpoint: 'https://oss-cn-guangzhou-internal.aliyuncs.com',
      accessKeyId: 'fixture-access-id',
      accessKeySecret: 'fixture-access-secret',
      authorizationV4: true,
      secure: true,
    },
    'source-bucket',
  );
  assert.equal(storage.deliveryOrigin, 'https://source-bucket.oss-cn-guangzhou.aliyuncs.com');
  const url = new URL(
    await storage.signedUrl!('Videos/测试 #1.mp4', {
      mime: 'video/mp4',
      downloadName: '测试 "#1\r\n.mp4',
    }),
  );
  assert.equal(url.origin, storage.deliveryOrigin);
  assert.equal(decodeURIComponent(url.pathname), '/Videos/测试 #1.mp4');
  assert.equal(url.searchParams.get('x-oss-expires'), '3600');
  assert.equal(url.searchParams.get('x-oss-range-behavior'), 'standard');
  assert.equal(url.searchParams.has('response-content-type'), false);
  assert.ok(url.searchParams.has('x-oss-signature'));
  const disposition = url.searchParams.get('response-content-disposition')!;
  assert.ok(disposition.startsWith('attachment;'));
  assert.ok(!/[\r\n]/.test(disposition));
  assert.ok(disposition.includes("filename*=UTF-8''"));
  const preview = new URL(
    await storage.signedUrl!('Images/a.jpeg', { mime: 'image/webp', preview: 'card' }),
  );
  assert.equal(preview.searchParams.get('x-oss-expires'), '300');
  assert.equal(preview.searchParams.has('response-content-type'), false);
  assert.match(preview.searchParams.get('x-oss-process')!, /w_480,h_480/);
  const playback = new URL(await storage.signedUrl!('Videos/a.mp4', { mime: 'video/mp4' }));
  const snapshot = new URL(
    await storage.signedUrl!('Videos/a.mp4', { mime: 'image/jpeg', snapshot: true }),
  );
  assert.equal(playback.searchParams.has('response-content-type'), false);
  assert.equal(playback.searchParams.get('response-content-disposition'), 'inline');
  const namedPlayback = new URL(
    await storage.signedUrl!('Videos/a.mp4', {
      mime: 'video/mp4',
      inlineName: 'Lifestyle_GR-Pro_GR-MT7+GR-MT13_展会_OFF.mp4',
    }),
  );
  assert.equal(namedPlayback.searchParams.get('x-oss-expires'), '3600');
  const inlineDisposition = namedPlayback.searchParams.get('response-content-disposition')!;
  assert.ok(inlineDisposition.startsWith('inline;'));
  assert.ok(
    inlineDisposition.includes(
      `filename*=UTF-8''${encodeURIComponent('Lifestyle_GR-Pro_GR-MT7+GR-MT13_展会_OFF.mp4')}`,
    ),
  );
  assert.equal(snapshot.searchParams.has('response-content-type'), false);
  assert.equal(snapshot.searchParams.get('x-oss-expires'), '300');
  assert.equal(snapshot.searchParams.get('x-oss-process'), 'video/snapshot,t_0,f_jpg,w_480,m_fast');
  assert.throws(
    () =>
      configuredReader(
        { accessKeyId: 'id', accessKeySecret: 'secret' },
        'source-bucket',
        'http://oss-cn-guangzhou.aliyuncs.com',
      ),
    /HTTPS/,
  );
});

test('private previews use a separate signed CDN path; downloads keep the original', async () => {
  const { randomUUID, createHash } = await import('node:crypto');
  const set = randomUUID();
  const [row] = await query("SELECT * FROM assets WHERE kind='video'");
  const env = {
    OSS_BUCKET: 'output',
    PREVIEW_CDN_BUCKET: 'output',
    PREVIEW_CDN_ORIGIN: 'https://cdn.example',
    PREVIEW_CDN_KEY: 'test-only-preview-key',
  };
  const previous = { ...process.env };
  Object.assign(process.env, env);
  const target = { ...source, bucket: 'output', put: async () => {}, remove: async () => {} };
  const api = (await createApp(target, source)).listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => api.once('listening', resolve));
    const host = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
    const url = `${host}/api/assets/${row!.id}`;
    const options = { headers: viewer, redirect: 'manual' as const };
    await execute(
      "UPDATE assets SET status='published',ossBucket=?,ossKey=?,previewSet=?,previewBucket=? WHERE id=?",
      [source.bucket, 'Videos/a.mp4', set, target.bucket, row!.id],
    );
    const asset = await (await fetch(url, options)).json();
    assert.equal(asset.previewSet, undefined);
    assert.equal(asset.previewUrl, `/api/assets/${row!.id}/rendition/video`);
    assert.equal((await fetch(host + asset.previewUrl)).status, 401);
    assert.equal((await fetch(url + '/rendition/detail', options)).status, 404);
    for (const [route, name] of [
      [asset.coverUrl, 'card.webp'],
      [asset.previewUrl, 'video.mp4'],
    ]) {
      const response = await fetch(host + route, options);
      assert.equal(response.status, 302);
      const signed = new URL(response.headers.get('location')!);
      assert.equal(signed.origin, env.PREVIEW_CDN_ORIGIN);
      assert.equal(signed.pathname, `/ERP/Previews/${set}/${name}`);
      const auth = signed.searchParams.get('auth_key')!;
      const token = auth.slice(0, -33);
      assert.match(token, /^\d{10}-[a-f0-9]{32}-0$/);
      assert.equal(
        auth.slice(-32),
        createHash('md5')
          .update(`${signed.pathname}-${token}-${env.PREVIEW_CDN_KEY}`)
          .digest('hex'),
      );
    }
    const original = await fetch(url + '/download', options);
    assert.match(original.headers.get('location')!, /^https:\/\/source.example\/Videos\/a.mp4/);
    await execute("UPDATE assets SET status='draft' WHERE id=?", [row!.id]);
    assert.equal((await fetch(host + asset.previewUrl, options)).status, 404);
  } finally {
    await execute(
      'UPDATE assets SET status=?,ossBucket=?,ossKey=?,previewSet=NULL,previewBucket=NULL WHERE id=?',
      [row!.status, row!.ossBucket, row!.ossKey, row!.id],
    );
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    await new Promise<void>((resolve) => api.close(() => resolve()));
  }
});
