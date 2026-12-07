import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import mysql from 'mysql2/promise';

test(
  'MySQL multiselect queries preserve all 50 tags, legacy fields, counts and Unicode searches',
  { skip: !process.env.TEST_MYSQL_URL },
  async () => {
    const address = new URL(process.env.TEST_MYSQL_URL!);
    const database = `grx_test_${randomUUID().replaceAll('-', '')}`;
    const connection = await mysql.createConnection({
      host: address.hostname,
      port: Number(address.port || 3306),
      user: decodeURIComponent(address.username),
      password: decodeURIComponent(address.password),
    });
    const folder = await mkdtemp(path.join(tmpdir(), 'grx-mysql-tags-'));
    let server: Server | undefined;
    let closeDatabase: (() => Promise<void>) | undefined;
    try {
      await connection.query(
        `CREATE DATABASE ${database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
      Object.assign(process.env, {
        DB_CLIENT: 'mysql',
        MYSQL_HOST: address.hostname,
        MYSQL_PORT: String(address.port || 3306),
        MYSQL_USER: decodeURIComponent(address.username),
        MYSQL_PASSWORD: decodeURIComponent(address.password),
        MYSQL_DATABASE: database,
        UPLOAD_DIR: folder,
        MEDIA_STORAGE: 'local',
        NODE_ENV: 'test',
        SESSION_SECRET: 'mysql-test-session-secret-at-least-thirty-two-characters',
        ERP_SERVICE_KEY: 'mysql-test-erp-service-key-at-least-thirty-two-characters',
        OSS_ACCESS_KEY_ID: '',
        OSS_ACCESS_KEY_SECRET: '',
      });
      const db = await import('../server/database.js');
      closeDatabase = db.closeDatabase;
      await db.initializeDatabase();
      // Check that existing tables and migration indexes can be initialized again.
      await db.closeDatabase();
      await db.initializeDatabase();
      // Exercise upgrading the existing ERP media schema before storing long generated names.
      await db.execute('ALTER TABLE assets MODIFY COLUMN name VARCHAR(200) NOT NULL');
      await db.execute('ALTER TABLE assets DROP COLUMN legacyName');
      await db.closeDatabase();
      await db.initializeDatabase();
      const { createApp } = await import('../server/app.js');
      const { assetMetadata } = await import('../server/assets.js');
      const models = Array.from({ length: 49 }, (_, index) => `Model ${index + 1}`);
      models.push('末项 "原件" \\ 50 🚲');
      async function add(id: string, status: string, legacy = false) {
        const metadata = assetMetadata({
          name: id,
          kind: 'image',
          typeTags: ['Product', 'Lifestyle'],
          seriesTags: ['GR-Pro', 'GR-Ultra'],
          modelTags: models,
          themeTags: ['测试主题 🚲'],
          status,
        });
        const row = {
          id,
          ...metadata,
          originalName: '原图.png',
          mime: 'image/png',
          size: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await db.execute(
          `INSERT INTO assets (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
            .map(() => '?')
            .join(',')})`,
          Object.values(row),
        );
        if (legacy)
          await db.execute('UPDATE assets SET modelTags=NULL,model=? WHERE id=?', [
            'Legacy model',
            id,
          ]);
      }
      await add('published', 'published');
      await add('draft', 'draft');
      await add('legacy', 'published', true);
      const [columns] = await connection.query<any[]>(`SHOW COLUMNS FROM ${database}.assets`);
      assert.equal(columns.find((column) => column.Field === 'name').Type, 'mediumtext');
      const longName = (await db.query('SELECT name FROM assets WHERE id=?', ['published']))[0]!
        .name;
      assert.ok(longName.length > 200);
      assert.ok(longName.includes('Model-49'));
      await db.execute("UPDATE assets SET name='Old material title' WHERE id='published'");
      assert.equal(await db.backfillAssetNames(), 2);
      const [renamed] = await db.query('SELECT * FROM assets WHERE id=?', ['published']);
      assert.equal(renamed!.name, longName);
      assert.equal(renamed!.legacyName, 'Old material title');
      assert.equal(await db.backfillAssetNames(), 0);
      server = (await createApp()).listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server!.once('listening', resolve));
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const admin = { 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY! };
      const { verifiedRegistration } = await import('./helpers/registration.js');
      const register = await fetch(`${base}/api/viewer/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GRXMedia' },
        body: JSON.stringify({
          username: 'mysql-viewer',
          password: '123456',
          ...(await verifiedRegistration('mysql-viewer')),
        }),
      });
      assert.equal(register.status, 201);
      const viewer = { Cookie: register.headers.get('set-cookie')!.split(';')[0]! };
      async function get(endpoint: string, headers = viewer) {
        const response = await fetch(`${base}${endpoint}`, { headers });
        assert.equal(response.status, 200);
        return response.json();
      }
      const last = await get(`/api/assets?${new URLSearchParams({ model: models[49]! })}`);
      assert.deepEqual(
        last.items.map((item: { id: string }) => item.id),
        ['published'],
      );
      assert.equal((await get('/api/assets?q=%E6%9C%AB%E9%A1%B9')).total, 1);
      assert.equal((await get('/api/assets?model=Legacy%20model')).total, 1);
      assert.equal((await get('/api/assets?q=legacy%20model')).total, 1);
      assert.equal((await get('/api/admin/assets?q=末项', admin)).total, 2);
      const catalog = await get('/api/catalog?series=GR-Ultra&type=Lifestyle');
      assert.equal(catalog.total, 2);
      assert.equal(catalog.models.length, 51);
      assert.deepEqual(catalog.types, [
        { name: 'Lifestyle', count: 2 },
        { name: 'Product', count: 2 },
      ]);
      assert.deepEqual(
        catalog.models.find((item: { name: string }) => item.name === models[49]),
        { name: models[49], count: 1 },
      );
      const options = await get('/api/admin/metadata-options', admin);
      assert.ok(options.model.includes(models[49]));
      assert.ok(options.model.includes('Legacy model'));
      assert.ok(options.theme.includes('测试主题 🚲'));
      // Cleared arrays remain empty; duplicate stored selections count each asset once.
      await db.execute('UPDATE assets SET modelTags=?,model=? WHERE id=?', [
        '[]',
        'Stale model',
        'legacy',
      ]);
      await db.execute('UPDATE assets SET typeTags=? WHERE id=?', [
        '["Product","Product"]',
        'published',
      ]);
      assert.equal((await get('/api/assets?model=Stale%20model')).total, 0);
      const updated = await get('/api/catalog');
      assert.equal(updated.models.length, 50);
      assert.equal(
        updated.types.find((item: { name: string }) => item.name === 'Product').count,
        2,
      );
    } finally {
      if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
      await closeDatabase?.();
      await connection.query(`DROP DATABASE IF EXISTS ${database}`);
      await connection.end();
      await rm(folder, { recursive: true, force: true });
    }
  },
);
