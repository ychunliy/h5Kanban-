import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mysql, { type Pool } from 'mysql2/promise';
import { config } from './config.js';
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
    await pool.execute(sql, params);
    return;
  }
  sqlite!.prepare(sql).run(...params);
}
export async function initializeDatabase() {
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
  await execute(`CREATE TABLE IF NOT EXISTS assets (
    id VARCHAR(36) PRIMARY KEY, name VARCHAR(200) NOT NULL, kind VARCHAR(10) NOT NULL,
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
  })) {
    if (columnNames.has(name)) continue;
    try {
      await execute(`ALTER TABLE assets ADD COLUMN ${name} ${definition}`);
    } catch (error) {
      if (!/duplicate column name/i.test(String(error))) throw error;
    }
  }
  if (pool) {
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
  const accountColumns = pool
    ? await query('SHOW COLUMNS FROM h5_accounts')
    : await query('PRAGMA table_info(h5_accounts)');
  if (!accountColumns.some((row) => (row.Field || row.name) === 'passwordEncrypted')) {
    try {
      await execute('ALTER TABLE h5_accounts ADD COLUMN passwordEncrypted TEXT');
    } catch (error) {
      if (!/duplicate column name/i.test(String(error))) throw error;
    }
  }
}
export async function closeDatabase() {
  if (pool) await pool.end();
  sqlite?.close();
}
