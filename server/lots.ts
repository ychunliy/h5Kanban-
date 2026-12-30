import { randomUUID } from 'node:crypto';
import { atomic, BalanceError, insertIgnore, query, type Statement } from './database.js';
export const scale = 1000000;
export function anniversary(iso: string) {
  const d = new Date(new Date(iso).getTime() + 28800000);
  const month = d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  if (d.getUTCMonth() !== month) d.setUTCDate(0);
  return new Date(d.getTime() - 28800000).toISOString();
}
export function entry(
  customer: string,
  ref: string,
  delta: number,
  reason: string,
  operator: string,
  now: string,
): Statement[] {
  if (!Number.isSafeInteger(delta) || !delta) throw new BalanceError();
  return [
    {
      sql: 'INSERT INTO mall_ledger(sourceRef,customerCode,delta,reason,operatorName,createdAt) VALUES(?,?,?,?,?,?)',
      params: [ref, customer, delta, reason, operator, now],
    },
    {
      sql: `${insertIgnore()} INTO mall_balances(customerCode,balance) VALUES (?,0)`,
      params: [customer],
    },
    {
      sql: `UPDATE mall_balances SET balance=balance+? WHERE customerCode=? AND balance BETWEEN ? AND ?`,
      params: [delta, customer, Math.max(0, -delta), Number.MAX_SAFE_INTEGER - Math.max(0, delta)],
      required: true,
    },
  ];
}
export async function expire(customer?: string, now = new Date().toISOString()) {
  const due = await query(
    'SELECT * FROM mall_lots WHERE remaining>0 AND expiresAt<=?' +
      (customer ? ' AND customerCode=?' : ''),
    customer ? [now, customer] : [now],
  );
  for (const lot of due) {
    try {
      await atomic([
        {
          sql: 'UPDATE mall_lots SET remaining=0 WHERE sourceRef=? AND remaining=?',
          params: [lot.sourceRef, Number(lot.remaining)],
          required: true,
        },
        ...entry(
          lot.customerCode,
          'EXP:' + randomUUID(),
          -Number(lot.remaining),
          '到期清零：' + lot.sourceRef,
          '系统',
          now,
        ),
      ]);
    } catch (e) {
      if (!(e instanceof BalanceError)) throw e;
    }
  }
}
export async function posting(
  customer: string,
  ref: string,
  delta: number,
  reason: string,
  operator: string,
): Promise<Statement[]> {
  const now = new Date().toISOString();
  const steps = entry(customer, ref, delta, reason, operator, now);
  if (ref.startsWith('REFUND:')) {
    const parts = await query(
      'SELECT a.*,l.expiresAt FROM mall_allocations a JOIN mall_lots l ON a.lotRef=l.sourceRef WHERE a.debitRef=? AND l.customerCode=?',
      [ref.slice(7), customer],
    );
    if (parts.reduce((n, r) => n + Number(r.amount), 0) !== delta) throw new BalanceError();
    for (const p of parts) {
      if (p.expiresAt <= now)
        steps.push(
          ...entry(
            customer,
            'EXP:' + randomUUID(),
            -Number(p.amount),
            '退回原批次已过期：' + p.lotRef,
            '系统',
            now,
          ),
        );
      else
        steps.push({
          sql: 'UPDATE mall_lots SET remaining=remaining+? WHERE sourceRef=? AND remaining+?<=initialAmount',
          params: [Number(p.amount), p.lotRef, Number(p.amount)],
          required: true,
        });
    }
  } else if (delta > 0) {
    steps.push({
      sql: 'INSERT INTO mall_lots(sourceRef,customerCode,initialAmount,remaining,unlockedAt,expiresAt) VALUES(?,?,?,?,?,?)',
      params: [ref, customer, delta, delta, now, anniversary(now)],
    });
  } else {
    let needed = -delta;
    const lots = await query(
      'SELECT * FROM mall_lots WHERE customerCode=? AND remaining>0 AND expiresAt>? ORDER BY expiresAt,sourceRef',
      [customer, now],
    );
    for (const lot of lots) {
      const amount = Math.min(needed, Number(lot.remaining));
      steps.push(
        {
          sql: 'UPDATE mall_lots SET remaining=remaining-? WHERE sourceRef=? AND remaining>=?',
          params: [amount, lot.sourceRef, amount],
          required: true,
        },
        {
          sql: 'INSERT INTO mall_allocations(debitRef,lotRef,amount) VALUES(?,?,?)',
          params: [ref, lot.sourceRef, amount],
        },
      );
      needed -= amount;
      if (!needed) break;
    }
    if (needed) throw new BalanceError();
  }
  return steps;
}
export async function redemption(customer: string, number: string, total: number) {
  return [
    {
      sql: 'UPDATE mall_controls SET guardVersion=guardVersion+1 WHERE customerCode=? AND frozen=0',
      params: [customer],
      required: true,
    },
    ...(total ? await posting(customer, number, -total * scale, '商城兑换', '商城') : []),
  ];
}
export async function ensureControl(customer: string) {
  await atomic([
    {
      sql: `${insertIgnore()} INTO mall_controls(customerCode,frozen,guardVersion) VALUES(?,0,0)`,
      params: [customer],
    },
  ]);
}
export async function summary(customer: string) {
  const now = new Date().toISOString();
  const soon = new Date(Date.now() + 30 * 86400000).toISOString();
  const [r] = await query(
    `SELECT SUM(remaining) AS total,SUM(CASE WHEN expiresAt<=? THEN remaining ELSE 0 END) AS soon,MIN(expiresAt) AS nextExpiry FROM mall_lots WHERE customerCode=? AND remaining>0 AND expiresAt>?`,
    [soon, customer, now],
  );
  const [c] = await query('SELECT frozen FROM mall_controls WHERE customerCode=?', [customer]);
  const frozen = !!Number(c?.frozen);
  const total = Number(r?.total || 0) / scale;
  const [p] = await query(
    "SELECT SUM(estimated) AS expected FROM mall_awards WHERE customerCode=? AND phase='pending'",
    [customer],
  );
  return {
    frozen,
    balance: frozen ? 0 : total,
    frozenPoints: frozen ? total : 0,
    soon: Number(r?.soon || 0) / scale,
    nextExpiry: r?.nextExpiry,
    pending: Number(p?.expected || 0) / scale,
  };
}
