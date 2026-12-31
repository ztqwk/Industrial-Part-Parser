import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, summarize } from '../src/index.js';

const fields = s => parse(s).items.map(x => [x.model, x.qty, x.unit, x.issues]);
const plc = '6ES7214-1AG40-0XB0';

test('description and price do not create a second product', () => {
  assert.deepEqual(fields('Siemens S7-1200 CPU 1214C ' + plc + ' 5 pcs'), [[plc, 5, 'pcs', []]]);
  assert.deepEqual(fields(plc + ' - USD350'), [[plc, null, '', ['missingQty']]]);
});
test('spaced dashes can delimit manufacturer, model and quantity', () => {
  assert.deepEqual(fields('MITSUBISHI - FX5U-32MR/ES - 4 PCS'), [['FX5U-32MR/ES', 4, 'pcs', []]]);
});
test('Siemens grouping variants refer to the same order code', () => {
  for (const s of [
    '６ＥＳ７　２１４－１ＡＧ４０－０ＸＢ０',
    '6es72141ag400xb0',
    '6ES7 214 1AG40 0XB0',
    '6ES7 214 - 1AG40 - 0XB0',
    '6ES7214—1AG40–0XB0',
  ]) {
    assert.deepEqual(fields(s + ' × ５ 台'), [[plc, 5, 'pcs', []]], s);
  }
});
test('serials, reference numbers and ratings are not purchase lines', () => {
  for (const s of [
    'S/N:AB012345 2026-12-31 13:00',
    'AC220V 50/60Hz 0.75kW 24VDC',
    'RFQ-20261231 PO-12345',
    '+86 000-0000-0000',
    'abc-123@example.com https://example.org/MADLN15SG',
    '2026/03/04 16:24',
    'OMRON 24VDC 2A IP67',
  ]) {
    assert.deepEqual(fields(s), [], s);
  }
});
test('fractional pieces are flagged while decimal lengths are retained', () => {
  const { items } = parse('LC1D09M7 qty: 1.5 pcs\nLC1D09M7 qty: 1.5米');
  assert.deepEqual(items[0].issues, ['fraction']);
  assert.equal(items[1].qty, 1.5);
  assert.deepEqual(items[1].issues, []);
  assert.equal(summarize(items).length, 1);
});
test('multiple models sharing one total always require review', () => {
  for (const s of ['FX5U-32MR/ES,MR-J4-40A Qty: 7', '7 pcs FX5U-32MR/ES and MR-J4-40A']) {
    const { items } = parse(s);
    assert.equal(items.length, 2);
    assert.ok(items.every(i => i.qty === null && i.issues.includes('ambiguousQty')));
    assert.deepEqual(summarize(items), []);
  }
});
test('unambiguous quantities at either end of individual models', () => {
  for (const s of [
    '2pcs 1756-IB16 / 3pcs 1769-L33ER',
    '1756-IB16：2个，1769-L33ER：3件',
    '1756-IB16 2pcs; 1769-L33ER 3 pcs',
  ]) {
    assert.deepEqual(fields(s), [
      ['1756-IB16', 2, 'pcs', []],
      ['1769-L33ER', 3, 'pcs', []],
    ]);
  }
});
test('quantities are not inferred from voltage, price, or a missing field', () => {
  for (const s of [
    'LC1D09M7 $320.00 220V 50/60Hz',
    'LC1D09M7',
    'LC1D09M7 0pcs',
    'LC1D09M7 3-5 pcs',
    'LC1D09M7 -4 units',
    'LC1D09M7 2 pcs or 4 pcs',
  ]) {
    const { items } = parse(s);
    assert.equal(items.length, 1, s);
    assert.equal(items[0].qty, null, s);
    assert.deepEqual(summarize(items), []);
  }
});
test('part number suffixes stay distinct when grouped', () => {
  const { items } = parse(
    'Omron E2E-X5ME1 2M 4 pcs\nE2E-X5ME1 5M x 2 pcs\nMY2N-GS DC24 15pcs\nMY2N-GS AC220 30pcs\nFR-D720-0.75K 2 pcs'
  );
  const data = summarize(items).map(x => [x.model, x.qty]);
  assert.deepEqual(data, [
    ['E2E-X5ME1 2M', 4],
    ['E2E-X5ME1 5M', 2],
    ['MY2N-GS DC24', 15],
    ['MY2N-GS AC220', 30],
    ['FR-D720-0.75K', 2],
  ]);
});
test('common quantity formats in export RFQs', () => {
  for (const s of [
    'LC1D09M7*2',
    'LC1D09M7 x 2',
    '2xLC1D09M7',
    'LC1D09M7x2',
    '2 × LC1D09M7',
    'LC1D09M7 Q’ty: 2',
    '数量2件 LC1D09M7',
    'LC1D09M7 ×２台',
    'LC1D09M7 qty 2 EA',
  ]) {
    const out = parse(s).items;
    assert.deepEqual(
      out.map(i => [i.qty, i.issues]),
      [[2, []]],
      s
    );
  }
  assert.deepEqual(fields('QTY: 1,200 pcs ' + plc), [[plc, 1200, 'pcs', []]]);
});
