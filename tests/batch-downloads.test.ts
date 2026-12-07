import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedRegistration } from './helpers/registration.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { Readable } from 'node:stream';
import type { OssReader } from '../server/oss-storage.js';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-batch-test-'));
Object.assign(process.env, {
  APP_ENV: '',
  NODE_ENV: 'test',
  DB_CLIENT: 'sqlite',
  SQLITE_PATH: path.join(folder, 'test.sqlite'),
  UPLOAD_DIR: path.join(folder, 'uploads'),
  MEDIA_STORAGE: 'local',
  SESSION_SECRET: 'batch-test-session-secret-at-least-32-characters',
  ERP_SERVICE_KEY: 'batch-test-service-key-at-least-32-characters',
  OSS_ACCESS_KEY_ID: '',
  OSS_ACCESS_KEY_SECRET: '',
  OSS_IMPORT_BUCKET: '',
});
const { initializeDatabase, closeDatabase, execute } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { assetMetadata } = await import('../server/assets.js');
const { archiveNames } = await import('../server/batch-downloads.js');
const json = { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' };
const bytes = Buffer.from('original bytes, not the cover');
const calls: string[] = [];
let activeStreams = 0;
const source: OssReader = {
  bucket: 'batch-source',
  async list() {
    throw new Error('No listing');
  },
  async read(key, options) {
    calls.push(`${options.head ? 'HEAD' : 'GET'} ${key}`);
    if (options.head) return { status: 200, headers: { 'content-length': String(bytes.length) } };
    assert.equal(activeStreams, 0, 'only one source stream is active at a time');
    activeStreams++;
    const stream = Readable.from(
      (async function* () {
        try {
          if (key.includes('broken')) {
            yield bytes.subarray(0, 2);
            throw new Error('Source connection failed');
          }
          if (key.includes('short')) {
            yield bytes.subarray(0, 2);
            return;
          }
          if (key.includes('slow')) await new Promise((resolve) => setTimeout(resolve, 300));
          yield bytes;
        } finally {
          activeStreams--;
        }
      })(),
    );
    return { status: 200, headers: { 'content-length': String(bytes.length) }, stream };
  },
};
let server: Server, base: string;
let viewer: Record<string, string>, other: Record<string, string>;
async function insert(id: string, extra = {}) {
  const row = {
    ...assetMetadata({ name: id, kind: 'image', status: 'published' }),
    id,
    filename: `${id}.png`,
    originalName: '原图.png',
    mime: 'image/png',
    size: bytes.length,
    demo: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  };
  await execute(
    `INSERT INTO assets (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
      .map(() => '?')
      .join(',')})`,
    Object.values(row),
  );
}
before(async () => {
  await initializeDatabase();
  server = (await createApp(undefined, source)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  for (const username of ['batch.viewer', 'batch.other']) {
    const response = await fetch(base + '/api/viewer/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        username,
        password: '123456',
        ...(await verifiedRegistration(username)),
      }),
    });
    assert.equal(response.status, 201);
    const headers = { ...json, Cookie: response.headers.get('set-cookie')!.split(';')[0]! };
    if (username === 'batch.viewer') viewer = headers;
    else other = headers;
  }
  await insert('local');
  await writeFile(path.join(process.env.UPLOAD_DIR!, 'local.png'), bytes);
  for (const id of ['remote', 'remote2', 'broken', 'short', 'slow', 'revoked'])
    await insert(id, { ossBucket: source.bucket, ossKey: `Images/${id}.png` });
  await insert('draft', { status: 'draft' });
  await insert('demo', { demo: 1 });
  await insert('missing');
  await insert('outside', { ossBucket: source.bucket, ossKey: 'Other/hidden.png' });
  await insert('oversize', { size: 3 * 1024 ** 3 });
});
after(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});
const prepare = (ids: string[], headers = viewer) =>
  fetch(base + '/api/assets/batch-downloads', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids }),
  });

