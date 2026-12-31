import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, summarize } from '../src/index.js';
import { report } from '../src/report.js';
import { writeWorkbook } from '../src/xlsx.js';
import { openZip } from '../src/archive.js';

test('a 10,000-line group fits in Excel, with the full item log kept separately', async () => {
  const result = parse('LC1D09M7 2 pcs\n'.repeat(10000));
  const data = report(result, { lang: 'en' });
  assert.equal(data.summary.rows[1][3], 20000);
  assert.equal(data.summary.rows[1][6], '1–10000');
  assert.equal(data.detail.rows.length, 10001);
  const out = writeWorkbook(Object.values(data));
  const reopened = openZip(await out.arrayBuffer());
  const sheet = await reopened.read('xl/worksheets/sheet2.xml');
  assert.match(sheet, /r="H10001"[^>]*>.*>10000<\/t>/);
});

test('a price per piece cannot be a second product code or amount', () => {
  const r = parse('6ES7214-1AG40-0XB0 x 2 pcs @ $155/pc shipping + 4 days');
  assert.deepEqual(
    r.items.map(i => [i.model, i.qty, i.issues]),
    [['6ES7214-1AG40-0XB0', 2, []]]
  );
});

test('a list of codes sharing one amount is not a single compound code', () => {
  const result = parse('6ES7214-1AG40-0XB0+FX5U-32MR/ES 2 pcs');
  assert.deepEqual(
    result.items.map(i => i.model),
    ['6ES7214-1AG40-0XB0', 'FX5U-32MR/ES']
  );
  assert.deepEqual(summarize(result.items), []);
  assert.deepEqual(
    parse('ACS355-03E-04A1-4+J400 2pcs').items.map(i => i.model),
    ['ACS355-03E-04A1-4+J400']
  );
});

test('alternative parts and two missing quantities never become a combined order', () => {
  for (const value of ['LC1D09M7 or MADLN15SG 4 pcs', 'LC1D09M7 / MADLN15SG', 'LC1D09M7+MADLN15SG']) {
    const result = parse(value);
    assert.equal(result.items.length, 2);
    assert.deepEqual(summarize(result.items), []);
  }
});

test('a formula-like payload in a model cell does not get evaluated or auto-grouped', () => {
  const out = parse('Model,Qty\n"=1+1",5\n"=HYPERLINK(""https://example.invalid"",""EL1008"")",8');
  assert.deepEqual(summarize(out.items), []);
});
