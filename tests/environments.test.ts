import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parse } from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
const configUrl = new URL('../server/config.ts', import.meta.url).href;
const loader = import.meta.resolve('tsx');

test('environment setup isolates credentials, preserves existing files and selects the requested configuration', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'grx-env-check-'));
  try {
    for (const name of [
      '.env.example',
      '.env.production.example',
      '.env.staging.example',
      '.env.test.example',
    ]) {
      // Also cover Windows line endings when generating configuration for Linux.
      writeFileSync(
        path.join(folder, name),
        readFileSync(path.join(root, name), 'utf8').replace(/\r?\n/g, '\r\n'),
      );
    }
    copyFileSync(path.join(root, 'scripts/setup.mjs'), path.join(folder, 'setup.mjs'));
    const setup = (environment?: string) => {
      const result = spawnSync(
        process.execPath,
        ['setup.mjs', ...(environment ? [environment] : [])],
        { cwd: folder, encoding: 'utf8' },
      );
      assert.equal(result.status, 0, result.stderr);
    };
    setup();
    setup('production');
    setup('staging');
    setup('test');
    const files = ['.env', '.env.production', '.env.staging', '.env.test'];
    const settings = files.map((file) => parse(readFileSync(path.join(folder, file))));
    for (const key of [
      'ADMIN_PASSWORD',
      'SESSION_SECRET',
      'PASSWORD_ENCRYPTION_KEY',
      'ERP_SERVICE_KEY',
    ]) {
      assert.equal(new Set(settings.map((values) => values[key])).size, 4);
      for (const values of settings)
        assert.ok(values[key]!.length >= (key === 'ADMIN_PASSWORD' ? 12 : 32));
    }
    const before = files.map((file) => readFileSync(path.join(folder, file), 'utf8'));
    setup();
    setup('production');
    setup('staging');
    setup('test');
    assert.deepEqual(
      files.map((file) => readFileSync(path.join(folder, file), 'utf8')),
      before,
    );
    const cleanEnv = { ...process.env };
    for (const key of new Set([
      ...settings.flatMap((values) => Object.keys(values)),
      'APP_ENV',
      'NODE_ENV',
    ]))
      delete cleanEnv[key];
    const evaluate = (environment?: string, extra: NodeJS.ProcessEnv = {}) =>
      spawnSync(
        process.execPath,
        [
          '--import',
          loader,
          '--input-type=module',
          '--eval',
          `const {config}=await import(${JSON.stringify(configUrl)}); console.log(JSON.stringify({port:config.port,production:config.production,dbClient:config.dbClient,sqlitePath:config.sqlitePath,uploadDir:config.uploadDir,mediaStorage:config.mediaStorage,origin:config.origin,erpOrigin:config.erpOrigin,database:process.env.MYSQL_DATABASE}));`,
        ],
        {
          cwd: folder,
          env: { ...cleanEnv, ...(environment ? { APP_ENV: environment } : {}), ...extra },
          encoding: 'utf8',
        },
      );
    const productionResult = evaluate('production');
    assert.equal(productionResult.status, 0, productionResult.stderr);
    const production = JSON.parse(productionResult.stdout.trim());
    assert.equal(production.port, 3001);
    assert.equal(production.production, true);
    assert.equal(production.dbClient, 'mysql');
    assert.equal(production.mediaStorage, 'oss');
    assert.equal(production.origin, 'https://h5kanban.geeksdom.com.cn');
    const stagingResult = evaluate('staging');
    assert.equal(stagingResult.status, 0, stagingResult.stderr);
    const staging = JSON.parse(stagingResult.stdout.trim());
    assert.equal(staging.port, 3002);
    assert.equal(staging.production, true);
    assert.equal(staging.dbClient, 'mysql');
    assert.equal(staging.database, 'grxplore_assets_test');
    assert.notEqual(staging.database, production.database);
    assert.equal(staging.mediaStorage, 'local');
    assert.equal(staging.origin, 'https://h5kanban-test.geeksdom.com.cn');
    assert.equal(staging.erpOrigin, 'https://erp-test.geeksdom.com.cn');
    assert.equal(staging.uploadDir, path.join(folder, 'uploads-staging'));
    // Original media can be a read-only import source while uploads stay isolated.
    const importedSource = evaluate('staging', {
      OSS_BUCKET: 'h5kanban-media-test',
      OSS_IMPORT_BUCKET: 'grx-media-lib',
    });
    assert.equal(importedSource.status, 0, importedSource.stderr);
    for (const extra of [
      { MYSQL_DATABASE: 'grxplore_assets' },
      { MYSQL_USER: 'grxplore_assets' },
      { PORT: '3001' },
      { NODE_ENV: 'test' },
      { OSS_BUCKET: 'grx-media-lib' },
    ]) {
      assert.notEqual(evaluate('staging', extra).status, 0, JSON.stringify(extra));
    }
    const testResult = evaluate('test');
    assert.equal(testResult.status, 0, testResult.stderr);
    const testing = JSON.parse(testResult.stdout.trim());
    assert.equal(testing.port, 3002);
    assert.equal(testing.production, false);
    assert.equal(testing.dbClient, 'sqlite');
    assert.equal(testing.mediaStorage, 'local');
    assert.equal(testing.sqlitePath, path.join(folder, 'data/assets-test.sqlite'));
    assert.equal(testing.uploadDir, path.join(folder, 'uploads-test'));
    const explicit = evaluate('test', { PORT: '3012' });
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.equal(JSON.parse(explicit.stdout.trim()).port, 3012);
    rmSync(path.join(folder, '.env.production'));
    const missing = evaluate('production');
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /setup:production/);
    rmSync(path.join(folder, '.env.staging'));
    const missingStaging = evaluate('staging');
    assert.notEqual(missingStaging.status, 0);
    assert.match(missingStaging.stderr, /setup:staging/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