// Parse ZIP central-directory records; stored originals are compared byte for byte.
function entries(zip: Buffer) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0, 'ZIP has a complete end record');
  const count = zip.readUInt16LE(end + 10),
    result: { name: string; bytes: Buffer }[] = [];
  let offset = zip.readUInt32LE(end + 16);
  for (let index = 0; index < count; index++) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50);
    assert.equal(zip.readUInt16LE(offset + 10), 0, 'original is stored without recompression');
    const size = zip.readUInt32LE(offset + 20),
      nameLength = zip.readUInt16LE(offset + 28);
    const local = zip.readUInt32LE(offset + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    result.push({
      name: zip.subarray(offset + 46, offset + 46 + nameLength).toString(),
      bytes: zip.subarray(start, start + size),
    });
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  return result;
}
test('batch endpoints require login, trusted origin, valid selection and published accessible originals', async () => {
  assert.equal((await prepare(['local'], json)).status, 401);
  assert.equal(
    (await prepare(['local'], { ...viewer, Origin: 'https://untrusted.invalid' })).status,
    403,
  );
  for (const [ids, status] of [
    [[], 400],
    [Array(51).fill('local'), 400],
    [['unknown'], 404],
    [['draft'], 404],
    [['demo'], 400],
    [['missing'], 404],
    [['outside'], 404],
    [['oversize'], 413],
  ] as [string[], number][])
    assert.equal((await prepare(ids)).status, status, ids.join(','));
});
test('ZIP preserves original bytes and Unicode filenames, deduplicates ids and checks ownership', async () => {
  const response = await prepare(['local', 'remote', 'remote2', 'local']);
  assert.equal(response.status, 201);
  const job = await response.json();
  assert.equal(job.count, 3);
  assert.equal(job.state, 'ready');
  assert.equal((await fetch(base + job.url, { headers: other })).status, 404);
  assert.equal((await fetch(base + job.url, { method: 'HEAD', headers: viewer })).status, 200);
  const download = await fetch(base + job.url, { headers: viewer });
  assert.match(download.headers.get('content-disposition')!, /attachment/);
  const files = entries(Buffer.from(await download.arrayBuffer()));
  assert.deepEqual(
    files.map((file) => file.name),
    ['原图.png', '原图 (2).png', '原图 (3).png'],
  );
  for (const file of files) assert.deepEqual(file.bytes, bytes);
  const status = await (
    await fetch(`${base}/api/assets/batch-downloads/${job.id}`, { headers: viewer })
  ).json();
  assert.equal(status.state, 'sent');
  assert.equal((await fetch(base + job.url, { headers: viewer })).status, 409);
  assert.deepEqual(
    calls.filter((call) => call.startsWith('GET ')),
    ['GET Images/remote.png', 'GET Images/remote2.png'],
  );
});
test('unpublishing after preparation blocks download before file transfer', async () => {
  const job = await (await prepare(['revoked'], other)).json();
  await execute("UPDATE assets SET status='draft' WHERE id='revoked'");
  const response = await fetch(base + job.url, { headers: other });
  assert.equal(response.status, 404);
  assert.equal(calls.includes('GET Images/revoked.png'), false);
});
test('source failure and truncated originals mark the batch failed instead of sending a valid partial ZIP', async () => {
  for (const id of ['broken', 'short']) {
    const job = await (await prepare([id], other)).json();
    await assert.rejects(async () => {
      const response = await fetch(base + job.url, { headers: other });
      await response.arrayBuffer();
    });
    const result = await (
      await fetch(`${base}/api/assets/batch-downloads/${job.id}`, { headers: other })
    ).json();
    assert.equal(result.state, 'failed');
  }
});
test('filenames cannot escape the ZIP directory and duplicates ignore case', () => {
  const names = archiveNames([
    { originalName: '../A.png' },
    { originalName: '..\\a.png' },
    { originalName: '...' },
  ]);
  assert.deepEqual(names, ['_A.png', '_a (2).png', 'asset']);
  assert.ok(names.every((name) => !/[\\/]/.test(name)));
});

test('one transfer per session is enforced and client cancellation stops the source', async () => {
  const first = await (await prepare(['slow'], other)).json();
  const second = await (await prepare(['local'], other)).json();
  const controller = new AbortController();
  const pending = fetch(base + first.url, { headers: other, signal: controller.signal })
    .then(async (response) => {
      await response.arrayBuffer();
    })
    .catch(() => {});
  for (let attempt = 0; attempt < 100 && !activeStreams; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(activeStreams, 1);
  assert.equal((await fetch(base + second.url, { headers: other })).status, 409);
  controller.abort();
  await pending;
  for (let attempt = 0; attempt < 100 && activeStreams; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(activeStreams, 0);
  const status = await (
    await fetch(`${base}/api/assets/batch-downloads/${first.id}`, { headers: other })
  ).json();
  assert.equal(status.state, 'failed');
  const retry = await fetch(base + second.url, { headers: other });
  assert.equal(retry.status, 200);
  assert.equal(entries(Buffer.from(await retry.arrayBuffer())).length, 1);
});
