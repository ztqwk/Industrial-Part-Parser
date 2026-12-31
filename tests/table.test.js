import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parse,
  parseTable,
  readDelimited,
  detectColumns,
  decodeText,
  makeCatalog,
  summarize,
} from '../src/index.js';
import { report, toCsv, toTsv, jsonReport } from '../src/report.js';

test('local catalog matches numeric and unlisted parts without dropping leading zeroes', () => {
  const catalog = makeCatalog(
    readDelimited(
      'Model,Brand,Category\n00040123,Sample Controls,Adapter\nDEMO-7048-X,Example Works,Terminal'
    )
  );
  const { items } = parse('00040123 4 EA\nDEMO-7048-X 2 pcs', { catalog });
  assert.deepEqual(
    items.map(i => [i.model, i.brand, i.kind, i.method, i.issues]),
    [
      ['00040123', 'Sample Controls', 'Adapter', 'catalog', []],
      ['DEMO-7048-X', 'Example Works', 'Terminal', 'catalog', []],
    ]
  );
});
test('catalog conflicts are visible and duplicate keys are rejected', () => {
  const catalog = makeCatalog(readDelimited('品牌,型号\nTest,LC1D09M7'));
  const { items } = parse('LC1D09M7 2pcs', { catalog });
  assert.deepEqual(items[0].issues, ['catalogConflict']);
  assert.deepEqual(summarize(items), []);
  assert.throws(() => makeCatalog(readDelimited('品牌,型号\n测试,lc1d09m7\nDemo,LC1D09M7')), {
    code: 'catalogDuplicate',
  });
});
test('TSV paste preserves row numbers and excludes unreviewed lines', () => {
  const doc =
    '示例清单\n序号\t品牌\t规格型号\t数量\t单位\t单价\n1\t松下\tMADLN15SG\t5\t件\t132\n2\t欧姆龙\tMADLN15SG\t3\t件\t10\n3\t松下\tMADLN15SG\t\t套\t4';
  const { items } = parse(doc);
  assert.deepEqual(
    items.map(i => [i.line, i.qty, i.issues]),
    [
      [3, 5, []],
      [4, 3, ['brandConflict']],
      [5, null, ['missingQty']],
    ]
  );
  assert.equal(summarize(items)[0].qty, 5);
});
test('CSV supports quotes, semicolons, multiline descriptions and empty numbered rows', () => {
  const doc =
    '\uFEFFModel;Brand;Quantity;Description\r\nLC1D09M7;Schneider;2;"a; ""quote""\nline"\n\nMADLN15SG;Panasonic;3;"a,b"';
  const { items } = parse(doc);
  assert.deepEqual(
    items.map(i => [i.line, i.model, i.qty]),
    [
      [2, 'LC1D09M7', 2],
      [5, 'MADLN15SG', 3],
    ]
  );
  assert.ok(items[0].raw.includes('"quote"\nline'));
  assert.throws(() => parse('Model,Qty\n"oops,10', { format: 'csv' }), { code: 'malformedCsv' });
});
test('group by code, manufacturer and unit, retaining line references', () => {
  const { items } = parse(
    'MPN,Qty,Unit\nEL1008,5,EA\nEL1008,2,sets\nel1008,4,件\nEL1008,3,\nEL1008,1,pcs'
  );
  items.at(-1).excluded = true;
  assert.deepEqual(
    summarize(items).map(i => [i.qty, i.unit, i.lines]),
    [
      [9, 'pcs', ['2', '4']],
      [2, 'set', ['3']],
      [3, '', ['5']],
    ]
  );
});
test('ambiguous columns, hidden rows and cached formulas stay out of grouped totals', () => {
  const rows = readDelimited('Model,Quantity,Qty\nEL1008,2,20\nMADLN15SG,1,4\nFX5U-32MR/ES,7,1');
  rows[2].hidden = true;
  rows[3].formulas = [1];
  const result = parseTable(rows);
  assert.deepEqual(summarize(result.items), []);
  assert.ok(result.items[0].issues.includes('multiColumn'));
  const fixed = { ...detectColumns(rows), qty: 1, ambiguous: [] };
  const checked = parseTable(rows, { mapping: fixed });
  assert.deepEqual(
    checked.items.map(x => x.issues),
    [[], ['hidden'], ['formula']]
  );
  assert.deepEqual(
    summarize(checked.items).map(x => x.qty),
    [2]
  );
  assert.throws(() => parseTable(rows, { mapping: { ...fixed, qty: 0 } }), { code: 'duplicateColumn' });
});
test('column overrides can handle lists with no header', () => {
  const rows = readDelimited('2,LC1D09M7,pcs\n8,MADLN15SG,pair');
  const mapping = { ...detectColumns(rows), qty: 0, model: 1, unit: 2 };
  const { items } = parseTable(rows, { mapping });
  assert.deepEqual(
    items.map(i => [i.model, i.qty, i.unit]),
    [
      ['LC1D09M7', 2, 'pcs'],
      ['MADLN15SG', 8, 'pair'],
    ]
  );
});
test('an explicit column never distributes one quantity over multiple products', () => {
  const { items } = parse('Manufacturer,Model,Qty\nSiemens,"6ES7214-1AG40-0XB0,6AV2123-2GB03-0AX0",5');
  assert.equal(items.length, 2);
  assert.ok(items.every(i => i.qty === null && i.issues.includes('ambiguousQty')));
});
test('delimited quantities, unit collisions and conflicting values are traceable', () => {
  const { items } = parse(
    '型号,数量,单位\nEL1008,"1,000",pcs\nEL1008,3套,件\nEL1008 8件,4,件\nEL1008,0,件\nEL1008,1.5,件'
  );
  assert.deepEqual(
    items.map(i => [i.qty, i.issues]),
    [
      [1000, []],
      [3, ['unitConflict']],
      [4, ['qtyConflict']],
      [null, ['invalidQty']],
      [1.5, ['fraction']],
    ]
  );
});
test('output omits request contents by default and quotes formula-like cells for spreadsheets', () => {
  const result = parse(
    'Please contact secret@example.invalid\nLC1D09M7 3pcs  contact private@example.invalid'
  );
  for (const out of [jsonReport(result), report(result)])
    assert.doesNotMatch(JSON.stringify(out), /example\.invalid/);
  assert.match(JSON.stringify(report(result, { raw: true })), /secret@example\.invalid/);
  const rows = [['=1+2', ' @value', '-4', '+123', 'text "quoted"', 'line\nbreak']];
  assert.deepEqual(readDelimited(toCsv(rows))[0].cells, [
    "'=1+2",
    "' @value",
    "'-4",
    "'+123",
    'text "quoted"',
    'line\nbreak',
  ]);
  assert.equal(toTsv(rows).split('\n').length, 1);
});
test('UTF-8, UTF-16 and GB18030 work. Corrupt binary and oversize text fail closed', () => {
  assert.equal(decodeText(Buffer.from('型号')), '型号');
  assert.equal(decodeText(Buffer.from('\uFEFF型号', 'utf16le')), '型号');
  assert.equal(decodeText(Buffer.from([0xd0, 0xcd, 0xba, 0xc5])), '型号');
  assert.throws(() => decodeText(Buffer.from([0, 0, 0])), { code: 'encoding' });
  assert.throws(() => parse('a'.repeat(4097)), { code: 'lineLong' });
  assert.throws(() => parse('a\n'.repeat(10001)), { code: 'tooManyRows' });
});
