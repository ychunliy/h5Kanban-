import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowsOrigin, type OriginSettings } from '../server/origin.js';
const local: OriginSettings = {
  production: false,
  origin: 'http://localhost:5173',
  erpOrigin: 'https://www.geeksdom.com.cn',
  port: 3001,
  extraOrigins: [],
};
test('local development accepts loopback aliases on the configured frontend and API ports', () => {
  for (const origin of [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://[::1]:5173',
    'http://localhost:3001',
  ])
    assert.equal(allowsOrigin(origin, local), true, origin);
  for (const origin of [
    'http://127.0.0.1:5999',
    'http://localhost:5175',
    'http://127.0.0.1:5175',
    'http://localhost.evil.invalid:5173',
    'http://192.168.1.1:5173',
    'https://untrusted.invalid',
    'null',
    'http://localhost:5173/path',
  ])
    assert.equal(allowsOrigin(origin, local), false, origin);
});
test('production only accepts explicitly configured origins', () => {
  const production = { ...local, production: true, origin: 'https://assets.example.com' };
  assert.equal(allowsOrigin('https://assets.example.com', production), true);
  for (const origin of [
    'http://localhost:5173',
    'http://127.0.0.1:3001',
    'http://127.0.0.1:5175',
    'https://assets.example.com.evil.invalid',
  ])
    assert.equal(allowsOrigin(origin, production), false);
  assert.equal(
    allowsOrigin('http://192.168.1.1:5173', {
      ...local,
      extraOrigins: ['http://192.168.1.1:5173'],
    }),
    true,
  );
});
