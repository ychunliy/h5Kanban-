import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { VerificationEmail } from '../server/email.js';

const folder = await mkdtemp(path.join(tmpdir(), 'grx-email-auth-'));
Object.assign(process.env, {
  DB_CLIENT: 'sqlite',
  NODE_ENV: 'test',
  SQLITE_PATH: path.join(folder, 'test.sqlite'),
  UPLOAD_DIR: path.join(folder, 'uploads'),
  SESSION_SECRET: 'email-auth-test-secret-with-at-least-thirty-two-characters',
  ERP_SERVICE_KEY: 'email-auth-test-erp-key-with-at-least-thirty-two-characters',
  PUBLIC_ORIGIN: 'http://localhost:5173',
  MEDIA_STORAGE: 'local',
  OSS_ACCESS_KEY_ID: '',
  OSS_ACCESS_KEY_SECRET: '',
  SMTP_HOST: '',
});
const { initializeDatabase, closeDatabase, execute, query } = await import('../server/database.js');
const { createApp } = await import('../server/app.js');
const { hashPassword, viewerToken, verifyPassword } = await import('../server/viewer-auth.js');
const { decryptPassword } = await import('../server/password-vault.js');
const delivered: VerificationEmail[] = [];
let server: Server, base: string;
const json = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'GRXMedia',
  'X-Forwarded-For': '192.0.2.1',
};
let testIndex = 1;
beforeEach(() => {
  json['X-Forwarded-For'] = `192.0.2.${testIndex++}`;
});
const admin = { ...json, 'X-ERP-Service-Key': process.env.ERP_SERVICE_KEY! };
const post = (endpoint: string, body: unknown, headers = json) =>
  fetch(base + endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
const codeFor = (email: string) => delivered.filter((m) => m.email === email).at(-1)!.code;
const cooldown = (email: string) =>
  execute('UPDATE h5_email_sends SET lastSentAt=0 WHERE email=?', [email]);
async function register(username: string, email: string) {
  const sent = await post('/api/viewer/register/code', { username, email });
  assert.equal(sent.status, 200);
  const challenge = await sent.json();
  const response = await post('/api/viewer/register', {
    username,
    email,
    password: 'original-password',
    code: codeFor(email.trim().toLowerCase()),
    challengeId: challenge.challengeId,
  });
  assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
  return {
    user: (await response.json()).user,
    cookie: response.headers.get('set-cookie')!.split(';')[0]!,
  };
}
before(async () => {
  await initializeDatabase();
  server = (
    await createApp(undefined, undefined, async (message) => {
      delivered.push(message);
    })
  ).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await rm(folder, { recursive: true, force: true });
});

test('verified email registration, normalized email login, duplicate prevention and admin search', async () => {
  assert.equal(
    (await post('/api/viewer/register/code', { username: 'email.user', email: 'invalid' })).status,
    400,
  );
  assert.equal(
    (await post('/api/viewer/register', { username: 'email.user', password: 'original-password' }))
      .status,
    400,
  );
  const { user } = await register('Email.User', ' Mail.User@Example.Test ');
  assert.equal(user.username, 'email.user');
  assert.equal(user.email, 'mail.user@example.test');
  assert.equal(user.emailVerified, true);
  assert.ok(!('passwordHash' in user));
  for (const username of ['EMAIL.USER', ' MAIL.USER@EXAMPLE.TEST ']) {
    assert.equal(
      (await post('/api/viewer/login', { username, password: 'original-password' })).status,
      200,
    );
  }
  assert.equal(
    (await post('/api/viewer/register/code', { username: 'another', email: user.email })).status,
    409,
  );
  assert.equal(
    (await post('/api/viewer/register/code', { username: user.email, email: 'other@example.test' }))
      .status,
    409,
  );
  const accounts = await (
    await fetch(base + '/api/admin/h5-accounts?q=mail.user', { headers: admin })
  ).json();
  assert.equal(accounts.items[0].email, user.email);
});

test('codes bind purpose and email, expire, limit attempts and cannot be reused', async () => {
  const email = 'limits@example.test',
    username = 'limits';
  const sent = await post('/api/viewer/register/code', { username, email });
  const { challengeId } = await sent.json();
  const body = {
    username,
    email,
    password: 'original-password',
    code: codeFor(email),
    challengeId,
  };
  assert.equal((await post('/api/viewer/register/code', { username, email })).status, 429);
  assert.equal(
    (await post('/api/viewer/register', { ...body, email: 'wrong@example.test' })).status,
    400,
  );
  assert.equal(
    (
      await post('/api/viewer/register', {
        ...body,
        challengeId: '00000000-0000-4000-8000-000000000000',
      })
    ).status,
    400,
  );
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await post('/api/viewer/register', {
          ...body,
          code: body.code === '111111' ? '222222' : '111111',
        })
      ).status,
      400,
    );
  assert.equal((await post('/api/viewer/register', body)).status, 400);
  await cooldown(email);
  const resent = await (await post('/api/viewer/register/code', { username, email })).json();
  await execute('UPDATE h5_email_codes SET expiresAt=0 WHERE id=?', [resent.challengeId]);
  assert.equal(
    (
      await post('/api/viewer/register', {
        ...body,
        challengeId: resent.challengeId,
        code: codeFor(email),
      })
    ).status,
    400,
  );
});

