import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';

const target = process.argv[2];
if (!target || !existsSync(path.join(target, 'backend/routes/media-admin.routes.js')))
  throw new Error('Pass the integrated local ERP repository root.');
if (!existsSync('.env')) throw new Error('Run npm run setup first.');
const settings = parse(readFileSync('.env'));
if (settings.NODE_ENV === 'production')
  throw new Error('This helper is only for local development.');
if (!settings.ERP_SERVICE_KEY || settings.ERP_SERVICE_KEY.length < 32)
  throw new Error('ERP_SERVICE_KEY must contain at least 32 characters.');
function update(file, values) {
  let text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    text = line.test(text)
      ? text.replace(line, () => `${name}=${value}`)
      : `${text.trimEnd()}\n${name}=${value}\n`;
  }
  writeFileSync(file, text);
}
update(path.join(target, 'backend/.env'), {
  MEDIA_SERVICE_URL: `http://127.0.0.1:${settings.PORT || 3001}`,
  MEDIA_SERVICE_KEY: settings.ERP_SERVICE_KEY,
});
update(path.join(target, 'frontend/.env.development.local'), { VITE_API_BASE_URL: '/' });
console.log('Local media connection configured. Restart the ERP backend and frontend.');
console.log('ERP: http://127.0.0.1:5174 | H5 / PC: http://127.0.0.1:5173');
