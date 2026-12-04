import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../scripts/promote-oss-references.mjs', import.meta.url),
  'utf8',
).replace(/^import .*;\r?\n/gm, '');
const run = new (Object.getPrototypeOf(async function () {}).constructor)(
  'OSS',
  'mysql',
  'createHash',
  'process',
  'console',
  source,
);

async function scenario({
  apply = false,
  missing = false,
  changed = false,
  environment = {},
  overrides = {},
  additionalRows = [],
  conflict = false,
  lateConflict = false,
  incorrectSize = false,
} = {}) {
  const events = [];
  const row = {
    id: 'asset-1',
    ossKey: 'ERP/Videos/original.mp4',
    ossCoverKey: 'ERP/Covers/cover.jpg',
    ossImportIdentity: null,
    size: 123,
    ...overrides,
  };
  const db = {
    async query(sql) {
      if (sql.startsWith('SELECT id FROM assets')) {
        events.push(sql.includes('FOR UPDATE') ? 'locked-conflict-check' : 'conflict-check');
        return [
          [
            ...(conflict || (lateConflict && sql.includes('FOR UPDATE'))
              ? [{ id: 'duplicate' }]
              : []),
          ],
        ];
      }
      events.push('read');
      return [[row, ...additionalRows]];
    },
    async beginTransaction() {
      events.push('begin');
    },
    async execute(sql, params) {
      events.push({ sql, params });
      return [{ affectedRows: changed ? 0 : 1 }];
    },
    async commit() {
      events.push('commit');
    },
    async rollback() {
      events.push('rollback');
    },
    async end() {
      events.push('close');
    },
  };
  class FakeOSS {
    async head(key) {
      events.push(`check:${key}`);
      if (missing) throw new Error('missing object');
      return {
        res: {
          headers: { 'content-length': incorrectSize ? '999' : key.endsWith('.mp4') ? '123' : '5' },
        },
      };
    }
  }
  let error;
  try {
    await run(
      FakeOSS,
      {
        async createConnection() {
          events.push('connect');
          return db;
        },
      },
      createHash,
      {
        argv: apply ? ['node', 'script', '--apply'] : ['node', 'script'],
        env: {
          APP_ENV: 'production',
          DB_CLIENT: 'mysql',
          MYSQL_DATABASE: 'grxplore_assets',
          MYSQL_USER: 'test',
          MYSQL_PASSWORD: 'test-only',
          OSS_BUCKET: 'grx-media-lib',
          OSS_ACCESS_KEY_ID: 'test-only',
          OSS_ACCESS_KEY_SECRET: 'test-only',
          ...environment,
        },
      },
      { log() {} },
    );
  } catch (caught) {
    error = caught;
  }
  return { events, error };
}

test('dry run verifies both files and leaves the database unchanged', async () => {
  const { events, error } = await scenario();
  assert.equal(error, undefined);
  assert.equal(
    events.filter((event) => typeof event === 'string' && event.startsWith('check:')).length,
    2,
  );
  assert.equal(events.includes('begin'), false);
  assert.equal(
    events.some((event) => typeof event === 'object'),
    false,
  );
  assert.equal(events.at(-1), 'close');
});

test('missing destination file blocks database writes even with --apply', async () => {
  const { events, error } = await scenario({ apply: true, missing: true });
  assert.match(error.message, /数据库未修改/);
  assert.equal(events.includes('begin'), false);
  assert.equal(
    events.some((event) => typeof event === 'object'),
    false,
  );
  assert.equal(events.at(-1), 'close');
});

