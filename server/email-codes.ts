import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { config } from './config.js';
import { execute, query } from './database.js';
import type { EmailPurpose, EmailSender } from './email.js';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, '邮箱地址过长')
  .email('请输入有效的邮箱地址');
export const codeSchema = z.object({
  challengeId: z.string().uuid('请先获取邮箱验证码'),
  code: z.string().regex(/^\d{6}$/, '请输入6位邮箱验证码'),
});
const digest = (id: string, code: string) =>
  createHmac('sha256', config.secret).update(`email-code:${id}:${code}`).digest('hex');
export class EmailCodeError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function issueEmailCode(
  sender: EmailSender | undefined,
  purpose: EmailPurpose,
  email: string,
  account?: { id: string; sessionVersion: number },
  deliver = true,
) {
  if (!sender || !config.secret) throw new EmailCodeError(503, '邮件服务尚未配置，请联系管理员');
  const now = Date.now();
  await execute('DELETE FROM h5_email_codes WHERE expiresAt<=?', [now]);
  await execute('DELETE FROM h5_email_sends WHERE lastSentAt<?', [now - 86400_000]);
  try {
    await execute(
      'INSERT INTO h5_email_sends (email,lastSentAt,windowStart,sentCount) VALUES (?,0,0,0)',
      [email],
    );
  } catch (error) {
    if (!/(UNIQUE|Duplicate entry)/i.test(String(error))) throw error;
  }
  const reserved = await execute(
    'UPDATE h5_email_sends SET lastSentAt=?,sentCount=CASE WHEN windowStart<=? THEN 1 ELSE sentCount+1 END,windowStart=CASE WHEN windowStart<=? THEN ? ELSE windowStart END WHERE email=? AND lastSentAt<=? AND (windowStart<=? OR sentCount<10)',
    [now, now - 3600_000, now - 3600_000, now, email, now - 60_000, now - 3600_000],
  );
  if (!reserved) throw new EmailCodeError(429, '验证码发送过于频繁，请稍后重试');
  const id = randomUUID(),
    code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await execute(
    'INSERT INTO h5_email_codes (id,purpose,email,accountId,sessionVersion,codeHash,attempts,createdAt,expiresAt) VALUES (?,?,?,?,?,?,0,?,?)',
    [
      id,
      purpose,
      email,
      account?.id || null,
      account?.sessionVersion ?? null,
      digest(id, code),
      now,
      now + 10 * 60_000,
    ],
  );
  if (deliver) {
    try {
      await sender({ email, code, purpose });
    } catch {
      await execute('DELETE FROM h5_email_codes WHERE id=?', [id]);
      throw new EmailCodeError(503, '验证码邮件发送失败，请稍后重试或联系管理员');
    }
  }
  return { challengeId: id, retryAfter: 60, expiresIn: 600 };
}

export async function consumeEmailCode(
  id: string,
  code: string,
  purpose: EmailPurpose,
  email: string,
  account?: { id: string; sessionVersion: number },
) {
  const claimed = await execute(
    'UPDATE h5_email_codes SET attempts=attempts+1 WHERE id=? AND purpose=? AND email=? AND expiresAt>? AND attempts<5',
    [id, purpose, email, Date.now()],
  );
  if (claimed) {
    const params = [id, digest(id, code), ...(account ? [account.id, account.sessionVersion] : [])];
    const consumed = await execute(
      `DELETE FROM h5_email_codes WHERE id=? AND codeHash=?${account ? ' AND accountId=? AND sessionVersion=?' : ' AND accountId IS NULL'}`,
      params,
    );
    if (consumed) return;
  }
  throw new EmailCodeError(400, '验证码无效或已过期，请重新获取');
}