test('password reset needs verified account match and revokes old sessions and old password', async () => {
  const email = 'reset@example.test';
  const { user, cookie } = await register('reset.user', email);
  const [storedBefore] = await query('SELECT * FROM h5_accounts WHERE id=?', [user.id]);
  assert.equal((await fetch(base + '/api/assets', { headers: { Cookie: cookie } })).status, 200);
  await cooldown(email);
  const challenge = await (
    await post('/api/viewer/password/code', { username: user.username, email })
  ).json();
  const reset = {
    username: user.username,
    email,
    code: codeFor(email),
    challengeId: challenge.challengeId,
    password: 'changed-password',
  };
  assert.equal(
    (await post('/api/viewer/password/reset', { ...reset, username: 'someone.else' })).status,
    400,
  );
  assert.equal((await post('/api/viewer/register', { ...reset, username: 'stolen' })).status, 409);
  assert.equal((await post('/api/viewer/password/reset', reset)).status, 200);
  assert.equal((await post('/api/viewer/password/reset', reset)).status, 400);
  assert.equal((await fetch(base + '/api/assets', { headers: { Cookie: cookie } })).status, 401);
  assert.equal(
    (await post('/api/viewer/login', { username: email, password: 'original-password' })).status,
    401,
  );
  assert.equal(
    (await post('/api/viewer/login', { username: email, password: reset.password })).status,
    200,
  );
  const [stored] = await query('SELECT * FROM h5_accounts WHERE id=?', [user.id]);
  assert.equal(Number(stored!.sessionVersion), Number(storedBefore!.sessionVersion) + 1);
  assert.equal(decryptPassword(stored!.passwordEncrypted), reset.password);
  assert.equal(await verifyPassword(reset.password, stored!.passwordHash), true);
  const count = delivered.length;
  const missing = await post('/api/viewer/password/code', {
    username: 'unknown',
    email: 'unknown@example.test',
  });
  assert.equal(missing.status, 200);
  assert.equal(delivered.length, count);
  assert.ok((await missing.json()).challengeId);
});