test('apply changes only the checked production row and commits', async () => {
  const { events, error } = await scenario({ apply: true });
  assert.equal(error, undefined);
  const write = events.find((event) => typeof event === 'object');
  assert.equal(write.params[0], 'grx-media-lib');
  assert.equal(write.params[1], null);
  assert.equal(write.params[2], 'asset-1');
  assert.equal(write.params[3], 'h5kanban-media-test');
  assert.match(write.sql, /SET ossBucket=\?, ossImportIdentity=\? WHERE id=\?/);
  assert.match(write.sql, /ossImportIdentity <=> \?/);
  assert.equal(events.includes('locked-conflict-check'), true);
  assert.equal(events.includes('commit'), true);
  assert.equal(events.includes('rollback'), false);
});

test('concurrent record changes cause rollback', async () => {
  const { events, error } = await scenario({ apply: true, changed: true });
  assert.match(error.message, /回滚/);
  assert.equal(events.includes('rollback'), true);
  assert.equal(events.includes('commit'), false);
});

test('test database configuration is rejected before connecting', async () => {
  const { events, error } = await scenario({
    environment: { MYSQL_DATABASE: 'grxplore_assets_test' },
  });
  assert.match(error.message, /正式/);
  assert.deepEqual(events, []);
});

function identity(bucket, key) {
  return createHash('sha256').update(bucket).update('\0').update(key).digest('hex');
}

test('imported image updates its identity to match the destination bucket', async () => {
  const key = 'Images/0677.webp';
  const originalIdentity = identity('h5kanban-media-test', key);
  const { events, error } = await scenario({
    apply: true,
    overrides: { ossKey: key, ossCoverKey: null, ossImportIdentity: originalIdentity, size: 5 },
  });
  assert.equal(error, undefined);
  const write = events.find((event) => typeof event === 'object');
  assert.equal(write.params[1], identity('grx-media-lib', key));
  assert.equal(write.params[6], originalIdentity);
  assert.equal(events.includes('commit'), true);
});

test('imported video is checked without writing during a dry run', async () => {
  const key = 'Videos/261201.mp4';
  const { events, error } = await scenario({
    overrides: {
      ossKey: key,
      ossCoverKey: null,
      ossImportIdentity: identity('h5kanban-media-test', key),
    },
  });
  assert.equal(error, undefined);
  assert.equal(events.includes(`check:${key}`), true);
  assert.equal(events.includes('begin'), false);
});

test('unexpected import identity blocks migration before checking or writing files', async () => {
  const { events, error } = await scenario({
    apply: true,
    overrides: { ossKey: 'Images/0677.webp', ossCoverKey: null, ossImportIdentity: 'unexpected' },
  });
  assert.match(error.message, /迁移条件/);
  assert.equal(events.includes('begin'), false);
  assert.equal(events.includes('conflict-check'), false);
});

test('unsupported source paths are rejected', async () => {
  const { events, error } = await scenario({
    apply: true,
    overrides: { ossKey: 'Documents/private.pdf' },
  });
  assert.match(error.message, /迁移条件/);
  assert.equal(events.includes('begin'), false);
});

test('existing destination material blocks writes instead of losing metadata', async () => {
  const { events, error } = await scenario({ apply: true, conflict: true });
  assert.match(error.message, /重复记录/);
  assert.equal(events.includes('begin'), false);
});

test('a duplicate appearing during migration rolls back the transaction', async () => {
  const { events, error } = await scenario({ apply: true, lateConflict: true });
  assert.match(error.message, /重复记录/);
  assert.equal(events.includes('rollback'), true);
  assert.equal(events.includes('commit'), false);
});

test('destination size mismatch blocks database writes', async () => {
  const { events, error } = await scenario({ apply: true, incorrectSize: true });
  assert.match(error.message, /大小不符/);
  assert.equal(events.includes('begin'), false);
});

test('two source rows pointing at the same object are rejected', async () => {
  const { events, error } = await scenario({
    apply: true,
    additionalRows: [
      {
        id: 'asset-2',
        ossKey: 'ERP/Videos/original.mp4',
        ossCoverKey: null,
        ossImportIdentity: null,
        size: 123,
      },
    ],
  });
  assert.match(error.message, /重复素材/);
  assert.equal(events.includes('begin'), false);
});
