import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, summarize } from '../src/index.js';

test('AB in a model suffix is not a brand hint', () => {
  const { items } = parse('XYZ-1200-AB 2 pcs');
  assert.equal(items.length, 1);
  assert.equal(items[0].model, 'XYZ-1200-AB');
  assert.equal(items[0].brand, '');
  assert.deepEqual(items[0].issues, ['unmatched']);
  assert.deepEqual(summarize(items), []);
});

test('standalone AB is still a valid brand label', () => {
  const { items } = parse('AB 1756-IB16 4 pcs');
  assert.deepEqual(
    items.map(i => [i.brand, i.qty, i.issues]),
    [['Allen-Bradley', 4, []]]
  );
});

test('brand words embedded in a code do not displace an explicit brand', () => {
  const { items } = parse('松下 XTZ-ABB-555 4 件');
  assert.deepEqual(
    items.map(i => [i.brand, i.issues]),
    [['Panasonic', ['unmatched']]]
  );
});
