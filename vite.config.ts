import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
export default defineConfig(({ command }) => {
  // The browser uses same-origin APIs; server environment files stay with Node.js.
  const env = command === 'serve' && existsSync('.env') ? parse(readFileSync('.env')) : {};
  const api =
    process.env.MEDIA_API_URL ||
    env.MEDIA_API_URL ||
    `http://127.0.0.1:${process.env.PORT || env.PORT || 3001}`;
  const proxy = { '/api': api, '/media': api, '/demo': api };
  return {
    envDir: false,
    plugins: [vue()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
  };
});
