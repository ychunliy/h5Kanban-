import { scrypt, randomBytes, timingSafeEqual, createHmac, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response, NextFunction, Express } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from './config.js';
import { execute, query, type Row } from './database.js';
import { equal, isAdmin, requireAdmin } from './auth.js';
import { decryptPassword, encryptPassword } from './password-vault.js';
import type { EmailSender } from './email.js';
import {
  emailSchema,
  codeSchema,
  issueEmailCode,
  consumeEmailCode,
  EmailCodeError,
} from './email-codes.js';
const scryptAsync = promisify(scrypt);
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [method, salt, hex] = stored.split(':');
  if (method !== 'scrypt' || !salt || !hex) return false;
  const hash = (await scryptAsync(password, salt, 64)) as Buffer,
    expected = Buffer.from(hex, 'hex');
  return expected.length === hash.length && timingSafeEqual(hash, expected);
}
const signature = (body: string) =>
  createHmac('sha256', config.secret).update(`viewer:${body}`).digest('base64url');
export function viewerToken(row: Row) {
  const body = Buffer.from(
    JSON.stringify({
      id: row.id,
      version: Number(row.sessionVersion),
      expires: Date.now() + 8 * 3600_000,
    }),
  ).toString('base64url');
  return `${body}.${signature(body)}`;
}
export async function getViewer(req: Request): Promise<Row | null> {
  if (!config.secret) return null;
  const token = req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('grx_viewer='))
    ?.slice(11);
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig || !equal(signature(body), sig)) return null;
  try {
    const session = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (session.expires <= Date.now()) return null;
    const [row] = await query('SELECT * FROM h5_accounts WHERE id=? AND enabled=1', [
      String(session.id),
    ]);
    return row && Number(row.sessionVersion) === session.version ? row : null;
  } catch {
    return null;
  }
}
export async function requireViewer(req: Request, res: Response, next: NextFunction) {
  try {
    if (isAdmin(req) || (await getViewer(req))) next();
    else res.status(401).json({ message: '请先登录素材库' });
  } catch (error) {
    next(error);
  }
}
function account(row: Row) {
  const { id, username, displayName, remark, lastLoginAt, createdAt, updatedAt } = row;
  return {
    id,
    username,
    displayName,
    remark,
    lastLoginAt,
    createdAt,
    updatedAt,
    enabled: !!Number(row.enabled),
    email: row.email || null,
    emailVerified: !!row.emailVerifiedAt,
  };
}
function adminAccount(row: Row) {
  return {
    ...account(row),
    customerCode: row.customerCode || '',
    passwordAvailable: !!row.passwordEncrypted,
  };
}
const accountSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, '账号至少需要 3 位')
    .max(80, '账号最多 80 位')
    .regex(/^[a-zA-Z0-9_.@-]+$/, '账号只能包含字母、数字、_、.、@ 和 -')
    .transform((s) => s.toLowerCase()),
  displayName: z.string().trim().min(1, '请输入姓名或名称').max(100).optional(),
  enabled: z.boolean().default(true),
  customerCode: z.string().trim().max(80).nullish(),
  remark: z.string().trim().max(500).default(''),
});
const passwordSchema = z.string().min(6, '密码至少需要 6 位').max(128, '密码最多 128 位');
const registrationSchema = accountSchema
  .pick({ username: true, displayName: true })
  .extend({
    password: passwordSchema,
    email: emailSchema,
    ...codeSchema.shape,
    confirmPassword: z.string().max(128).optional(),
  })
  .refine(
    (input) => input.confirmPassword === undefined || input.password === input.confirmPassword,
    { message: '两次输入的密码不一致', path: ['confirmPassword'] },
  );
