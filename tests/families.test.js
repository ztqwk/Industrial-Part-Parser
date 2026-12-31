import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, rules, brands, kinds } from '../src/index.js';

test('every family has a unique identifier and a known brand and category', () => {
  assert.equal(new Set(rules.map(r => r.id)).size, rules.length);
  assert.equal(new Set(rules.map(r => r.brand)).size, brands.length);
  for (const r of rules) assert.ok(kinds[r.kind] && brands.some(b => b[0] === r.brand), r.id);
});

for (const { example, brand, id, kind } of rules) {
  test(id + ' parses the complete order code with an independent quantity', () => {
    for (const part of [example, example.toLowerCase()]) {
      const { items } = parse(part + ' 2pcs');
      assert.deepEqual(
        items.map(i => [i.model, i.brand, i.kind, i.qty, i.unit, i.issues]),
        [[example, brand, kind, 2, 'pcs', []]]
      );
    }
  });
}
test('a fabricated extension is not silently truncated to a known model', () => {
  const { items } = parse('6ES7214-1AG40-0XB0-NOTREAL 4 pcs');
  assert.deepEqual(
    items.map(i => [i.model, i.issues]),
    [['6ES7214-1AG40-0XB0-NOTREAL', ['unmatched']]]
  );
});
