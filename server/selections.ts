import { mountLedger, redemptionEnabled } from './points.js';
import { redemption, ensureControl } from './lots.js';
import { atomic, BalanceError } from './database.js';
import { mountOrderNotices } from './order-notices.js';
import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { query } from './database.js';
import { getViewer, requireViewer } from './viewer-auth.js';
import { requireAdmin, requestOperator } from './auth.js';
import { catalog as getCatalog, price, prices, mountManagement, state } from './mall-management.js';
import { productCards } from './product-cards.js';

const submission = z.object({
  cash: z.boolean().default(false),
  expectedCash: z.record(z.string(), z.number().int().nonnegative().nullable()).optional(),
  confirmRedemption: z.boolean().optional(),
  expectedPoints: z.record(z.string(), price).optional(),
  requestId: z.string().uuid(),
  items: z
    .array(
      z.object({ model: z.string().min(1).max(100), quantity: z.number().int().min(1).max(99999) }),
    )
    .min(1)
    .max(300),
});
export function mountSelections(app: Express) {
  mountOrderNotices(app);
  mountLedger(app);
  mountManagement(app);
  app.get('/api/catalog/mall-points', requireViewer, async (_req, res) => {
    res.json(await prices());
  });
  app.get('/api/admin/mall-points', requireAdmin, async (_req, res) => {
    res.json(await prices());
  });
  app.patch('/api/admin/mall-points', requireAdmin, async (req, res) => {
    const { model, points } = z.object({ model: z.string(), points: price }).parse(req.body);
    if (!(await getCatalog()).has(model)) {
      res.status(404).json({ message: '物料不存在' });
      return;
    }
    await atomic([
      {
        sql: 'REPLACE INTO mall_point_prices (model,points,updatedBy,updatedAt) VALUES (?,?,?,?)',
        params: [
          model,
          typeof points === 'number' ? points : null,
          requestOperator(req),
          new Date().toISOString(),
        ],
      },
      { sql: 'UPDATE mall_products SET revision=? WHERE model=?', params: [randomUUID(), model] },
    ]);
    res.json(await prices());
  });
  app.post('/api/selections', async (req, res) => {
    const user = await getViewer(req);
    if (!user) {
      res.status(401).json({ message: '请先登录' });
      return;
    }
    const { requestId, items, expectedPoints, confirmRedemption, cash, expectedCash } =
      submission.parse(req.body);
    if (new Set(items.map((i) => i.model)).size !== items.length) {
      res.status(400).json({ message: '型号重复' });
      return;
    }
    const payload = JSON.stringify(cash ? { items, cash } : items);
    const previous = async () =>
      (
        await query('SELECT number,payload FROM h5_selections WHERE accountId=? AND requestId=?', [
          user.id,
          requestId,
        ])
      )[0];
    const replay = (row: { number: string; payload: string }) => {
      if (row.payload !== payload) res.status(409).json({ message: '提交编号已使用' });
      else res.json({ number: row.number });
    };
    const prior = await previous();
    if (prior) {
      replay({ number: prior.number, payload: prior.payload });
      return;
    }
    const catalog = await getCatalog();
    const products = new Map(
      [...catalog].filter(([, m]) => m.published).map(([key, m]) => [key, [m.category]]),
    );
    // Older clients may still submit a published media model.
    if (items.some((i) => !catalog.has(i.model)))
      for (const p of (await productCards()).items)
        if (!catalog.has(p.model)) products.set(p.model, p.series);
    if (items.some((i) => !products.has(i.model))) {
      res.status(422).json({ message: '产品已变更，请刷新后重试' });
      return;
    }
    const currentPrices = Object.fromEntries([...catalog].map(([key, m]) => [key, m.points]));
    if (
      !cash &&
      expectedPoints &&
      items.some((i) => catalog.has(i.model) && expectedPoints[i.model] !== currentPrices[i.model])
    ) {
      res.status(422).json({ message: '兑换点数已变更，请确认后重新提交' });
      return;
    }
    const redeem = redemptionEnabled() && !cash;
    if (confirmRedemption && !redeem) {
      res.status(422).json({ message: '兑换方式已变化，请刷新确认' });
      return;
    }
    if (
      cash &&
      (process.env.MALL_CASH_ENABLED !== 'true' ||
        confirmRedemption ||
        !expectedCash ||
        items.some(
          (i) =>
            catalog.get(i.model)?.cashCents === undefined ||
            expectedCash[i.model] !== catalog.get(i.model)?.cashCents,
        ))
    ) {
      res.status(422).json({ message: '采购方式或报价已变更，请刷新' });
      return;
    }
    if ((cash || redeem) && items.some((i) => catalog.get(i.model)?.stock == null)) {
      res.status(422).json({ message: '库存未核实，请联系业务员' });
      return;
    }
    const lines = items.map((i) => {
      const m = catalog.get(i.model);
      return {
        ...i,
        series: products.get(i.model),
        ...(m && {
          name: m.name,
          en: m.en,
          spec: m.spec,
          support: m.support,
          referencePoints: currentPrices[m.model],
          unit: m.unit,
          points: cash ? undefined : currentPrices[m.model],
          reserved: cash || redeem,
          ...(cash ? { cashCents: m.cashCents, discount: m.discount } : {}),
          cny: m.cny,
          usd: m.usd,
        }),
      };
    });
    const now = new Date().toISOString();
    const number =
      'H5-' + now.slice(0, 10).replaceAll('-', '') + '-' + randomUUID().slice(0, 8).toUpperCase();

    const totalPoints = lines.reduce(
      (sum, l) => sum + (typeof l.points === 'number' ? l.points * l.quantity : 0),
      0,
    );
    if (
      redeem &&
      (!confirmRedemption ||
        !user.customerCode ||
        !expectedPoints ||
        lines.some((l) => typeof l.points !== 'number'))
    ) {
      res.status(422).json({ message: '兑换需绑定客户并确认固定点数，定制商品请联系业务员' });
      return;
    }
    try {
      if (redeem) await ensureControl(user.customerCode);
      await atomic([
        {
          sql: `INSERT INTO h5_selections (number,accountId,requestId,username,displayName,createdAt,total,payload,selectionItems,customerCode,noticeState,redeemed,purchaseMode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          params: [
            number,
            user.id,
            requestId,
            user.username,
            user.displayName || '',
            now,
            items.reduce((sum, i) => sum + i.quantity, 0),
            payload,
            JSON.stringify(lines),
            user.customerCode || null,
            'pending',
            redeem ? totalPoints : null,
            cash ? 'cash' : redeem ? 'points' : 'selection',
          ],
        },
        ...(cash || redeem
          ? [...items]
              .sort((a, b) => a.model.localeCompare(b.model))
              .map((i) => ({
                sql: 'UPDATE mall_stock SET units=units-? WHERE model=? AND units>=?',
                params: [i.quantity, i.model, i.quantity],
                required: true,
              }))
          : []),
        ...(redeem ? await redemption(user.customerCode, number, totalPoints) : []),
      ]);
    } catch (e) {
      const existing = await previous();
      if (!existing && e instanceof BalanceError) {
        res.status(409).json({ message: '库存或可用积分不足，或账户已冻结' });
        return;
      }
      if (!existing) throw e;
      replay({ number: existing.number, payload: existing.payload });
      return;
    }
    res.status(201).json({ number });
  });
  app.get('/api/admin/selections', requireAdmin, async (req, res) => {
    const page = z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);
    const q = z.string().trim().max(100).default('').parse(req.query.q);
    const view = z.enum(['users', 'orders', 'history']).default('orders').parse(req.query.view);
    const account = z.string().min(1).max(64).optional().parse(req.query.accountId);
    const match = q
      ? ` WHERE INSTR(LOWER(number),LOWER(?))>0 OR INSTR(LOWER(username),LOWER(?))>0 OR INSTR(LOWER(displayName),LOWER(?))>0 OR INSTR(LOWER(selectionItems),LOWER(?))>0`
      : '';
    const args = q ? [q, q, q, q] : [];
    // Match accounts first so a model or order search never hides the rest of a customer's history.
    const matchingAccounts = q
      ? ' WHERE accountId IN (SELECT accountId FROM h5_selections' + match + ')'
      : '';
    if (view === 'users') {
      const [count] = await query(
        'SELECT COUNT(DISTINCT accountId) AS total FROM h5_selections' + matchingAccounts,
        args,
      );
      const items = await query(
        `SELECT s.accountId, s.username, s.displayName, s.createdAt, g.orders, g.total
        FROM (SELECT accountId, COUNT(*) AS orders, SUM(total) AS total FROM h5_selections${matchingAccounts} GROUP BY accountId) g
        JOIN h5_selections s ON s.accountId=g.accountId AND s.number=(
          SELECT h.number FROM h5_selections h WHERE h.accountId=g.accountId ORDER BY h.createdAt DESC, h.number DESC LIMIT 1)
        ORDER BY s.createdAt DESC, s.number DESC LIMIT 20 OFFSET ?`,
        [...args, (page - 1) * 20],
      );
      res.json({
        view,
        total: Number(count.total),
        items: items.map((row) => ({
          ...row,
          total: Number(row.total),
          orders: Number(row.orders),
        })),
      });
      return;
    }
    let where = account ? ' WHERE accountId=?' : view === 'history' ? matchingAccounts : match;
    const params = account ? [account] : args;
    if (view === 'orders' && req.query.status) {
      where = where ? ' WHERE (' + where.slice(7) + ') AND status=?' : ' WHERE status=?';
      params.push(state.parse(req.query.status));
    }
    const [count] = await query('SELECT COUNT(*) AS total FROM h5_selections' + where, params);
    const rows = await query(
      'SELECT accountId,number,username,displayName,createdAt,total,selectionItems,customerCode,noticeState,salesName,redeemed,purchaseMode,status,cancelReason,refunded,updatedBy,statusTime FROM h5_selections' +
        where +
        ' ORDER BY createdAt DESC,number DESC LIMIT 20 OFFSET ?',
      [...params, (page - 1) * 20],
    );
    res.json({
      view,
      total: Number(count.total),
      items: rows.map(({ selectionItems, ...row }) => ({
        ...row,
        lines: JSON.parse(selectionItems),
      })),
    });
  });
}