function setViewerCookie(res: Response, row: Row) {
  res.cookie('grx_viewer', viewerToken(row), {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.production,
    maxAge: 8 * 3600_000,
    path: '/',
  });
}
async function checkIdentity(username: string, email: string, exceptId = '') {
  const [conflict] = await query(
    'SELECT id FROM h5_accounts WHERE id<>? AND (LOWER(username)=? OR LOWER(email)=? OR LOWER(username)=? OR LOWER(email)=?)',
    [exceptId, username, email, email, username],
  );
  if (conflict) throw new EmailCodeError(409, '用户名或邮箱已被使用，请更换后重试');
}
export function mountViewerAuth(app: Express, emailSender?: EmailSender) {
  const mailLimit = rateLimit({
    windowMs: 3600_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: '验证码发送过于频繁，请稍后重试' },
  });
  const verificationLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: '验证尝试过多，请稍后重试' },
  });
  app.post('/api/viewer/register/code', mailLimit, async (req, res) => {
    const input = z
      .object({ username: accountSchema.shape.username, email: emailSchema })
      .parse(req.body);
    await checkIdentity(input.username, input.email);
    res.json(await issueEmailCode(emailSender, 'register', input.email));
  });
  app.post('/api/viewer/password/code', mailLimit, async (req, res) => {
    const input = z
      .object({ username: accountSchema.shape.username, email: emailSchema })
      .parse(req.body);
    const [row] = await query(
      'SELECT * FROM h5_accounts WHERE username=? AND email=? AND emailVerifiedAt IS NOT NULL AND enabled=1',
      [input.username, input.email],
    );
    // Identical responses for missing, disabled and unmatched accounts.
    res.json(
      await issueEmailCode(
        emailSender,
        'reset',
        input.email,
        row ? { id: row.id, sessionVersion: Number(row.sessionVersion) } : undefined,
        !!row,
      ),
    );
  });
  app.post('/api/viewer/password/reset', verificationLimit, async (req, res) => {
    const input = z
      .object({
        username: accountSchema.shape.username,
        email: emailSchema,
        password: passwordSchema,
        ...codeSchema.shape,
      })
      .parse(req.body);
    const [row] = await query(
      'SELECT * FROM h5_accounts WHERE username=? AND email=? AND emailVerifiedAt IS NOT NULL AND enabled=1',
      [input.username, input.email],
    );
    if (!row) throw new EmailCodeError(400, '验证码无效或已过期，请重新获取');
    await consumeEmailCode(input.challengeId, input.code, 'reset', input.email, {
      id: row.id,
      sessionVersion: Number(row.sessionVersion),
    });
    const hash = await hashPassword(input.password);
    const changed = await execute(
      'UPDATE h5_accounts SET passwordHash=?,passwordEncrypted=?,sessionVersion=sessionVersion+1,updatedAt=? WHERE id=? AND sessionVersion=? AND email=? AND enabled=1',
      [
        hash,
        encryptPassword(input.password),
        new Date().toISOString(),
        row.id,
        row.sessionVersion,
        input.email,
      ],
    );
    if (!changed) throw new EmailCodeError(400, '验证码无效或已过期，请重新获取');
    res.clearCookie('grx_viewer', { path: '/' });
    res.json({ ok: true });
  });
  app.post('/api/viewer/email/code', mailLimit, async (req, res) => {
    const row = await getViewer(req);
    if (!row) {
      res.status(401).json({ message: '请先登录素材库' });
      return;
    }
    if (row.emailVerifiedAt)
      throw new EmailCodeError(409, '此账号已绑定邮箱，如需更换请联系管理员');
    const input = z.object({ email: emailSchema, password: passwordSchema }).parse(req.body);
    if (!(await verifyPassword(input.password, row.passwordHash)))
      throw new EmailCodeError(400, '当前密码不正确');
    await checkIdentity(row.username, input.email, row.id);
    res.json(
      await issueEmailCode(emailSender, 'bind', input.email, {
        id: row.id,
        sessionVersion: Number(row.sessionVersion),
      }),
    );
  });
  app.post('/api/viewer/email/bind', verificationLimit, async (req, res) => {
    const row = await getViewer(req);
    if (!row) {
      res.status(401).json({ message: '请先登录素材库' });
      return;
    }
    if (row.emailVerifiedAt)
      throw new EmailCodeError(409, '此账号已绑定邮箱，如需更换请联系管理员');
    const input = z.object({ email: emailSchema, ...codeSchema.shape }).parse(req.body);
    await checkIdentity(row.username, input.email, row.id);
    await consumeEmailCode(input.challengeId, input.code, 'bind', input.email, {
      id: row.id,
      sessionVersion: Number(row.sessionVersion),
    });
    const now = new Date().toISOString();
    try {
      const changed = await execute(
        'UPDATE h5_accounts SET email=?,emailVerifiedAt=?,updatedAt=? WHERE id=? AND sessionVersion=? AND emailVerifiedAt IS NULL AND enabled=1',
        [input.email, now, now, row.id, row.sessionVersion],
      );
      if (!changed) throw new EmailCodeError(400, '验证码无效或已过期，请重新获取');
    } catch (error) {
      if (/(UNIQUE|Duplicate entry)/i.test(String(error)))
        throw new EmailCodeError(409, '用户名或邮箱已被使用，请更换后重试');
      throw error;
    }
    res.json({ ok: true });
  });
  app.get('/api/viewer/session', async (req, res) => {
    const user = await getViewer(req);
    res.json({ authenticated: !!user, user: user ? account(user) : null });
  });
  app.post(
    '/api/viewer/register',
    rateLimit({
      windowMs: 60 * 60_000,
      limit: 10,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { message: '注册尝试过多，请稍后重试' },
    }),
    async (req, res) => {
      if (!config.secret) {
        res.status(503).json({ message: '注册服务尚未配置' });
        return;
      }
      const input = registrationSchema.parse(req.body);
      await checkIdentity(input.username, input.email);
      await consumeEmailCode(input.challengeId, input.code, 'register', input.email);
      const id = randomUUID(),
        now = new Date().toISOString();
      try {
        await execute(
          'INSERT INTO h5_accounts (id,username,displayName,passwordHash,passwordEncrypted,email,emailVerifiedAt,enabled,sessionVersion,remark,lastLoginAt,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,1,1,?,?,?,?)',
          [
            id,
            input.username,
            input.displayName || input.username,
            await hashPassword(input.password),
            encryptPassword(input.password),
            input.email,
            now,
            '用户自主注册',
            now,
            now,
            now,
          ],
        );
      } catch (error) {
        if (/(UNIQUE|Duplicate entry)/i.test(String(error))) {
          res.status(409).json({ message: '此登录账号已存在，请更换账号或直接登录' });
          return;
        }
        throw error;
      }
      const [row] = await query('SELECT * FROM h5_accounts WHERE id=?', [id]);
      setViewerCookie(res, row!);
      res.status(201).json({ user: account(row!) });
    },
  );
  app.post(
    '/api/viewer/login',
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { message: '登录尝试过多，请稍后重试' },
    }),
    async (req, res) => {
      if (!config.secret) {
        res.status(503).json({ message: '登录服务尚未配置' });
        return;
      }
      const input = z
        .object({ username: z.string().trim().max(254), password: z.string().max(128) })
        .parse(req.body);
      const rows = await query(
        'SELECT * FROM h5_accounts WHERE LOWER(username)=? OR (email=? AND emailVerifiedAt IS NOT NULL)',
        [input.username.toLowerCase(), input.username.toLowerCase()],
      );
      const row = rows.length === 1 ? rows[0] : undefined;
      // Perform the same expensive hash operation for unknown and known usernames.
      const valid = await verifyPassword(
        input.password,
        row?.passwordHash || `scrypt:00000000000000000000000000000000:${'00'.repeat(64)}`,
      );
      if (!row || !Number(row.enabled) || !valid) {
        res.status(401).json({ message: '账号或密码不正确，或账号已停用' });
        return;
      }
      await execute(
        'UPDATE h5_accounts SET lastLoginAt=?,passwordEncrypted=? WHERE id=? AND passwordHash=? AND enabled=1',
        [new Date().toISOString(), encryptPassword(input.password), row.id, row.passwordHash],
      );
      setViewerCookie(res, row);
      res.json({ user: account(row) });
    },
  );
  app.post('/api/viewer/logout', (_req, res) => {
    res.clearCookie('grx_viewer', { path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/admin/h5-accounts', requireAdmin, async (req, res) => {
    const page = Math.max(1, Math.min(100000, Math.floor(Number(req.query.page) || 1))),
      pageSize = 12;
    const q = `%${String(req.query.q || '')
      .toLowerCase()
      .slice(0, 100)}%`;
    const where =
      ' WHERE (LOWER(username) LIKE ? OR LOWER(displayName) LIKE ? OR LOWER(email) LIKE ?)';
    const [count] = await query(`SELECT COUNT(*) AS total FROM h5_accounts${where}`, [q, q, q]);
    const rows = await query(
      `SELECT * FROM h5_accounts${where} ORDER BY createdAt DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      [q, q, q],
    );
    res.json({ items: rows.map(adminAccount), total: Number(count!.total), page, pageSize });
  });
  app.post(
    '/api/admin/h5-accounts/:id/password',
    requireAdmin,
    rateLimit({ windowMs: 60_000, limit: 30, message: { message: '查看过于频繁，请稍后重试' } }),
    async (req, res) => {
      const [row] = await query('SELECT passwordEncrypted FROM h5_accounts WHERE id=?', [
        String(req.params.id),
      ]);
      if (!row) {
        res.status(404).json({ message: '账号不存在' });
        return;
      }
      if (!row.passwordEncrypted) {
        res.status(409).json({ message: '旧密码尚未记录，用户重新登录一次或重置密码后即可查看' });
        return;
      }
      try {
        res.json({ password: decryptPassword(row.passwordEncrypted) });
      } catch {
        res.status(503).json({ message: '密码解密失败，请恢复原加密密钥，或重置此账号密码' });
      }
    },
  );
  app.post('/api/admin/h5-accounts', requireAdmin, async (req, res) => {
    const values = accountSchema.parse(req.body),
      password = passwordSchema.parse(req.body.password);
    await checkIdentity(values.username, '');
    const now = new Date().toISOString(),
      id = randomUUID();
    try {
      await execute(
        'INSERT INTO h5_accounts (id,username,displayName,passwordHash,passwordEncrypted,enabled,sessionVersion,remark,customerCode,lastLoginAt,createdAt,updatedAt) VALUES (?,?,?,?,?,?,1,?,?,NULL,?,?)',
        [
          id,
          values.username,
          values.displayName || values.username,
          await hashPassword(password),
          encryptPassword(password),
          values.enabled ? 1 : 0,
          values.remark,
          values.customerCode || null,
          now,
          now,
        ],
      );
    } catch (error) {
      if (/(UNIQUE|Duplicate entry)/i.test(String(error))) {
        res.status(409).json({ message: '此登录账号已存在' });
        return;
      }
      throw error;
    }
    const [row] = await query('SELECT * FROM h5_accounts WHERE id=?', [id]);
    res.status(201).json(adminAccount(row!));
  });
  app.patch('/api/admin/h5-accounts/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id),
      [old] = await query('SELECT * FROM h5_accounts WHERE id=?', [id]);
    if (!old) {
      res.status(404).json({ message: '账号不存在' });
      return;
    }
    const values = accountSchema.parse({ ...old, enabled: !!Number(old.enabled), ...req.body });
    await checkIdentity(values.username, old.email || '', id);
    const hash = req.body.password
      ? await hashPassword(passwordSchema.parse(req.body.password))
      : old.passwordHash;
    const encrypted = req.body.password
      ? encryptPassword(req.body.password)
      : old.passwordEncrypted;
    const version =
      Number(old.sessionVersion) +
      (req.body.password ||
      (values.customerCode || null) !== (old.customerCode || null) ||
      values.enabled !== !!Number(old.enabled)
        ? 1
        : 0);
    try {
      await execute(
        'UPDATE h5_accounts SET username=?,displayName=?,passwordHash=?,passwordEncrypted=?,enabled=?,sessionVersion=?,remark=?,customerCode=?,updatedAt=? WHERE id=?',
        [
          values.username,
          values.displayName || values.username,
          hash,
          encrypted,
          values.enabled ? 1 : 0,
          version,
          values.remark,
          values.customerCode || null,
          new Date().toISOString(),
          id,
        ],
      );
    } catch (error) {
      if (/(UNIQUE|Duplicate entry)/i.test(String(error))) {
        res.status(409).json({ message: '此登录账号已存在' });
        return;
      }
      throw error;
    }
    const [row] = await query('SELECT * FROM h5_accounts WHERE id=?', [id]);
    res.json(adminAccount(row!));
  });
  app.delete('/api/admin/h5-accounts/:id', requireAdmin, async (req, res) => {
    await execute('DELETE FROM h5_accounts WHERE id=?', [String(req.params.id)]);
    res.json({ ok: true });
  });
}
