import { expire } from './lots.js';
import { config } from './config.js';
import { initializeDatabase, closeDatabase } from './database.js';
import { createApp } from './app.js';
import { seedDemo } from './seed.js';
if (
  config.production &&
  (!config.password || config.password.length < 12 || config.secret.length < 32)
) {
  throw new Error(
    'Production requires ADMIN_PASSWORD >= 12 characters and SESSION_SECRET >= 32 characters',
  );
}
await initializeDatabase();
await expire();
setInterval(() => void expire().catch(() => console.error('积分过期处理失败')), 60000).unref();
if (config.seed) await seedDemo();
const app = await createApp();
const server = app.listen(config.port, config.host, () =>
  console.log(`Media API listening at http://${config.host}:${config.port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    }),
  );
