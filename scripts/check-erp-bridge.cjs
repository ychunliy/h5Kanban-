const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const assert = require('node:assert/strict');
(async () => {
  const erpRoot = process.argv[2];
  if (!erpRoot) throw new Error('Pass ERP root');
  const requireERP = createRequire(path.join(erpRoot, 'backend/package.json'));
  const dbModule = requireERP.resolve('./config/db');
  // Exercise the actual JWT middleware and route without accessing ERP databases.
  require.cache[dbModule] = {
    id: dbModule,
    filename: dbModule,
    loaded: true,
    exports: {
      query() {
        throw new Error('ERP database should not be queried by this test');
      },
    },
  };
  process.env.JWT_SECRET = 'bridge-test-only-jwt-secret';
  const env = fs.readFileSync('.env', 'utf8');
  process.env.MEDIA_SERVICE_KEY ||= env.match(/^ERP_SERVICE_KEY=(.+)$/m)[1].trim();
  process.env.MEDIA_SERVICE_URL ||= 'http://127.0.0.1:3002';
  const express = requireERP('express'),
    jwt = requireERP('jsonwebtoken');
  const app = express();
  app.use(express.json());
  app.use('/api/media-admin', requireERP('./routes/media-admin.routes'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/media-admin`;
  const token = (role, username = '测试操作人') =>
    jwt.sign({ id: 999999, username, role, department_id: 1 }, process.env.JWT_SECRET, {
      expiresIn: '5m',
    });
  const headers = {
    Authorization: `Bearer ${token('super_admin')}`,
    'Content-Type': 'application/json',
  };
  let accountId, assetId;
  try {
    assert.equal((await fetch(`${base}/stats`)).status, 401);
    assert.equal(
      (await fetch(`${base}/stats`, { headers: { Authorization: `Bearer ${token('user')}` } }))
        .status,
      403,
    );
    assert.equal((await fetch(`${base}/stats`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/metadata-options`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/oss-import?prefix=Images%2F`)).status, 401);
    assert.equal(
      (await fetch(`${base}/oss-import?prefix=EICMA-images%2F`, { headers })).status,
      400,
    );
    assert.equal(
      (
        await fetch(`${base}/oss-import`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ prefix: 'EICMA-videos/' }),
        })
      ).status,
      400,
    );
    assert.equal((await fetch(`${base}/not-an-allowed-endpoint`, { headers })).status, 404);
    let response = await fetch(`${base}/h5-accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        username: `erp_test_${Date.now()}`,
        displayName: 'ERP bridge test',
        password: 'test-bridge-password',
      }),
    });
    assert.equal(response.status, 201);
    const account = await response.json();
    accountId = account.id;
    assert.ok(!('passwordHash' in account));
    response = await fetch(`${base}/h5-accounts/${accountId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(response.status, 200);
    const body = new FormData();
    for (const [key, value] of Object.entries({
      name: 'ERP bridge upload check',
      kind: 'image',
      type: 'Product',
      series: 'GR-Pro',
      model: 'GR-MT11',
      status: 'draft',
    }))
      body.append(key, value);
    body.append(
      'file',
      new Blob(
        [
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9kAAAAASUVORK5CYII=',
            'base64',
          ),
        ],
        { type: 'image/png' },
      ),
      'erp-test.png',
    );
    response = await fetch(`${base}/assets`, {
      method: 'POST',
      headers: { Authorization: headers.Authorization, 'X-ERP-Operator': 'Spoofed operator' },
      body,
    });
    assert.equal(response.status, 201);
    const asset = await response.json();
    assetId = asset.id;
    assert.equal(asset.operatorName, '测试操作人');
    response = await fetch(`${base}${asset.coverUrl.replace('/media/', '/file/')}`, {
      headers: { Authorization: headers.Authorization },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    response = await fetch(`${base}/assets/${assetId}`, {
      method: 'PATCH',
      headers: {
        ...headers,
        Authorization: `Bearer ${token('super_admin', '另一操作人')}`,
        'X-ERP-Operator': 'Spoofed again',
      },
      body: JSON.stringify({ status: 'published', operatorName: 'Spoofed body' }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).operatorName, '另一操作人');
    console.log(
      'ERP bridge passed: real JWT role checks, account create/update, multipart upload, authenticated preview and publication. No live ERP database was accessed.',
    );
  } finally {
    if (assetId) await fetch(`${base}/assets/${assetId}`, { method: 'DELETE', headers });
    if (accountId) await fetch(`${base}/h5-accounts/${accountId}`, { method: 'DELETE', headers });
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
