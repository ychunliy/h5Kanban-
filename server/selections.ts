import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { execute, query } from './database.js';
import { getViewer } from './viewer-auth.js';
import { requireAdmin } from './auth.js';
import { materials } from '../shared/mall.js';
import { productCards } from './product-cards.js';

const submission = z.object({
  requestId: z.string().uuid(),
  items: z
    .array(
      z.object({ model: z.string().min(1).max(100), quantity: z.number().int().min(1).max(99999) }),
    )
    .min(1)
    .max(300),
});
export function mountSelections(app: Express) {
  app.post('/api/selections', async (req, res) => {
    const user = await getViewer(req);
    if (!user) {
      res.status(401).json({ message: '请先登录' });
      return;
    }
    const { requestId, items } = submission.parse(req.body);
    if (new Set(items.map((i) => i.model)).size !== items.length) {
      res.status(400).json({ message: '型号重复' });
      return;
    }
    const payload = JSON.stringify(items);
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
    const catalog = new Map(materials.map((m) => [m.model, m]));
    const products = new Map(materials.map((m) => [m.model, [m.category]]));
    // Older clients may still submit a published media model.
    if (items.some((i) => !catalog.has(i.model)))
      for (const p of (await productCards()).items)
        if (!catalog.has(p.model)) products.set(p.model, p.series);
    if (items.some((i) => !products.has(i.model))) {
      res.status(422).json({ message: '产品已变更，请刷新后重试' });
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
          unit: m.unit,
          points: m.points,
          cny: m.cny,
          usd: m.usd,
        }),
      };
    });
    const now = new Date().toISOString();
    const number =
      'H5-' + now.slice(0, 10).replaceAll('-', '') + '-' + randomUUID().slice(0, 8).toUpperCase();
    try {
      await execute(
        `INSERT INTO h5_selections (number,accountId,requestId,username,displayName,createdAt,total,payload,selectionItems) VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          number,
          user.id,
          requestId,
          user.username,
          user.displayName || '',
          now,
          items.reduce((sum, i) => sum + i.quantity, 0),
          payload,
          JSON.stringify(lines),
        ],
      );
    } catch (e) {
      const existing = await previous();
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
    const where = account ? ' WHERE accountId=?' : view === 'history' ? matchingAccounts : match;
    const params = account ? [account] : args;
    const [count] = await query('SELECT COUNT(*) AS total FROM h5_selections' + where, params);
    const rows = await query(
      'SELECT accountId,number,username,displayName,createdAt,total,selectionItems FROM h5_selections' +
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
