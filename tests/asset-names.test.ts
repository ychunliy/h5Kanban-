import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { assetDisplayName, assetDownloadName, originalAssetStem } from '../shared/asset-names.js';
import type { MediaDeliveryOptions, OssReader } from '../server/oss-storage.js';

test('name uses every selected field in ERP order, skips blanks and joins multi-select values', () => {
  assert.equal(
    assetDisplayName({
      sourceTypeTags: ['CTR-MIX'],
      typeTags: ['Lifestyle'],
      seriesTags: ['GR-Pro'],
      modelTags: ['GR-MT7'],
      themeTags: ['EXHIBITION'],
      sourceTags: ['OFF'],
    }),
    'CTR-MIX_Lifestyle_GR-Pro_GR-MT7_EXHIBITION_OFF',
  );
  const values = {
    sourceTypeTags: ['CTR-MIX', 'RAW', 'raw'],
    typeTags: ['Lifestyle', 'Product'],
    seriesTags: ['GR-Pro'],
    modelTags: ['GR-MT7', 'GR-MT11'],
    sku: ' SKU-1 ',
    platform: 'Instagram',
    themeTags: ['EXHIBITION'],
    sourceTags: ['OFF'],
    aspectRatioTags: ['9:16', '16:9'],
    vehicleBrandTags: ['BMW', 'KTM'],
    vehicleBrandModel: 'R 1250 GS',
    commercialUseStatusTags: ['Permitted', 'Social Media Only'],
    licenseTerm: '2026',
    status: 'published',
    creator: 'Hidden person',
    name: 'Client supplied name',
  };
  assert.equal(
    assetDisplayName(values),
    'CTR-MIX+RAW_Lifestyle+Product_GR-Pro_GR-MT7+GR-MT11_SKU-1_Instagram_EXHIBITION_OFF_9x16+16x9_BMW+KTM_R-1250-GS_Permitted+Social-Media-Only',
  );
  assert.equal(assetDisplayName({ typeTags: [], type: 'stale' }, 'Old name'), 'Old name');
  assert.equal(
    assetDisplayName({ sourceTypeTags: '["RAW","OFF"]', model: 'GR-MT7' }),
    'RAW+OFF_GR-MT7',
  );
  assert.equal(assetDisplayName({ sourceTypeTags: 'invalid JSON', sourceType: 'OFF' }), 'OFF');
});

test('download names keep one trusted extension, sanitize paths and fit multibyte filename limits', () => {
  assert.equal(
    assetDownloadName({ name: 'Old.mp4.mp4', originalName: 'upload.mp4', mime: 'video/mp4' }),
    'Old.mp4',
  );
  assert.equal(assetDownloadName({ name: 'A.jpg.png', mime: 'image/png' }), 'A.png');
  assert.equal(
    assetDownloadName({ typeTags: ['中文'], originalName: 'old.jpeg', mime: 'image/jpeg' }),
    '中文.jpeg',
  );
  assert.equal(assetDownloadName({ name: 'CON', mime: 'image/png' }), '_CON.png');
  assert.equal(originalAssetStem('旧文件.mp4.mp4'), '旧文件');
  const invalid = assetDownloadName({ platform: '../Demo\\File\r\n:*?<>|"', mime: 'image/png' });
  assert.ok(!/[\\/\r\n:*?<>|"]/.test(invalid));
  assert.ok(!invalid.startsWith('.'));
  const input = { modelTags: Array(50).fill('中文🚲'.repeat(25)), mime: 'video/mp4' };
  const name = assetDownloadName(input);
  assert.ok(Buffer.byteLength(name) <= 220);
  assert.ok(!name.includes('\ufffd'));
  assert.match(name, /~[a-f0-9]{8}\.mp4$/);
  assert.equal(assetDownloadName(input), name);
  assert.notEqual(name, assetDownloadName({ ...input, sku: 'Different' }));
});

test('ERP integration and actual ERP share exactly the same preview implementation', async () => {
  const canonical = await readFile(new URL('../shared/asset-names.ts', import.meta.url), 'utf8');
  const mirror = await readFile(
    new URL('../integration/erp/frontend/src/utils/asset-names.ts', import.meta.url),
    'utf8',
  );
  assert.equal(mirror, canonical);
});

const folder = await mkdtemp(path.join(tmpdir(), 'grx-asset-names-'));
Object.assign(process.env, {
  APP_ENV: '',
  NODE_ENV: 'test',
  DB_CLIENT: 'sqlite',
  SQLITE_PATH: path.join(folder, 'test.sqlite'),
  UPLOAD_DIR: path.join(folder, 'uploads'),
  MEDIA_STORAGE: 'local',
  SESSION_SECRET: 'asset-name-test-session-secret-at-least-32-characters',
  ERP_SERVICE_KEY: 'asset-name-test-erp-service-key-at-least-32-characters',
  OSS_ACCESS_KEY_ID: '',
  OSS_ACCESS_KEY_SECRET: '',
  OSS_IMPORT_BUCKET: '',
  SEED_DEMO: 'false',
});
const { initializeDatabase, closeDatabase, backfillAssetNames, execute, query } = await import(
  '../server/database.js'
);
const { createApp } = await import('../server/app.js');
const { assetMetadata } = await import('../server/assets.js');
const admin = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'GRXMedia',
  'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!,
};
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
  'base64',
);
const signed: { key: string; options: MediaDeliveryOptions }[] = [];
const storage: OssReader = {
  bucket: 'name-test-import',
  deliveryOrigin: 'https://media.example',
  async list() {
    throw new Error('Not used');
  },
  async read() {
    return { status: 200, headers: { 'content-length': String(png.length) } };
  },
  async signedUrl(key, options) {
    signed.push({ key, options });
    return 'https://media.example/original';
  },
};
let server: Server, base: string;
before(async () => {
  await initializeDatabase();
  server = (await createApp(undefined, storage)).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});
