import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifiedRegistration } from './helpers/registration.js';
const dir = mkdtempSync(join(tmpdir(), 'gr-local-demo-'));
const key = () => randomBytes(32).toString('hex');
const origin = 'http://127.0.0.1:5188';
Object.assign(process.env, {
  APP_ENV: '',
  NODE_ENV: 'development',
  SQLITE_PATH: join(dir, 'demo.sqlite'),
  UPLOAD_DIR: join(dir, 'uploads'),
  DB_CLIENT: 'sqlite',
  MEDIA_STORAGE: 'local',
  SMTP_HOST: '',
  PUBLIC_ORIGIN: origin,
  ADMIN_PASSWORD: key(),
  SESSION_SECRET: key(),
  ERP_SERVICE_KEY: key(),
  SEED_DEMO: 'false',
  MALL_GR_START: '2026-01-01',
  MALL_U9_CREDIT_ENABLED: 'true',
  MALL_REDEEM_ENABLED: 'true',
  MALL_CASH_ENABLED: 'true',
  OSS_ACCESS_KEY_ID: '',
  OSS_ACCESS_KEY_SECRET: '',
});
const { initializeDatabase, execute } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { materials } = await import('../shared/mall.js');
await initializeDatabase();
const api = (await createApp()).listen(0, '127.0.0.1');
await new Promise((r) => api.once('listening', r));
const addr = api.address();
if (!addr || typeof addr === 'string') throw Error('address');
const base = (process.env.MEDIA_API_URL = 'http://127.0.0.1:' + addr.port);
async function call(path: string, body?: object, cookie = '') {
  const res = await fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'GRXMedia',
      ...(path.startsWith('admin/')
        ? { 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY!, 'X-ERP-Operator': 'Demo' }
        : { Cookie: cookie }),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error(path + ' ' + res.status + ' ' + (await res.text()));
  return res;
}
for (const [i, m] of materials.entries())
  await call('admin/mall-stock', {
    model: m.model,
    expected: null,
    units: [48, 35, 12, 120, 500][i] ?? 30 + i,
  });
const password = 'GrDemo-' + key().slice(0, 8);
for (const [i, usd] of [60000, 20000, 5000].entries()) {
  const username = 'gr.demo' + (i + 1),
    customer = 'DEMO-GR-00' + (i + 1);
  await call('viewer/register', { username, password, ...(await verifiedRegistration(username)) });
  await execute('UPDATE h5_accounts SET customerCode=? WHERE username=?', [customer, username]);
  await execute('INSERT INTO mall_sales(customerCode,salesName,operatorName) VALUES(?,?,?)', [
    customer,
    ['赖俊峰', '靖庆哲', 'David高嘉伟'][i],
    'local-demo',
  ]);
  for (const pending of [false, true]) {
    const order = 'SO-' + customer + (pending ? '-02' : '-01');
    await call('admin/award-import', {
      customer,
      order,
      po: 'PO-' + order,
      date: new Date(Date.now() - 86400000 * (pending ? 1 : 10)).toISOString().slice(0, 10),
      currency: 'USD',
      original: String((pending ? 10000 : usd) + 200),
      freight: '200',
      receipt: pending ? '模拟尾款待付' : '模拟已结清',
    });
    if (!pending) {
      const { items } = await (await call('admin/award-review')).json();
      const row = items.find((x: any) => x.orderNo === order || x.order === order);
      await call('admin/award-review', {
        order,
        revision: row.revision,
        freight: '200',
        note: '本地演示，模拟结清',
        settled: true,
      });
    }
  }
  const login = await call('viewer/login', { username, password });
  const wallet = await (
    await call('catalog/wallet', undefined, login.headers.get('set-cookie')!.split(';')[0])
  ).json();
  console.log(username, wallet);
  if (wallet.balance !== (usd * 6.5) / 20) throw Error('balance');
}
const { createServer } = await import('vite');
const vite = await createServer({
  configLoader: 'runner',
  server: { host: '127.0.0.1', port: 5188, strictPort: true },
});
await vite.listen();
console.log(origin, password);