test('legacy users can sign in and verify email; binding requires password and valid session version', async () => {
  const now = new Date().toISOString();
  await execute(
    'INSERT INTO h5_accounts (id,username,displayName,passwordHash,enabled,sessionVersion,remark,createdAt,updatedAt) VALUES (?,?,?,?,1,1,?,?,?)',
    ['legacy', 'legacy.user', 'Legacy', await hashPassword('legacy-password'), '', now, now],
  );
  const login = await post('/api/viewer/login', {
    username: 'legacy.user',
    password: 'legacy-password',
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const headers = { ...json, Cookie: cookie },
    email = 'legacy@example.test';
  assert.equal(
    (await post('/api/viewer/email/code', { email, password: 'wrong-password' }, headers)).status,
    400,
  );
  assert.equal(
    (await post('/api/viewer/email/code', { email, password: 'legacy-password' })).status,
    401,
  );
  const challenge = await (
    await post('/api/viewer/email/code', { email, password: 'legacy-password' }, headers)
  ).json();
  const body = { email, code: codeFor(email), challengeId: challenge.challengeId };
  await execute('UPDATE h5_accounts SET sessionVersion=2 WHERE id=?', ['legacy']);
  const stale = {
    ...json,
    Cookie: `grx_viewer=${viewerToken({ id: 'legacy', sessionVersion: 2 })}`,
  };
  assert.equal((await post('/api/viewer/email/bind', body, stale)).status, 400);
  await cooldown(email);
  const fresh = await (
    await post('/api/viewer/email/code', { email, password: 'legacy-password' }, stale)
  ).json();
  assert.equal(
    (
      await post(
        '/api/viewer/email/bind',
        { ...body, code: codeFor(email), challengeId: fresh.challengeId },
        stale,
      )
    ).status,
    200,
  );
  assert.equal(
    (await post('/api/viewer/login', { username: email, password: 'legacy-password' })).status,
    200,
  );
  assert.equal(
    (
      await post(
        '/api/viewer/email/code',
        { email: 'new@example.test', password: 'legacy-password' },
        stale,
      )
    ).status,
    409,
  );
});

test('disabled accounts cannot reset or log in, and unverified emails cannot be used to log in', async () => {
  const email = 'disabled@example.test';
  const { user } = await register('disabled.user', email);
  await cooldown(email);
  const sent = await (
    await post('/api/viewer/password/code', { username: user.username, email })
  ).json();
  await execute('UPDATE h5_accounts SET enabled=0 WHERE id=?', [user.id]);
  assert.equal(
    (
      await post('/api/viewer/password/reset', {
        username: user.username,
        email,
        code: codeFor(email),
        challengeId: sent.challengeId,
        password: 'new-password',
      })
    ).status,
    400,
  );
  assert.equal(
    (await post('/api/viewer/login', { username: email, password: 'original-password' })).status,
    401,
  );
  await execute('UPDATE h5_accounts SET enabled=1,emailVerifiedAt=NULL WHERE id=?', [user.id]);
  assert.equal(
    (await post('/api/viewer/login', { username: email, password: 'original-password' })).status,
    401,
  );
  assert.equal(
    (await post('/api/viewer/login', { username: user.username, password: 'original-password' }))
      .status,
    200,
  );
});

test('unconfigured email service reports unavailable without accepting registration', async () => {
  const app = await createApp(undefined, undefined, undefined);
  const other = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => other.once('listening', resolve));
  try {
    const response = await fetch(
      `http://127.0.0.1:${(other.address() as { port: number }).port}/api/viewer/register/code`,
      {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ username: 'no.mail', email: 'unconfigured@example.test' }),
      },
    );
    assert.equal(response.status, 503);
    assert.match((await response.json()).message, /邮件服务尚未配置/);
  } finally {
    await new Promise<void>((resolve) => other.close(() => resolve()));
  }
});

test('delivery failures remove unusable codes, and mailbox throttling permits only one concurrent send', async () => {
  const { issueEmailCode } = await import('../server/email-codes.js');
  const email = 'delivery.failure@example.test';
  await assert.rejects(
    issueEmailCode(
      async () => {
        throw new Error('SMTP connection failed');
      },
      'register',
      email,
    ),
    /验证码邮件发送失败/,
  );
  assert.equal((await query('SELECT id FROM h5_email_codes WHERE email=?', [email])).length, 0);
  const results = await Promise.allSettled([
    issueEmailCode(async () => {}, 'register', 'concurrent@example.test'),
    issueEmailCode(async () => {}, 'register', 'concurrent@example.test'),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  await execute('UPDATE h5_email_sends SET lastSentAt=?,sentCount=10 WHERE email=?', [
    Date.now() - 61_000, 'concurrent@example.test',
  ]);
  await assert.rejects(
    issueEmailCode(async () => {}, 'register', 'concurrent@example.test'),
    /验证码发送过于频繁/,
  );
});