async function patch(id: string, body: unknown) {
  const response = await fetch(`${base}/api/admin/assets/${id}`, {
    method: 'PATCH',
    headers: admin,
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
async function insert(id: string, extra: Record<string, string | number | null> = {}) {
  const row = {
    ...assetMetadata({ name: 'Old name', kind: 'image', status: 'published' }),
    id,
    originalName: '旧文件.png.png',
    filename: `${id}.png`,
    mime: 'image/png',
    size: png.length,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    operatorName: 'Old operator',
    demo: 0,
    ...extra,
  };
  await execute(
    `INSERT INTO assets (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
      .map(() => '?')
      .join(',')})`,
    Object.values(row),
  );
}

test('upload and edit generate server-authoritative names and keep original files intact', async () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: 'Ignore client name',
    kind: 'image',
    status: 'published',
    sourceTypeTags: '["CTR-MIX"]',
    typeTags: '["Lifestyle","Product"]',
    modelTags: '["GR-MT7"]',
    aspectRatioTags: '["9:16"]',
  }))
    form.set(key, value);
  form.append('file', new Blob([png], { type: 'image/png' }), 'original.png.png');
  const response = await fetch(`${base}/api/admin/assets`, {
    method: 'POST',
    headers: { 'X-Requested-With': 'GRXMedia', 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY! },
    body: form,
  });
  assert.equal(response.status, 201, await response.clone().text());
  const asset = await response.json();
  assert.equal(asset.name, 'CTR-MIX_Lifestyle+Product_GR-MT7_9x16');
  assert.equal(asset.downloadName, `${asset.name}.png`);
  assert.equal(asset.originalName, 'original.png.png');
  const saved = await patch(asset.id, {
    typeTags: [],
    sourceTypeTags: ['OFF'],
    vehicleBrandModel: 'R 1250 GS',
    name: 'Tampered',
  });
  assert.equal(saved.name, 'OFF_GR-MT7_9x16_R-1250-GS');
  assert.equal(
    (await query('SELECT name FROM assets WHERE id=?', [asset.id]))[0]!.name,
    saved.name,
  );
  const detail = await (await fetch(`${base}/api/assets/${asset.id}`, { headers: admin })).json();
  assert.equal(detail.name, saved.name);
  const list = await (await fetch(`${base}/api/assets?q=R-1250-GS`, { headers: admin })).json();
  assert.equal(list.items[0].name, saved.name);
  assert.equal(
    (await patch(asset.id, { status: 'draft', licenseTerm: 'Changes do not rename' })).name,
    saved.name,
  );
  await patch(asset.id, { status: 'published' });
  const download = await fetch(`${base}/api/assets/${asset.id}/download`, { headers: admin });
  assert.match(download.headers.get('content-disposition')!, /OFF_GR-MT7_9x16_R-1250-GS\.png/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
  const playback = await fetch(`${base}${asset.url}`, { headers: admin });
  assert.equal(playback.status, 200);
  assert.match(
    playback.headers.get('content-disposition')!,
    /inline;.*OFF_GR-MT7_9x16_R-1250-GS\.png/,
  );
  assert.deepEqual(Buffer.from(await playback.arrayBuffer()), png);
  const [stored] = await query('SELECT * FROM assets WHERE id=?', [asset.id]);
  assert.equal(stored!.filename, asset.filename);
  assert.equal(stored!.originalName, asset.originalName);
  assert.deepEqual(await readFile(path.join(process.env.UPLOAD_DIR!, asset.filename)), png);
  const cleared = await patch(asset.id, {
    sourceTypeTags: [],
    modelTags: [],
    aspectRatioTags: [],
    vehicleBrandModel: '',
    name: '',
  });
  assert.equal(cleared.name, saved.name, 'clearing all fields preserves the previous name');
  assert.equal((await patch(asset.id, { name: 'Untrusted replacement' })).name, saved.name);
});

