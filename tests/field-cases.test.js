import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, summarize } from '../src/index.js';
import { jsonReport } from '../src/report.js';

// Separate manually labelled RFQs exercise codes beyond the single examples displayed by the UI.
const requests = [
  ['Please quote Siemens 6ES7 211-1AE40-0XB0 3 pcs', 'Siemens', '6ES7211-1AE40-0XB0', 3],
  ['三菱 FX3U-64MT/ES 数量 8台', 'Mitsubishi Electric', 'FX3U-64MT/ES', 8],
  ['Schneider LC1D18BD 10EA', 'Schneider Electric', 'LC1D18BD', 10],
  ['KEYENCE FS-N12P × 4 pcs', 'Keyence', 'FS-N12P', 4],
  ['Allen Bradley 1756-EN2T 2 pieces', 'Allen-Bradley', '1756-EN2T', 2],
  ['欧姆龙 CP1L-M40DR-A 5个', 'Omron', 'CP1L-M40DR-A', 5],
  ['MBDHT2510 200 V 2pcs', 'Panasonic', 'MBDHT2510', 2],
];
for (const [text, brand, model, qty] of requests) {
  test('field-style line extracts ' + model, () => {
    const { items } = parse(text);
    assert.deepEqual(
      items.map(i => [i.model, i.brand, i.qty, i.unit, i.issues]),
      [[model, brand, qty, 'pcs', []]]
    );
  });
}
test('a contact accidentally pasted into a part column does not become the part', () => {
  const out = parse(
    'Model,Qty\nsomeone@example.invalid,4\nhttps://example.invalid,4\nPlease advise prices,7\n00004567,1'
  );
  assert.deepEqual(
    out.items.map(i => i.model),
    ['00004567']
  );
  assert.equal(out.skipped.length, 3);
  assert.doesNotMatch(JSON.stringify(jsonReport(out)), /example.invalid/);
});
test('model and quantity cells containing formulas or unsafe text must be checked', () => {
  const data = parse('Model,Qty\n"=EL1008",2\n"=SUM(42)",3\n"+LC1D09M7",4');
  assert.deepEqual(summarize(data.items), []);
});
test('hyphenated truncated codes and a brand conflict are not approved matches', () => {
  const out = parse('6ES7214-1AG40-0XB0- 4 pcs\nMitsubishi MADLN15SG 1 set');
  assert.deepEqual(
    out.items.map(i => i.issues),
    [['suffix'], ['brandConflict']]
  );
});
test('do not mistake the price or a length designation for a count', () => {
  const out = parse('EL1008 USD 25.00\nE2E-X5ME1 2M\nE3Z-D61 2M  5 pcs');
  assert.deepEqual(
    out.items.map(i => i.qty),
    [null, null, 5]
  );
});
