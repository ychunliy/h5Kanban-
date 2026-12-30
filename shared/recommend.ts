import type { Material } from './mall';

// Policy bundle A: 5 countertop displays, 5 floor displays and 2 demo kits.
const core = [
  ['P0000001', 5],
  ['P0000002', 5],
  ['P0000003', 2],
] as const;
export function allowance(item: Material, cart: ReadonlyMap<string, number>, redeem: boolean) {
  const stock = item.stock ?? (redeem ? 0 : 99999);
  return Math.max(0, Math.min(99999, stock) - (cart.get(item.model) ?? 0));
}
export function recommend(
  items: Material[],
  cart: ReadonlyMap<string, number>,
  budget: number,
  redeem: boolean,
) {
  const result = new Map<string, number>();
  let left = Math.floor(budget);
  if (!Number.isSafeInteger(left) || left <= 0) return result;
  const eligible = items.filter(
    (m): m is Material & { points: number } =>
      typeof m.points === 'number' &&
      Number.isSafeInteger(m.points) &&
      m.points > 0 &&
      allowance(m, cart, redeem) > 0,
  );
  const cap = (m: Material) => allowance(m, cart, redeem) - (result.get(m.model) ?? 0);
  function take(m: (typeof eligible)[number], qty: number) {
    const n = Math.min(qty, cap(m), Math.floor(left / m.points));
    if (n > 0) {
      result.set(m.model, (result.get(m.model) ?? 0) + n);
      left -= n * m.points;
    }
  }
  const priority = core.map(([id, weight]) => ({
    m: eligible.find((x) => x.model === id),
    weight,
  }));
  const target = priority.reduce((sum, { m, weight }) => sum + (m?.points ?? 0) * weight, 0);
  // Give each affordable core SKU one slot before adding repeats.
  for (const { m } of priority) if (m) take(m, 1);
  for (const { m, weight } of priority)
    if (m) take(m, Math.max(0, Math.floor((budget * weight) / target) - 1));
  const extras = eligible.filter((m) => !core.some(([id]) => id === m.model));
  const strap = extras.find((m) => m.model === 'P0000032');
  if (strap && left % strap.points === 0 && left / strap.points <= cap(strap))
    take(strap, left / strap.points);
  // Bound the search independently of large customer balances. Prefer earlier catalog rows.
  const pool = [...extras, ...eligible.filter((m) => !extras.includes(m))];
  for (const m of pool) if (left > 10000) take(m, Math.floor((left - 10000) / m.points));
  const from = new Map<number, { item: (typeof eligible)[number]; count: number }>();
  for (const m of pool) {
    let max = Math.min(cap(m), Math.floor(left / m.points));
    for (let block = 1; max > 0; block *= 2) {
      const count = Math.min(block, max),
        cost = count * m.points;
      max -= count;
      for (let i = left; i >= cost; i--)
        if (!from.has(i) && (i === cost || from.has(i - cost))) from.set(i, { item: m, count });
    }
    if (from.has(left)) break;
  }
  let sum = left;
  while (sum > 0 && !from.has(sum)) sum--;
  while (sum > 0) {
    const { item, count } = from.get(sum)!;
    take(item, count);
    sum -= item.points * count;
  }
  return result;
}
