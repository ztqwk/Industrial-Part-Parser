import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, summarize, readDelimited, makeCatalog } from '../src/index.js';

const values = (input, options) =>
  parse(input, options).items.map(i => [i.model, i.qty, i.unit, i.issues]);

test('a four-digit quantity or price following a manufacturer is not a part number', () => {
  for (const [line, amount, unit] of [
    ['AB 1756-IB16 2000 pcs', 2000, 'pcs'],
    ['AB 1756-IB16 Qty 1000', 1000, ''],
    ['AB 1756-IB16 3 pcs @ USD 1000', 3, 'pcs'],
    ['AB 1756-IB16, 2,500 pcs', 2500, 'pcs'],
    ['AB 1756-IB16 2026-12-21 4 pcs', 4, 'pcs'],
  ])
    assert.deepEqual(values(line), [['1756-IB16', amount, unit, []]], line);
});

test('numeric order codes can still be supplied explicitly', () => {
  const catalog = makeCatalog(readDelimited('Model,Brand\n00040123,Example'));
  assert.deepEqual(values('P/N: 00040123 x 5'), [['00040123', 5, '', ['unmatched']]]);
  assert.deepEqual(values('MPN,Qty\n00040123,1500'), [['00040123', 1500, '', ['unmatched']]]);
  assert.deepEqual(values('00040123 1000 pcs', { catalog }), [['00040123', 1000, 'pcs', []]]);
});

test('quantities written right next to a quantity label stay with the correct part', () => {
  assert.deepEqual(values('Qty.2pcs 6ES7214-1AG40-0XB0 / Qty.3pcs EL1008'), [
    ['6ES7214-1AG40-0XB0', 2, 'pcs', []],
    ['EL1008', 3, 'pcs', []],
  ]);
  assert.deepEqual(values('LC1D09M7 qty15pcs'), [['LC1D09M7', 15, 'pcs', []]]);
});

test('explicit alternatives stay out of the total even if both have quantities', () => {
  for (const input of ['EL1008 2 pcs OR MADLN15SG 3 pcs', 'EL1008 2件或者 MADLN15SG 3件']) {
    const { items } = parse(input);
    assert.deepEqual(
      items.map(i => i.qty),
      [2, 3]
    );
    assert.ok(items.every(i => i.issues.includes('alternative')));
    assert.deepEqual(summarize(items), []);
  }
  assert.equal(summarize(parse('EL1008 2pcs and MADLN15SG 3pcs').items).length, 2);
});

test('quantity headers can carry Chinese and English units', () => {
  for (const [label, unit] of [
    ['数量（件）', 'pcs'],
    ['Qty [pcs]', 'pcs'],
    ['数量/套', 'set'],
    ['Quantity (pairs)', 'pair'],
    ['采购数量(箱)', 'box'],
  ]) {
    assert.deepEqual(values('Model,' + label + '\nEL1008,3'), [['EL1008', 3, unit, []]], label);
  }
  assert.deepEqual(values('Model,Qty,Unit\nEL1008,3,'), [['EL1008', 3, '', []]]);
});

test('unit conflicts between a heading and row values require review', () => {
  for (const input of ['Model,Qty(pcs),Unit\nEL1008,3,套', '型号,数量(台)\nEL1008,2套']) {
    const { items } = parse(input);
    assert.ok(items[0].issues.includes('unitConflict'));
    assert.deepEqual(summarize(items), []);
  }
});

test('common forms of relay coil voltage stay attached to the model', () => {
  for (const text of ['MY2N-GS DC 24V 4pcs', 'MY2N-GS 24VDC 4pcs', 'MY2N-GS DC24V 4pcs']) {
    assert.deepEqual(values(text), [['MY2N-GS DC24V', 4, 'pcs', []]]);
  }
  assert.deepEqual(values('MY2N-GS 24V 4pcs'), [['MY2N-GS', 4, 'pcs', ['coil']]]);
});
