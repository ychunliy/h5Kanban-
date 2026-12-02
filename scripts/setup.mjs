import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const environment = process.argv[2];
if (environment && !['production', 'staging', 'test'].includes(environment)) {
  throw new Error('Use npm run setup, setup:production, setup:staging, or setup:test.');
}
const envFile = environment ? `.env.${environment}` : '.env';
const template = environment ? `${envFile}.example` : '.env.example';
if (existsSync(envFile)) {
  console.log(`${envFile} already exists. Existing settings were preserved.`);
} else {
  const password = randomBytes(12).toString('base64url');
  const source = readFileSync(template, 'utf8')
    .replace(/\r\n/g, '\n')
    .replace('ADMIN_PASSWORD=\n', `ADMIN_PASSWORD=${password}\n`)
    .replace('SESSION_SECRET=\n', `SESSION_SECRET=${randomBytes(32).toString('hex')}\n`)
    .replace(
      'PASSWORD_ENCRYPTION_KEY=\n',
      `PASSWORD_ENCRYPTION_KEY=${randomBytes(32).toString('hex')}\n`,
    )
    .replace('ERP_SERVICE_KEY=\n', `ERP_SERVICE_KEY=${randomBytes(32).toString('hex')}\n`);
  writeFileSync(envFile, source, { mode: 0o600, flag: 'wx' });
  console.log(
    `Created ${envFile}. Admin credentials are stored in this file. Existing environments were preserved.`,
  );
}
