import { config as loadEnv } from 'dotenv';
import path from 'node:path';
const environment = process.env.APP_ENV;
if (environment && !['production', 'staging', 'test'].includes(environment)) {
  throw new Error('APP_ENV must be production, staging or test');
}
const envFile = environment ? `.env.${environment}` : '.env';
const loaded = loadEnv({ path: envFile });
if (environment && loaded.error)
  throw new Error(`Cannot load ${envFile}: run npm run setup:${environment} first`);
if (environment === 'staging') {
  const required = {
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: '3002',
    DB_CLIENT: 'mysql',
    MYSQL_HOST: '127.0.0.1',
    MYSQL_DATABASE: 'grxplore_assets_test',
    MYSQL_USER: 'grxplore_assets_test',
  };
  for (const [name, value] of Object.entries(required)) {
    if (process.env[name] !== value) throw new Error(`Invalid staging setting: ${name}`);
  }
  if (process.env.OSS_BUCKET === 'grx-media-lib') {
    throw new Error('Staging must use a separate test OSS bucket');
  }
}
const number = (value: string | undefined, fallback: number) => {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || n <= 0) throw new Error('Invalid numeric environment setting');
  return n;
};
export const config = {
  port: number(process.env.PORT, 3001),
  host: process.env.HOST || '127.0.0.1',
  production: process.env.NODE_ENV === 'production',
  origin: process.env.PUBLIC_ORIGIN || 'http://localhost:5173',
  extraOrigins: (process.env.PUBLIC_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  username: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD || '',
  secret: process.env.SESSION_SECRET || '',
  passwordKey: process.env.PASSWORD_ENCRYPTION_KEY || process.env.SESSION_SECRET || '',
  erpKey: process.env.ERP_SERVICE_KEY || '',
  erpOrigin: process.env.ERP_ORIGIN || 'https://www.geeksdom.com.cn',
  dbClient: process.env.DB_CLIENT || 'sqlite',
  sqlitePath: path.resolve(process.env.SQLITE_PATH || './data/assets.sqlite'),
  uploadDir: path.resolve(process.env.UPLOAD_DIR || './uploads'),
  mediaStorage: process.env.MEDIA_STORAGE || 'local',
  maxBytes: number(process.env.MAX_UPLOAD_MB, 200) * 1024 * 1024,
  seed: process.env.SEED_DEMO === 'true',
  mail: {
    host: process.env.SMTP_HOST || '',
    port: number(process.env.SMTP_PORT, 465),
    secure: process.env.SMTP_SECURE !== 'false',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  },
};