test('new upload with no classification or manual name falls back to the original stem', async () => {
  const form = new FormData();
  form.set('kind', 'image');
  form.append('file', new Blob([png]), 'upload.png.png');
  const response = await fetch(`${base}/api/admin/assets`, {
    method: 'POST',
    headers: { 'X-Requested-With': 'GRXMedia', 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY! },
    body: form,
  });
  assert.equal(response.status, 201);
  const row = await response.json();
  assert.equal(row.name, 'upload');
  assert.equal(row.downloadName, 'upload.png');
});

test('OSS download links and native downloads use the generated name without renaming objects', async () => {
  await insert('remote-name', {
    type: 'Product',
    typeTags: null,
    modelTags: '["GR-MT11","GR-MT7"]',
    ossBucket: storage.bucket,
    ossKey: 'Images/unchanged.png',
    ossImportIdentity: 'unchanged-identity',
  });
  const row = await patch('remote-name', { themeTags: ['REVIEW'] });
  assert.equal(row.name, 'Product_GR-MT11+GR-MT7_REVIEW');
  const link = await (
    await fetch(`${base}/api/assets/remote-name/download-link`, { headers: admin })
  ).json();
  assert.equal(link.filename, row.downloadName);
  const response = await fetch(`${base}/api/assets/remote-name/download`, {
    headers: admin,
    redirect: 'manual',
  });
  assert.equal(response.status, 302);
  for (const call of signed) {
    assert.equal(call.key, 'Images/unchanged.png');
    assert.equal(call.options.downloadName, `${row.name}.png`);
  }
  const [stored] = await query('SELECT * FROM assets WHERE id=?', ['remote-name']);
  assert.equal(stored!.ossImportIdentity, 'unchanged-identity');
  assert.equal(stored!.originalName, '旧文件.png.png');
});

test('historical name backfill spans pages, preserves empty names and old metadata, and is idempotent', async () => {
  await insert('empty-metadata', { name: 'Keep original title' });
  await insert('demo-metadata', { name: 'Keep demo title', type: 'Product', demo: 1 });
  for (let index = 0; index < 205; index++)
    await insert(`history-${String(index).padStart(3, '0')}`, {
      model: `GR-${index}`,
      modelTags: null,
      sourceTypeTags: '["CTR-MIX"]',
      ossBucket: storage.bucket,
      ossKey: `Images/old-${index}.png`,
      ossImportIdentity: `identity-${index}`,
    });
  assert.equal(await backfillAssetNames(), 205);
  const [row] = await query('SELECT * FROM assets WHERE id=?', ['history-204']);
  assert.equal(row!.name, 'CTR-MIX_GR-204');
  assert.equal(row!.legacyName, 'Old name');
  assert.equal(row!.operatorName, 'Old operator');
  assert.equal(row!.updatedAt, '2026-01-01');
  assert.equal(row!.ossKey, 'Images/old-204.png');
  assert.equal(
    (await query('SELECT name FROM assets WHERE id=?', ['empty-metadata']))[0]!.name,
    'Keep original title',
  );
  assert.equal(
    (await query('SELECT name FROM assets WHERE id=?', ['demo-metadata']))[0]!.name,
    'Keep demo title',
  );
  assert.equal(await backfillAssetNames(), 0);
  await patch('history-204', { modelTags: ['GR-MT7'] });
  assert.equal(
    (await query('SELECT legacyName FROM assets WHERE id=?', ['history-204']))[0]!.legacyName,
    'Old name',
  );
});

test('long multi-select names roundtrip without losing selected values', async () => {
  const models = Array.from({ length: 50 }, (_, index) => `型号-${index}-${'长'.repeat(50)}`);
  await insert('long-name');
  const row = await patch('long-name', { sourceTypeTags: ['RAW'], modelTags: models });
  assert.equal(row.name, `RAW_${models.join('+')}`);
  assert.ok(row.name.length > 200);
  assert.equal(
    (await query('SELECT name FROM assets WHERE id=?', ['long-name']))[0]!.name,
    row.name,
  );
  assert.ok(Buffer.byteLength(row.downloadName) <= 220);
  assert.match(row.downloadName, /~[a-f0-9]{8}\.png$/);
  const values = Array.from({ length: 50 }, (_, index) => `选项-${index}-${'长'.repeat(80)}`);
  const metadata = {
    sourceTypeTags: values,
    typeTags: values,
    modelTags: values,
    themeTags: values,
    sourceTags: values,
    aspectRatioTags: values,
    vehicleBrandTags: values,
    commercialUseStatusTags: values,
  };
  const name = assetDisplayName(metadata);
  const body = { ...metadata, name };
  assert.ok(Buffer.byteLength(JSON.stringify(body)) > 64 * 1024);
  const many = await patch('long-name', body);
  assert.equal(many.name, name);
  assert.ok(Buffer.byteLength(many.downloadName) <= 220);
});
