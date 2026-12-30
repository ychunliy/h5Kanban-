import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mysql, { type Pool, type ResultSetHeader } from 'mysql2/promise';
import { config } from './config.js';
import { assetDisplayName } from '../shared/asset-names.js';
export type Row = Record<string, any>;
let sqlite: DatabaseSync | undefined;
let pool: Pool | undefined;
export async function query(sql: string, params: (string | number | null)[] = []): Promise<Row[]> {
  if (pool) {
    const [rows] = await pool.query(sql, params);
    return rows as Row[];
  }
  return sqlite!.prepare(sql).all(...params) as Row[];
}
export async function execute(sql: string, params: (string | number | null)[] = []) {
  if (pool) {
    const [result] = await pool.execute<ResultSetHeader>(sql, params);
    return result.affectedRows;
  }
  return Number(sqlite!.prepare(sql).run(...params).changes);
}
async function connectDatabase() {
  if (config.dbClient === 'mysql') {
    pool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      database: process.env.MYSQL_DATABASE,
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD,
      charset: 'utf8mb4',
      connectionLimit: 5,
    });
  } else if (config.dbClient === 'sqlite') {
    mkdirSync(path.dirname(config.sqlitePath), { recursive: true });
    sqlite = new DatabaseSync(config.sqlitePath);
    sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  } else throw new Error('DB_CLIENT must be sqlite or mysql');
}
// Maintenance jobs use the deployed schema without running application migrations.
export async function connectPreviewDatabase() {
  await connectDatabase();
  await query('SELECT previewSet, previewBucket, previewAttempt FROM assets LIMIT 0');
}
export async function initializeDatabase() {
  await connectDatabase();
  await execute(`CREATE TABLE IF NOT EXISTS assets (
    id VARCHAR(36) PRIMARY KEY, name MEDIUMTEXT NOT NULL, kind VARCHAR(10) NOT NULL,
    type VARCHAR(100) NOT NULL, series VARCHAR(100) NOT NULL, model VARCHAR(100) NOT NULL,
    theme VARCHAR(200) NOT NULL, creator VARCHAR(100) NOT NULL, sku VARCHAR(100) NOT NULL,
    source VARCHAR(100) NOT NULL, platform VARCHAR(100) NOT NULL, status VARCHAR(20) NOT NULL,
    filename VARCHAR(255), coverFilename VARCHAR(255), originalName VARCHAR(255) NOT NULL,
    mime VARCHAR(100) NOT NULL, size BIGINT NOT NULL, demo INTEGER NOT NULL DEFAULT 0,
    createdAt VARCHAR(30) NOT NULL, updatedAt VARCHAR(30) NOT NULL
  )`);
  const assetColumns = pool
    ? await query('SHOW COLUMNS FROM assets')
    : await query('PRAGMA table_info(assets)');
  const columnNames = new Set(assetColumns.map((row) => row.Field || row.name));
  for (const [name, definition] of Object.entries({
    ossBucket: 'VARCHAR(63)',
    ossKey: 'TEXT',
    ossCoverKey: 'TEXT',
    previewSet: 'VARCHAR(36)',
    previewAttempt: 'VARCHAR(30)',
    previewBucket: 'VARCHAR(63)',
    ossImportIdentity: 'VARCHAR(64)',
    typeTags: 'TEXT',
    seriesTags: 'TEXT',
    modelTags: 'TEXT',
    sourceType: 'VARCHAR(100)',
    sourceTypeTags: 'TEXT',
    themeTags: 'TEXT',
    sourceTags: 'TEXT',
    aspectRatio: 'VARCHAR(100)',
    aspectRatioTags: 'TEXT',
    vehicleBrand: 'VARCHAR(100)',
    vehicleBrandTags: 'TEXT',
    vehicleBrandModel: 'VARCHAR(100)',
    commercialUseStatus: 'VARCHAR(100)',
    commercialUseStatusTags: 'TEXT',
    licenseTerm: 'VARCHAR(200)',
    operatorName: 'VARCHAR(100)',
    legacyName: 'MEDIUMTEXT',
  })) {
    if (columnNames.has(name)) continue;
    try {
      await execute(`ALTER TABLE assets ADD COLUMN ${name} ${definition}`);
    } catch (error) {
      if (!/duplicate column name/i.test(String(error))) throw error;
    }
  }
  if (pool) {
    const nameColumn = assetColumns.find((row) => row.Field === 'name');
    if (String(nameColumn?.Type).toLowerCase() !== 'mediumtext') {
      await execute('ALTER TABLE assets MODIFY COLUMN name MEDIUMTEXT NOT NULL');
    }
    const indexes = await query(
      "SHOW INDEX FROM assets WHERE Key_name = 'assets_oss_import_identity'",
    );
    if (!indexes.length) {
      try {
        await execute(
          'CREATE UNIQUE INDEX assets_oss_import_identity ON assets (ossImportIdentity)',
        );
      } catch (error) {
        if (!/duplicate key name/i.test(String(error))) throw error;
      }
    }
  } else {
    await execute(
      'CREATE UNIQUE INDEX IF NOT EXISTS assets_oss_import_identity ON assets (ossImportIdentity)',
    );
  }
  await execute(`CREATE TABLE IF NOT EXISTS h5_accounts (
    id VARCHAR(36) PRIMARY KEY, username VARCHAR(80) NOT NULL UNIQUE,
    displayName VARCHAR(100) NOT NULL, passwordHash VARCHAR(255) NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1, sessionVersion INTEGER NOT NULL DEFAULT 1,
    remark VARCHAR(500) NOT NULL, lastLoginAt VARCHAR(30), createdAt VARCHAR(30) NOT NULL,
    updatedAt VARCHAR(30) NOT NULL
  )`);
  // Customer codes are identifiers, not case-insensitive display names.
  const identifier = (length: number) =>
    'VARCHAR(' + length + ')' + (pool ? ' CHARACTER SET utf8mb4 COLLATE utf8mb4_bin' : '');
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_products(model VARCHAR(32) PRIMARY KEY,details MEDIUMTEXT NOT NULL,revision VARCHAR(36) NOT NULL,operatorName VARCHAR(100),updatedAt VARCHAR(30))`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_sales(customerCode ${identifier(80)} PRIMARY KEY,salesName VARCHAR(80),openId VARCHAR(128),operatorName VARCHAR(100))`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_lots(sourceRef ${identifier(100)} PRIMARY KEY,customerCode ${identifier(80)} NOT NULL,initialAmount BIGINT NOT NULL,remaining BIGINT NOT NULL,unlockedAt VARCHAR(30),expiresAt VARCHAR(30))`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_allocations(debitRef ${identifier(100)},lotRef ${identifier(100)},amount BIGINT NOT NULL,PRIMARY KEY(debitRef,lotRef))`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_controls(customerCode ${identifier(80)} PRIMARY KEY,frozen INTEGER,guardVersion BIGINT)`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_control_log(id VARCHAR(36) PRIMARY KEY,customerCode ${identifier(80)},actionName VARCHAR(32),reason VARCHAR(200),operatorName VARCHAR(100),createdAt VARCHAR(30))`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_awards(orderNo ${identifier(80)} PRIMARY KEY,customerCode ${identifier(80)},sourceData TEXT,revision VARCHAR(36),phase VARCHAR(20),estimated BIGINT,reviewData TEXT,updatedAt VARCHAR(30))`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_stock(model VARCHAR(32) PRIMARY KEY,units INTEGER NOT NULL)`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_expiry_alerts(lotRef ${identifier(100)},daysLeft INTEGER,lease VARCHAR(36),state VARCHAR(20),createdAt VARCHAR(30),PRIMARY KEY(lotRef,daysLeft))`,
  );
  const accountColumns = pool
    ? await query('SHOW COLUMNS FROM h5_accounts')
    : await query('PRAGMA table_info(h5_accounts)');
  for (const [name, definition] of Object.entries({
    customerCode: identifier(80),
    passwordEncrypted: 'TEXT',
    email: 'VARCHAR(254)',
    emailVerifiedAt: 'VARCHAR(30)',
  })) {
    if (accountColumns.some((row) => (row.Field || row.name) === name)) continue;
    try {
      await execute(`ALTER TABLE h5_accounts ADD COLUMN ${name} ${definition}`);
    } catch (error) {
      if (!/duplicate column name/i.test(String(error))) throw error;
    }
  }
  if (pool) {
    const indexes = await query("SHOW INDEX FROM h5_accounts WHERE Key_name='h5_accounts_email'");
    if (!indexes.length) {
      try {
        await execute('CREATE UNIQUE INDEX h5_accounts_email ON h5_accounts (email)');
      } catch (error) {
        if (!/duplicate key name/i.test(String(error))) throw error;
      }
    }
  } else {
    await execute('CREATE UNIQUE INDEX IF NOT EXISTS h5_accounts_email ON h5_accounts (email)');
  }
  await execute(`CREATE TABLE IF NOT EXISTS h5_email_codes (
    id VARCHAR(36) PRIMARY KEY, purpose VARCHAR(16) NOT NULL,
    email VARCHAR(254) NOT NULL, accountId VARCHAR(36), sessionVersion INTEGER,
    codeHash VARCHAR(64) NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    createdAt BIGINT NOT NULL, expiresAt BIGINT NOT NULL
  )`);
  await execute(`CREATE TABLE IF NOT EXISTS h5_email_sends (
    email VARCHAR(254) PRIMARY KEY, lastSentAt BIGINT NOT NULL,
    windowStart BIGINT NOT NULL, sentCount INTEGER NOT NULL
  )`);
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_balances(customerCode ${identifier(80)} PRIMARY KEY,balance BIGINT NOT NULL)`,
  );
  await execute(
    `CREATE TABLE IF NOT EXISTS mall_ledger(sourceRef ${identifier(100)} PRIMARY KEY,customerCode ${identifier(80)} NOT NULL,delta BIGINT NOT NULL,reason VARCHAR(255) NOT NULL,operatorName VARCHAR(100) NOT NULL,createdAt VARCHAR(30) NOT NULL)`,
  );
  await execute(`CREATE TABLE IF NOT EXISTS mall_point_prices (
    model VARCHAR(32) PRIMARY KEY, points INTEGER, updatedBy VARCHAR(100) NOT NULL, updatedAt VARCHAR(30) NOT NULL
  )`);
  await execute(`CREATE TABLE IF NOT EXISTS h5_selections (
    number VARCHAR(40) PRIMARY KEY, accountId VARCHAR(64) NOT NULL, requestId VARCHAR(36) NOT NULL,
    username VARCHAR(255) NOT NULL, displayName VARCHAR(255) NOT NULL, createdAt VARCHAR(30) NOT NULL,
    total INTEGER NOT NULL, payload MEDIUMTEXT NOT NULL, selectionItems MEDIUMTEXT NOT NULL,
    UNIQUE(accountId,requestId)
  )`);
  // NULL state deliberately excludes pre-migration orders from notifications.
  const orderColumns = await query(
    pool ? 'SHOW COLUMNS FROM h5_selections' : 'PRAGMA table_info(h5_selections)',
  );
  for (const [name, definition] of Object.entries({
    customerCode: identifier(80),
    status: "VARCHAR(20) NOT NULL DEFAULT 'pending'",
    cancelReason: 'VARCHAR(200)',
    refunded: 'BIGINT NOT NULL DEFAULT 0',
    updatedBy: 'VARCHAR(100)',
    statusTime: 'VARCHAR(30)',
    purchaseMode: "VARCHAR(16) NOT NULL DEFAULT 'selection'",
    redeemed: 'BIGINT',
    noticeState: 'VARCHAR(20)',
    salesName: 'VARCHAR(80)',
    noticeLease: 'VARCHAR(36)',
    noticeAfter: 'VARCHAR(30)',
    noticeAttempts: 'INTEGER NOT NULL DEFAULT 0',
  })) {
    if (!orderColumns.some((r) => (r.Field || r.name) === name))
      await execute(`ALTER TABLE h5_selections ADD COLUMN ${name} ${definition}`);
  }
  await backfillAssetNames();
}
export async function backfillAssetNames() {
  let cursor = '',
    updated = 0;
  for (;;) {
    const rows = await query('SELECT * FROM assets WHERE demo=0 AND id > ? ORDER BY id LIMIT 200', [
      cursor,
    ]);
    if (!rows.length) return updated;
    for (const row of rows) {
      const name = assetDisplayName(row, row.name);
      if (name !== row.name) {
        updated += await execute(
          'UPDATE assets SET legacyName=COALESCE(legacyName,name), name=? WHERE id=? AND name=?',
          [name, row.id, row.name],
        );
      }
    }
    cursor = rows.at(-1)!.id;
  }
}
export async function closeDatabase() {
  if (pool) await pool.end();
  sqlite?.close();
}

// SQLite must not yield while a transaction is open on the shared handle.
export const insertIgnore = () => (pool ? 'INSERT IGNORE' : 'INSERT OR IGNORE');
export type Statement = { sql: string; params: (string | number | null)[]; required?: boolean };
export class BalanceError extends Error {}
export async function atomic(steps: Statement[]) {
  if (!pool) {
    const db = sqlite!;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const step of steps) {
        const changes = db.prepare(step.sql).run(...step.params).changes;
        if (step.required && !changes) throw new BalanceError();
      }
      db.exec('COMMIT');
      return;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    for (const step of steps) {
      const [r] = await db.execute<ResultSetHeader>(step.sql, step.params);
      if (step.required && !r.affectedRows) throw new BalanceError();
    }
    await db.commit();
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    db.release();
  }
}
