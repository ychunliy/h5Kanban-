import type { Express } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { requireAdmin, requestOperator } from './auth.js';
import { requireViewer } from './viewer-auth.js';
import { materials, supportOf, type Material } from '../shared/mall.js';
import { query, execute, atomic, BalanceError } from './database.js';
import { posting, summary } from './lots.js';
export const price = z.number().int().min(0).max(1000000).or(z.literal('按定制报价'));
const text = z.string().trim().min(1).max(200);
const product = z.object({
  model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/),
  name: text,
  en: text,
  category: text,
  categoryEn: text,
  unit: text.max(20),
  spec: z.string().trim().max(3000),
  specEn: z.string().trim().max(3000).optional(),
  points: price,
  cny: z.number().nonnegative().nullable(),
  usd: z.number().nonnegative().max(1000000).multipleOf(0.01).nullable(),
  published: z.boolean(),
  image: z
    .string()
    .max(52000)
    .regex(/^(?:data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*)?$/)
    .optional(),
  revision: z.string().optional(),
});
type Entry = Material & { published: boolean; revision: string };
export async function catalog() {
  const entries = new Map<string, Entry>(
    materials.map((m) => [m.model, { ...m, published: true, revision: 'seed' }]),
  );
  for (const r of await query('SELECT * FROM mall_products ORDER BY model'))
    entries.set(r.model, { ...JSON.parse(r.details), revision: r.revision });
  for (const r of await query('SELECT model,points FROM mall_point_prices')) {
    const m = entries.get(r.model);
    if (m) m.points = r.points === null ? '按定制报价' : Number(r.points);
  }
  for (const r of await query('SELECT * FROM mall_stock')) {
    const m = entries.get(r.model);
    if (m) m.stock = Number(r.units);
  }
  for (const m of entries.values()) Object.assign(m, cashOffer(m));
  return entries;
}
export function cashOffer(m: Material, now = new Date()) {
  const support = supportOf(m);
  const display = ['P0000001', 'P0000002'].includes(m.model);
  const campaign = now.getTime() >= Date.parse('2027-01-01T00:00:00+08:00') &&
    now.getTime() < Date.parse('2028-01-01T00:00:00+08:00');
  if (display && !campaign) return { support };
  if (support === 'quote') return { support, cashCents: null, discount: false };
  const discount = display && campaign;
  return {
    support,
    discount,
    cashCents: m.usd == null ? null : Math.round(Math.round(m.usd * 100) * (discount ? 0.8 : 1)),
  };
}
export const prices = async () =>
  Object.fromEntries([...(await catalog())].map(([key, m]) => [key, m.points]));
