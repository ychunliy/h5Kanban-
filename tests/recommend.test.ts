import { test } from 'node:test';
import assert from 'node:assert/strict';
import { materials } from '../shared/mall.js';
import { recommend } from '../shared/recommend.js';
const items = materials.map((m) => ({ ...m, stock: 100 }));
test('6500 points reproduce campaign bundle A', () => {
  assert.deepEqual(
    [...recommend(items, new Map(), 6500, true)],
    [
      ['P0000001', 5],
      ['P0000002', 5],
      ['P0000003', 2],
      ['P0000032', 20],
    ],
  );
});
test('recommendations respect cart, stock, integer budget and quote-only items', () => {
  const cart = new Map([
    ['P0000001', 99],
    ['P0000002', 100],
  ]);
  for (const budget of [0, 2.99, 3, 4, 8, 20, 399, 820, 1820, 6500.5, 1000000]) {
    const result = recommend(items, cart, budget, true);
    let total = 0;
    for (const [model, n] of result) {
      const m = items.find((x) => x.model === model)!;
      assert.equal(typeof m.points, 'number');
      assert.ok(n > 0 && n + (cart.get(model) ?? 0) <= m.stock);
      total += Number(m.points) * n;
    }
    assert.ok(total <= budget);
    if (budget < 3) assert.equal(result.size, 0);
  }
  assert.equal(cart.get('P0000001'), 99);
});
test('selection previews may use unconfigured inventory, not sold out or unstocked redemptions', () => {
  assert.equal(recommend(materials, new Map(), 6500, true).size, 0);
  assert.equal(recommend(materials, new Map(), 1820, false).size, 3);
  assert.equal(recommend([{ ...items[0]!, stock: 0 }], new Map(), 500, false).size, 0);
});
