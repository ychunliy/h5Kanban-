import { defineConfig, type ProxyOptions } from 'vite';
import vue from '@vitejs/plugin-vue';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
export default defineConfig(({ command }) => {
  // The browser uses same-origin APIs; server environment files stay with Node.js.
  const env =
    command === 'serve'
      ? Object.assign(
          {},
          ...['.env', '.env.development.local'].map((file) =>
            existsSync(file) ? parse(readFileSync(file)) : {},
          ),
        )
      : {};
  const api =
    process.env.MEDIA_API_URL ||
    env.MEDIA_API_URL ||
    `http://127.0.0.1:${process.env.PORT || env.PORT || 3001}`;
  const target = new URL(api);
  if (!['http:', 'https:'].includes(target.protocol))
    throw new Error('MEDIA_API_URL must use HTTP or HTTPS');
  const loopbackNames = new Set(['localhost', '127.0.0.1', '[::1]']);
  const remote = !loopbackNames.has(target.hostname);
  if (command === 'serve' && remote && target.origin !== 'https://h5kanban-test.geeksdom.com.cn')
    throw new Error('Local H5 may only use the test service or a loopback API');
  const mediaProxy: ProxyOptions = {
    target: target.origin,
    changeOrigin: true,
    cookieDomainRewrite: '',
    configure(proxy) {
      if (!remote) return;
      proxy.on('proxyReq', (proxyReq, req) => {
        if (!req.headers.origin) return;
        try {
          const origin = new URL(req.headers.origin);
          // Only local Vite pages can use the configured upstream origin.
          if (
            origin.origin === req.headers.origin &&
            origin.protocol === 'http:' &&
            loopbackNames.has(origin.hostname) &&
            ['5173', '4173'].includes(origin.port)
          )
            proxyReq.setHeader('Origin', target.origin);
        } catch {
          // Preserve invalid or foreign origins so the API can reject them.
        }
      });
      proxy.on('proxyRes', (response, req) => {
        // The local HTTP preview needs its own cookie; upstream HTTPS stays secure.
        if ('encrypted' in req.socket && req.socket.encrypted) return;
        response.headers['set-cookie'] = response.headers['set-cookie']?.map((cookie) =>
          /^grx_(viewer|session)=/.test(cookie)
            ? cookie.replace(/;\s*Secure(?=;|$)/gi, '')
            : cookie,
        );
      });
    },
  };
  const proxy = { '/api': mediaProxy, '/media': mediaProxy, '/demo': mediaProxy };
  return {
    envDir: false,
    define: {
      'import.meta.env.HUB_DATA_MODE': JSON.stringify(
        command === 'serve' ? (remote ? 'staging' : 'local') : '',
      ),
    },
    plugins: [vue()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
  };
});
