import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isErpBridge } from './auth.js';
import { execute, query } from './database.js';

// Internal only: not in the browser-facing ERP proxy allowlist.
export function mountOrderNotices(app: Express) {
  app.post('/api/admin/order-notices', async (req, res) => {
    if (!isErpBridge(req)) {
      res.sendStatus(403);
      return;
    }
    const body = z
      .discriminatedUnion('action', [
        z.object({
          action: z.literal('claim'),
          since: z.string().datetime(),
          codes: z.array(z.string().min(1).max(80)).min(1).max(400),
        }),
        z.object({
          action: z.literal('finish'),
          lease: z.string().uuid(),
          salesName: z.string().trim().min(1).max(80),
          result: z.enum(['sent', 'retry', 'unknown', 'failed']),
        }),
      ])
      .parse(req.body);
    const now = new Date().toISOString();
    if (body.action === 'finish') {
      const changed = await execute(
        `UPDATE h5_selections SET salesName=?,noticeState=CASE WHEN ?='retry' AND noticeAttempts>=3 THEN 'failed' ELSE ? END,noticeAfter=?,noticeLease=NULL WHERE noticeState='sending' AND noticeLease=?`,
        [
          body.salesName,
          body.result,
          body.result,
          new Date(Date.now() + 120000).toISOString(),
          body.lease,
        ],
      );
      res.status(changed ? 200 : 409).json({ ok: !!changed });
      return;
    }
    // A lost acknowledgement is ambiguous. Never resend blindly.
    await execute(
      "UPDATE h5_selections SET noticeState='unknown' WHERE noticeState='sending' AND noticeAfter<?",
      [now],
    );
    const [row] = await query(
      `SELECT number,purchaseMode,customerCode,createdAt,selectionItems,total FROM h5_selections WHERE status<>'cancelled' AND customerCode IN (${body.codes.map(() => '?').join(',')}) AND createdAt>=? AND (noticeState='pending' OR (noticeState='retry' AND noticeAfter<=?)) ORDER BY createdAt,number LIMIT 1`,
      [...body.codes, new Date(body.since).toISOString(), now],
    );
    if (!row) {
      res.json({ order: null });
      return;
    }
    const lease = randomUUID();
    const changed = await execute(
      `UPDATE h5_selections SET noticeState='sending',noticeLease=?,noticeAttempts=noticeAttempts+1,noticeAfter=? WHERE status<>'cancelled' AND number=? AND (noticeState='pending' OR (noticeState='retry' AND noticeAfter<=?))`,
      [lease, new Date(Date.now() + 180000).toISOString(), row.number, now],
    );
    const { selectionItems, ...order } = row;
    res.json({ order: changed ? { ...order, lease, lines: JSON.parse(selectionItems) } : null });
  });
}
