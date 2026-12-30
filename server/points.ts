import { type Express } from 'express';
import { z } from 'zod';
import { atomic, BalanceError, query } from './database.js';
import { posting, summary, expire, scale } from './lots.js';
import { mountAwards } from './awards.js';
import { requestOperator, requireAdmin } from './auth.js';
import { getViewer } from './viewer-auth.js';
export const redemptionEnabled = () => process.env.MALL_REDEEM_ENABLED === 'true';
const code = z.string().trim().min(1).max(80);
const points = z
  .string()
  .regex(/^-?\d{1,10}(\.\d{1,6})?$/)
  .transform((v) => {
    const [whole, frac = ''] = v.replace('-', '').split('.');
    return (v.startsWith('-') ? -1 : 1) * Number(whole + frac.padEnd(6, '0'));
  })
  .refine((n) => Number.isSafeInteger(n) && n !== 0);
export function mountLedger(app: Express) {
  mountAwards(app);
  app.get('/api/catalog/wallet', async (req, res) => {
    const user = await getViewer(req);
    if (!user) {
      res.sendStatus(401);
      return;
    }
    if (user.customerCode) await expire(user.customerCode);
    res.json({
      enabled: redemptionEnabled(),
      cash: process.env.MALL_CASH_ENABLED === 'true',
      bound: !!user.customerCode,
      ...(user.customerCode ? await summary(user.customerCode) : { balance: 0 }),
    });
  });
  app.post('/api/admin/point-ledger', requireAdmin, async (req, res) => {
    if (req.body?.kind !== 'manual') {
      res.status(403).json({ message: '用友订单必须先经财务确认' });
      return;
    }
    const data = z
      .object({
        customer: code,
        requestId: z.string().uuid(),
        amount: points,
        reason: z.string().trim().min(1).max(200),
      })
      .parse(req.body);
    const ref = 'ADJ:' + data.requestId,
      reason = data.reason;
    const [account] = await query(
      'SELECT id FROM h5_accounts WHERE customerCode=? AND enabled=1 LIMIT 1',
      [data.customer],
    );
    if (!account) {
      res.status(422).json({ message: '未绑定有效商城账号' });
      return;
    }
    try {
      const [previous] = await query('SELECT * FROM mall_ledger WHERE sourceRef=?', [ref]);
      if (previous) {
        if (
          previous.customerCode !== data.customer ||
          Number(previous.delta) !== data.amount ||
          previous.reason !== reason
        ) {
          res.status(409).json({ message: '调整请求已变更' });
          return;
        }
        res.json({ ref, duplicate: true });
        return;
      }
      await atomic(await posting(data.customer, ref, data.amount, reason, requestOperator(req)));
      res.status(201).json({ ref });
    } catch (e) {
      if (e instanceof BalanceError) {
        res.status(422).json({ message: '余额不足或超出范围' });
        return;
      }
      const [old] = await query(
        'SELECT customerCode,delta,reason FROM mall_ledger WHERE sourceRef=?',
        [ref],
      );
      if (!old) throw e;
      if (
        old.customerCode !== data.customer ||
        Number(old.delta) !== data.amount ||
        old.reason !== reason
      ) {
        res.status(409).json({ message: '已有记录与本次数据不一致，请核查' });
        return;
      }
      res.json({ ref, duplicate: true });
    }
  });
  app.get('/api/admin/point-ledger', requireAdmin, async (req, res) => {
    const customer = z.string().trim().max(80).default('').parse(req.query.customer);
    const page = z.coerce.number().int().positive().max(100000).default(1).parse(req.query.page);
    await expire(customer || undefined);
    const where = customer ? ' WHERE customerCode=?' : '';
    const args = customer ? [customer] : [];
    const [count] = await query('SELECT COUNT(*) AS total FROM mall_ledger' + where, args);
    const rows = await query(
      'SELECT * FROM mall_ledger' +
        where +
        ' ORDER BY createdAt DESC,sourceRef DESC LIMIT 50 OFFSET ?',
      [...args, (page - 1) * 50],
    );
    res.json({
      total: Number(count.total),
      ...(customer ? await summary(customer) : { balance: 0 }),
      items: rows.map((r) => ({ ...r, delta: Number(r.delta) / scale })),
    });
  });
}
