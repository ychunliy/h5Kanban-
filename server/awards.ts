import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAdmin, isErpBridge, requestOperator } from './auth.js';
import { atomic, BalanceError, query, execute, insertIgnore } from './database.js';
import { posting, scale, ensureControl, expire } from './lots.js';
const money = z.string().regex(/^\d{1,10}(\.\d{1,3})?$/);
const code = z.string().trim().min(1).max(80);
const source = z.object({
  order: code,
  customer: code,
  date: z.string().date(),
  currency: z.enum(['USD', 'EUR']),
  original: money,
  freight: money.nullable(),
  po: z.string().max(200).default(''),
  receipt: z.string().max(100),
  fees: z.array(z.string().max(160)).max(200).default([]),
  warning: z.string().max(150).optional(),
});
function mills(value: string) {
  const [w, f = ''] = value.split('.');
  return BigInt(w + f.padEnd(3, '0'));
}
export function calculate(date: string, gross: string, fees: string) {
  const net = mills(gross) - mills(fees);
  const units = Number(net * (date < '2027-09-01' ? 325n : 65n));
  if (!Number.isSafeInteger(units) || units <= 0) throw new BalanceError();
  return { units, net: String(Number(net) / 1000), divisor: date < '2027-09-01' ? 20 : 100 };
}
export function mountAwards(app: Express) {
  app.post('/api/admin/expiry-alerts', requireAdmin, async (req, res) => {
    if (!isErpBridge(req)) {
      res.sendStatus(403);
      return;
    }
    if (req.body.action === 'finish') {
      const { lease, state } = z
        .object({ lease: z.string().uuid(), state: z.enum(['sent', 'unknown', 'failed']) })
        .parse(req.body);
      await atomic([
        {
          sql: "UPDATE mall_expiry_alerts SET state=? WHERE lease=? AND state='claimed'",
          params: [state, lease],
        },
      ]);
      res.json({ ok: true });
      return;
    }
    const codes = z.array(code).min(1).max(300).parse(req.body.codes);
    const now = Date.now();
    const iso = (days: number) => new Date(now + days * 86400000).toISOString();
    const rows = await query(
      `SELECT l.*,CASE WHEN l.expiresAt<=? THEN 1 WHEN l.expiresAt<=? THEN 7 ELSE 30 END AS daysLeft FROM mall_lots l WHERE l.remaining>0 AND l.expiresAt>? AND l.expiresAt<=? AND l.customerCode IN (${codes.map(() => '?').join(',')}) ORDER BY l.expiresAt`,
      [iso(1), iso(7), iso(0), iso(30), ...codes],
    );
    const alerts = [];
    for (const r of rows) {
      const lease = randomUUID();
      const changed = await execute(
        `${insertIgnore()} INTO mall_expiry_alerts(lotRef,daysLeft,lease,state,createdAt) VALUES(?,?,?,'claimed',?)`,
        [r.sourceRef, r.daysLeft, lease, iso(0)],
      );
      if (changed)
        alerts.push({
          customerCode: r.customerCode,
          points: Number(r.remaining) / scale,
          days: r.daysLeft,
          expiresAt: r.expiresAt,
          lease,
        });
      if (alerts.length === 10) break;
    }
    res.json({ alerts });
  });
  app.get('/api/admin/award-review', requireAdmin, async (_req, res) => {
    const rows = await query('SELECT * FROM mall_awards ORDER BY updatedAt DESC');
    res.json({
      start: process.env.MALL_GR_START || null,
      enabled: process.env.MALL_U9_CREDIT_ENABLED === 'true',
      items: rows.map((r) => ({
        ...JSON.parse(r.sourceData),
        phase: r.phase,
        revision: r.revision,
        estimated: r.estimated == null ? null : Number(r.estimated) / scale,
        review: r.reviewData ? JSON.parse(r.reviewData) : null,
      })),
    });
  });
  app.post('/api/admin/award-import', requireAdmin, async (req, res) => {
    if (!isErpBridge(req)) {
      res.sendStatus(403);
      return;
    }
    if (req.body?.action === 'invalidate') {
      const { orders } = z.object({ orders: z.array(code).min(1).max(100) }).parse(req.body);
      const released: string[] = [];
      for (const order of orders) {
        const [old] = await query('SELECT * FROM mall_awards WHERE orderNo=?', [order]);
        if (!old || old.phase === 'blocked') continue;
        if (old.phase === 'released') {
          released.push(order);
          continue;
        }
        const snapshot = JSON.parse(old.sourceData);
        snapshot.warning = '最新用友单不符合条件，以下为旧快照，请核对原单';
        const changed = await execute(
          "UPDATE mall_awards SET phase='blocked',sourceData=?,estimated=NULL,revision=?,updatedAt=? WHERE orderNo=? AND revision=? AND phase='pending'",
          [JSON.stringify(snapshot), randomUUID(), new Date().toISOString(), order, old.revision],
        );
        if (!changed) {
          res.sendStatus(409);
          return;
        }
      }
      res.json({ released });
      return;
    }
    const data = source.parse(req.body);
    const ref = 'U9:' + data.order;
    const [old] = await query('SELECT * FROM mall_awards WHERE orderNo=?', [data.order]);
    const json = JSON.stringify(data);
    if (old?.sourceData === json) {
      res.json({ ref, duplicate: true });
      return;
    }
    if (
      old?.phase === 'released' ||
      (await query('SELECT sourceRef FROM mall_ledger WHERE sourceRef=?', [ref])).length
    ) {
      res.status(409).json({ message: '已入账订单变化，需核查' });
      return;
    }
    let estimated = null;
    if (data.freight !== null && !data.warning) {
      try {
        estimated = calculate(data.date, data.original, data.freight).units;
      } catch {
        res.sendStatus(422);
        return;
      }
    }
    const args = [
      data.customer,
      json,
      randomUUID(),
      data.warning ? 'blocked' : 'pending',
      estimated,
      new Date().toISOString(),
      data.order,
    ];
    try {
      await atomic([
        old
          ? {
              sql: 'UPDATE mall_awards SET customerCode=?,sourceData=?,revision=?,phase=?,estimated=?,updatedAt=? WHERE orderNo=? AND revision=?',
              params: [...args, old.revision],
              required: true,
            }
          : {
              sql: 'INSERT INTO mall_awards(customerCode,sourceData,revision,phase,estimated,updatedAt,orderNo) VALUES(?,?,?,?,?,?,?)',
              params: args,
            },
      ]);
      res.status(201).json({ ref });
    } catch (e) {
      if (e instanceof BalanceError || /unique|duplicate/i.test(String(e))) res.sendStatus(409);
      else throw e;
    }
  });
  app.post('/api/admin/award-review', requireAdmin, async (req, res) => {
    if (!isErpBridge(req)) {
      res.sendStatus(403);
      return;
    }
    const data = z
      .object({
        order: code,
        revision: z.string().uuid(),
        freight: money,
        settled: z.literal(true),
        note: z.string().trim().min(1).max(160),
      })
      .parse(req.body);
    const [r] = await query('SELECT * FROM mall_awards WHERE orderNo=?', [data.order]);
    if (!r || r.revision !== data.revision || r.phase !== 'pending') {
      res.status(409).json({ message: '状态已变更，请刷新核查' });
      return;
    }
    const s = source.parse(JSON.parse(r.sourceData));
    const start = z.string().date().safeParse(process.env.MALL_GR_START);
    const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    if (
      !start.success ||
      s.date < start.data ||
      s.date > today ||
      process.env.MALL_U9_CREDIT_ENABLED !== 'true'
    ) {
      res.status(403).json({ message: '活动起始日或发分开关未确认，或订单不在活动期' });
      return;
    }
    if (
      !(
        await query('SELECT id FROM h5_accounts WHERE customerCode=? AND enabled=1 LIMIT 1', [
          s.customer,
        ])
      ).length
    ) {
      res.status(422).json({ message: '未绑定有效商城账号' });
      return;
    }
    const operator = requestOperator(req),
      at = new Date().toISOString();
    try {
      const { net, units, divisor } = calculate(s.date, s.original, data.freight);
      const review = { ...data, net, operator, at, divisor };
      await atomic([
        {
          sql: "UPDATE mall_awards SET phase='released',reviewData=?,estimated=?,updatedAt=?,revision=? WHERE orderNo=? AND revision=? AND phase='pending'",
          params: [JSON.stringify(review), units, at, randomUUID(), s.order, data.revision],
          required: true,
        },
        ...(await posting(
          s.customer,
          'U9:' + s.order,
          units,
          `${s.date} ${s.currency} (${s.original} - ${data.freight}) × 6.5 ÷ ${divisor}`,
          operator,
        )),
      ]);
      res.json({ points: units / scale });
    } catch (e) {
      if (e instanceof BalanceError || /unique|duplicate/i.test(String(e)))
        res.status(409).json({ message: '金额不正确、已入账或数据变化，请刷新核对' });
      else throw e;
    }
  });
  app.get('/api/admin/point-controls', requireAdmin, async (req, res) => {
    const customer = code.parse(req.query.customer);
    await expire(customer);
    res.json({
      lots: await query('SELECT * FROM mall_lots WHERE customerCode=? ORDER BY expiresAt', [
        customer,
      ]),
      logs: await query(
        'SELECT * FROM mall_control_log WHERE customerCode=? ORDER BY createdAt DESC',
        [customer],
      ),
    });
  });
  app.post('/api/admin/point-controls', requireAdmin, async (req, res) => {
    if (!isErpBridge(req)) {
      res.sendStatus(403);
      return;
    }
    const { customer, frozen, reason } = z
      .object({ customer: code, frozen: z.boolean(), reason: z.string().trim().min(1).max(200) })
      .parse(req.body);
    await ensureControl(customer);
    try {
      await atomic([
        {
          sql: 'UPDATE mall_controls SET frozen=? WHERE customerCode=? AND frozen<>?',
          params: [Number(frozen), customer, Number(frozen)],
          required: true,
        },
        {
          sql: 'INSERT INTO mall_control_log VALUES(?,?,?,?,?,?)',
          params: [
            randomUUID(),
            customer,
            frozen ? '冻结' : '解冻',
            reason,
            requestOperator(req),
            new Date().toISOString(),
          ],
        },
      ]);
      res.json({ ok: true });
    } catch (e) {
      if (e instanceof BalanceError) res.sendStatus(409);
      else throw e;
    }
  });
}