const states = ['pending', 'confirmed', 'shipped', 'completed', 'cancelled'] as const;
export const state = z.enum(states);
const transitions: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['completed'],
};
export function mountManagement(app: Express) {
  app.get('/api/catalog/mall-products', requireViewer, async (_req, res) => {
    res.json(
      [...(await catalog()).values()]
        .filter((m) => m.published)
        .map((m) => ({
          ...m,
          image: m.image
            ? '/api/catalog/mall-image/' + encodeURIComponent(m.model) + '?v=' + m.revision
            : undefined,
        })),
    );
  });
  app.get('/api/catalog/mall-image/:model', requireViewer, async (req, res) => {
    const [row] = await query('SELECT details,revision FROM mall_products WHERE model=?', [
      String(req.params.model),
    ]);
    const item = row && JSON.parse(row.details);
    if (!item?.published || !item.image || row?.revision !== req.query.v) {
      res.sendStatus(404);
      return;
    }
    res
      .set('Cache-Control', 'private,max-age=86400,immutable')
      .type('image/jpeg')
      .send(Buffer.from(item.image.split(',')[1], 'base64'));
  });
  app.post('/api/admin/mall-stock', requireAdmin, async (req, res) => {
    const { model, units, expected } = z
      .object({
        model: text.max(32),
        units: z.number().int().min(0).max(100000000),
        expected: z.number().int().nonnegative().nullable(),
      })
      .parse(req.body);
    if (!(await catalog()).has(model)) {
      res.sendStatus(404);
      return;
    }
    try {
      if (expected !== units)
        await atomic([
          expected === null
            ? { sql: 'INSERT INTO mall_stock(model,units) VALUES(?,?)', params: [model, units] }
            : {
                sql: 'UPDATE mall_stock SET units=? WHERE model=? AND units=?',
                params: [units, model, expected],
                required: true,
              },
        ]);
      res.json({ units });
    } catch (e) {
      if (e instanceof BalanceError || /unique|duplicate/i.test(String(e)))
        res.status(409).json({ message: '库存已变化，请刷新重试' });
      else throw e;
    }
  });
  app.get('/api/admin/mall-products', requireAdmin, async (_req, res) => {
    res.json([...(await catalog()).values()]);
  });
  app.post('/api/admin/mall-products', requireAdmin, async (req, res) => {
    const { revision, ...item } = product.parse(req.body);
    const existing = await catalog();
    const old = existing.get(item.model);
    if (
      old?.revision !== revision ||
      (!old && [...existing.keys()].some((k) => k.toLowerCase() === item.model.toLowerCase()))
    ) {
      res.status(409).json({ message: '编号重复或商品已变更，请刷新' });
      return;
    }
    const version = randomUUID(),
      operator = requestOperator(req),
      now = new Date().toISOString();
    const data = [JSON.stringify(item), version, operator, now, item.model];
    try {
      await atomic([
        !old || revision === 'seed'
          ? {
              sql: 'INSERT INTO mall_products(details,revision,operatorName,updatedAt,model) VALUES(?,?,?,?,?)',
              params: data,
            }
          : {
              sql: 'UPDATE mall_products SET details=?,revision=?,operatorName=?,updatedAt=? WHERE model=? AND revision=?',
              params: [...data, revision!],
              required: true,
            },
        {
          sql: 'REPLACE INTO mall_point_prices(model,points,updatedBy,updatedAt) VALUES(?,?,?,?)',
          params: [item.model, typeof item.points === 'number' ? item.points : null, operator, now],
        },
      ]);
    } catch (e) {
      if (e instanceof BalanceError || /duplicate|unique/i.test(String(e))) {
        res.status(409).json({ message: '商品已变更，请刷新' });
        return;
      }
      throw e;
    }
    res.json({ ...item, stock: old?.stock, revision: version });
  });
  app.patch('/api/admin/order-status', requireAdmin, async (req, res) => {
    const { number, status, reason } = z
      .object({
        number: text.max(40),
        status: state,
        reason: z.string().trim().max(200).default(''),
      })
      .parse(req.body);
    const [order] = await query(
      'SELECT status,customerCode,redeemed,selectionItems FROM h5_selections WHERE number=?',
      [number],
    );
    if (!order) {
      res.sendStatus(404);
      return;
    }
    if (order.status === status) {
      res.json({ status });
      return;
    }
    const cancel = status === 'cancelled';
    if (!transitions[order.status]?.includes(status) || (cancel && !reason)) {
      res.status(409).json({ message: '状态不允许此操作或缺少取消原因' });
      return;
    }
    const operator = requestOperator(req),
      refund = cancel ? Number(order.redeemed || 0) : 0;
    if (refund) {
      const [debit] = await query('SELECT customerCode,delta FROM mall_ledger WHERE sourceRef=?', [
        number,
      ]);
      if (
        !debit ||
        debit.customerCode !== order.customerCode ||
        Number(debit.delta) !== -refund * 1e6
      ) {
        res.status(409).json({ message: '扣分流水不一致，请先核查' });
        return;
      }
    }
    try {
      await atomic([
        {
          sql: `UPDATE h5_selections SET status=?,updatedBy=?,statusTime=?,cancelReason=?,refunded=? WHERE number=? AND status=?`,
          params: [
            status,
            operator,
            new Date().toISOString(),
            cancel ? reason : null,
            refund,
            number,
            order.status,
          ],
          required: true,
        },
        ...(cancel
          ? JSON.parse(order.selectionItems)
              .filter((l: any) => l.reserved)
              .map((l: any) => ({
                sql: 'UPDATE mall_stock SET units=units+? WHERE model=?',
                params: [l.quantity, l.model],
                required: true,
              }))
          : []),
        ...(refund
          ? await posting(
              order.customerCode,
              'REFUND:' + number,
              refund * 1e6,
              '取消订单：' + reason,
              operator,
            )
          : []),
      ]);
    } catch (e) {
      if (e instanceof BalanceError) {
        res.status(409).json({ message: '状态已变化或余额超限，请刷新核查' });
        return;
      }
      throw e;
    }
    res.json({ status, refund });
  });
  app.get('/api/admin/mall-customers', requireAdmin, async (_req, res) => {
    const rows =
      await query(`SELECT c.customerCode,a.names,b.balance,l.earned,l.used,l.returned,s.salesName,s.openId FROM
 (SELECT customerCode FROM h5_accounts WHERE customerCode IS NOT NULL UNION SELECT customerCode FROM mall_balances UNION SELECT customerCode FROM mall_sales) c
 LEFT JOIN (SELECT customerCode,GROUP_CONCAT(username) AS names FROM h5_accounts GROUP BY customerCode) a ON c.customerCode=a.customerCode
 LEFT JOIN mall_balances b ON c.customerCode=b.customerCode LEFT JOIN mall_sales s ON c.customerCode=s.customerCode
 LEFT JOIN (SELECT customerCode,SUM(CASE WHEN sourceRef LIKE 'U9:%' THEN delta ELSE 0 END) AS earned,SUM(CASE WHEN sourceRef LIKE 'H5-%' THEN -delta ELSE 0 END) AS used,SUM(CASE WHEN sourceRef LIKE 'REFUND:%' THEN delta ELSE 0 END) AS returned FROM mall_ledger GROUP BY customerCode) l ON c.customerCode=l.customerCode ORDER BY c.customerCode`);
    res.json(
      await Promise.all(
        rows.map(async (r) => ({
          ...r,
          ...(await summary(r.customerCode)),
          earned: Number(r.earned || 0) / 1e6,
          used: Number(r.used || 0) / 1e6,
          returned: Number(r.returned || 0) / 1e6,
        })),
      ),
    );
  });
  app.get('/api/admin/mall-sales', requireAdmin, async (_req, res) => {
    res.json(await query('SELECT customerCode,salesName AS name,openId FROM mall_sales'));
  });
  app.post('/api/admin/mall-sales', requireAdmin, async (req, res) => {
    const { customerCode, name, openId } = z
      .object({
        customerCode: text.max(80),
        name: z.string().trim().max(80),
        openId: z.string().trim().max(128),
      })
      .parse(req.body);
    if (name ? !/^ou_[\w-]+$/.test(openId) : !!openId) {
      res.status(400).json({ message: '请同时填写姓名及飞书 open_id，或同时清空' });
      return;
    }
    await execute(
      'REPLACE INTO mall_sales(customerCode,salesName,openId,operatorName) VALUES(?,?,?,?)',
      [customerCode, name, openId, requestOperator(req)],
    );
    res.json({ ok: true });
  });
}
