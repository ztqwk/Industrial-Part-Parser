import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, parseTable, summarize, normalizeUnit } from '../src/index.js';
import { jsonReport } from '../src/report.js';

const brief = out => out.items.map(i => [i.model, i.qty, i.unit, i.issues]);
test('RFQ headers keep reference and contact columns out of extraction', () => {
  const result = parse(
    [
      'Parts wanted,,,',
      '询价编号,需求标题,型号或料号,采购数量及单位,联系代号',
      'DEMO-7100,Replacement,EL1008,7 Piece(s),MADLN15SG',
      'DEMO-7200,LC1D09M7,,3 Set(s),EL1008',
      'DEMO-7300,Please quote,,,MADLN15SG',
    ].join('\n')
  );
  assert.equal(result.mapping.header, 1);
  assert.deepEqual(brief(result), [
    ['EL1008', 7, 'pcs', []],
    ['LC1D09M7', 3, 'set', []],
  ]);
  assert.equal(result.skipped.length, 1);
  assert.doesNotMatch(JSON.stringify(jsonReport(result)), /DEMO-|MADLN15SG/);
});

test('when a mapped description is blank the parser does not scan unrelated fields', () => {
  const { items, skipped } = parse('Description,Quantity,Reference code\n,8,EL1008');
  assert.deepEqual(items, []);
  assert.equal(skipped.length, 1);
});

test('common multilingual headings keep the declared part and quantity together', () => {
  for (const [model, quantity] of [
    ['品牌或型号', '采购数量'],
    ['型号或系列', '数量及单位'],
    ['Model / Part No.', 'Qty & Unit'],
    ['Part no. / Model', 'Quantity and unit'],
  ]) {
    const data = parse(model + ',' + quantity + ',Extra\nEL1008,7 Piece(s),LC1D09M7');
    assert.deepEqual(brief(data), [['EL1008', 7, 'pcs', []]], model);
  }
});

test('optional plural endings work in cells, in separate units and after a code', () => {
  for (const [part, unit] of [
    ['Piece(s)', 'pcs'],
    ['Set(s)', 'set'],
    ['Box(es)', 'box'],
    ['Meter(s)', 'm'],
    ['Unit(s)', 'pcs'],
    ['Kit(s)', 'kit'],
    ['Pair(s)', 'pair'],
    ['Pack(s)', 'pack'],
    ['Roll(s)', 'roll'],
    ['pc（s）', 'pcs'],
  ]) {
    for (const data of [
      'Model,Qty\nEL1008,7 ' + part,
      'Model,Qty,Unit\nEL1008,7,' + part,
      'EL1008 7' + part,
      'EL1008 7 ' + part,
    ]) {
      assert.deepEqual(brief(parse(data)), [['EL1008', 7, unit, []]], data);
    }
    assert.equal(normalizeUnit(part), unit);
  }
});

test('unknown and mixed quantities cannot quietly enter the total', () => {
  for (const qty of [
    '2 Box(s)',
    '3 Piece(s) or 5',
    '7 Piece(s) per kit',
    '3-9 Set(s)',
    '8 Square Meter(s)',
    '1.5 Piece(s)',
    '2 Piece(s) 3 Set(s)',
  ]) {
    const result = parse('Model,Qty\nEL1008,' + qty);
    assert.equal(result.items.length, 1);
    assert.deepEqual(summarize(result.items), [], qty);
  }
  const data = parse('型号或料号,采购数量及单位\nEL1008 + LC1D09M7,5 Piece(s)');
  assert.equal(data.items.length, 2);
  assert.ok(data.items.every(i => i.issues.includes('ambiguousQty')));
  assert.deepEqual(summarize(data.items), []);
});

test('an invalid input unit and two competing unit sources require review', () => {
  const data = parse('Model,Qty,Unit\nEL1008,3 Piece(s),Set(s)\nEL1008,4,Unknown(s)');
  assert.deepEqual(
    data.items.map(v => v.issues),
    [['unitConflict'], ['unfamiliarUnit']]
  );
  assert.deepEqual(summarize(data.items), []);
  const other = parse('Model,Unit\nEL1008 5 pcs,Crates');
  assert.ok(other.items[0].issues.includes('unfamiliarUnit'));
});

test('contact labels and identifiers do not leak into candidates or quantities', () => {
  const line =
    'EL1008 2 pcs; WeChat: demo-4567; WhatsApp: unit-9731; RFQ No. DEMO-1362; 联系方式：user-5600; 微信号：id77new; 订单号: ZZ7788';
  assert.deepEqual(brief(parse(line)), [['EL1008', 2, 'pcs', []]]);
  assert.deepEqual(brief(parse('Telegram: @alias0009 / LC1D09M7 4 pcs')), [['LC1D09M7', 4, 'pcs', []]]);
  assert.deepEqual(brief(parse('MPN: NBOX-99-V1 5 pcs')), [['NBOX-99-V1', 5, 'pcs', ['unmatched']]]);
});

test('model-like strings inside an address, domain or serial are never product lines', () => {
  for (const value of [
    'sales+EL1008@example.invalid',
    'https://parts.example.invalid/path/EL1008',
    'S/N:EL1008',
    'WeChat:EL1008',
    'RFQ:LC1D09M7',
    '@alias1000',
    'tel:+00-000-000-0000',
  ]) {
    const result = parseTable([
      { line: 1, cells: ['Model', 'Qty'] },
      { line: 2, cells: [value, '2'] },
    ]);
    assert.deepEqual(result.items, [], value);
  }
});

test('fieldbus, enclosure, material, framing and power descriptions stay out of a purchase', () => {
  for (const phrase of [
    'RS485 RS422/485 RS-232 USB2.0',
    'SUS304 SS316L NEMA23 IP65',
    '400V/50Hz 750W 24VDC 3PH',
    '100ml 10L 50-60Hz',
  ]) {
    const result = parse('Siemens 6ES7214-1AG40-0XB0 ' + phrase + ' 3 pcs');
    assert.deepEqual(brief(result), [['6ES7214-1AG40-0XB0', 3, 'pcs', []]], phrase);
  }
  assert.equal(parse('RS485-ADAPTER-7 3pcs').items[0].model, 'RS485-ADAPTER-7');
});

test('a large private column stays out of both review text and optional input exports', () => {
  const privateText = 'unrelated-'.repeat(500);
  const data = parse(
    'Model,Brand,Qty,Notes,Buyer\nEL1008,Beckhoff,7,' + privateText + ',hidden@example.invalid'
  );
  assert.equal(data.items[0].raw, 'EL1008 | Beckhoff | 7');
  assert.deepEqual(brief(data), [['EL1008', 7, '', []]]);
  assert.doesNotMatch(JSON.stringify(jsonReport(data, { raw: true })), /unrelated|hidden@/);
  assert.throws(() => parse('Model,Qty\n' + 'A'.repeat(4097) + ',3'), { code: 'lineLong' });
});
test('a part column and a contact column are enough to identify a header', () => {
  const data = parse('Model,Email\nEL1008,hidden@example.invalid\nLC1D09M7,PERSON-999');
  assert.equal(data.mapping.model, 0);
  assert.deepEqual(
    data.items.map(i => i.model),
    ['EL1008', 'LC1D09M7']
  );
  assert.doesNotMatch(JSON.stringify(jsonReport(data, { raw: true })), /hidden@|PERSON-999/);
});

test('a mapped title may supply an absent code but cannot replace a specific code', () => {
  const data = parse(
    '型号或料号,需求标题,采购数量及单位,备注\nN/A,EL1008,7 Piece(s),LC1D09M7\nMISSING-7,EL1008,8 Piece(s),LC1D09M7'
  );
  assert.deepEqual(brief(data), [
    ['EL1008', 7, 'pcs', []],
    ['MISSING-7', 8, 'pcs', ['unmatched']],
  ]);
  assert.doesNotMatch(JSON.stringify(jsonReport(data, { raw: true })), /LC1D09M7/);
});

test('the row scanner remains explicit and line numbers refer to the original table', () => {
  const rows = [
    { cells: ['Please quote'], line: 1 },
    { cells: ['Model', 'Qty', 'Extra'], line: 3 },
    { cells: ['EL1008', 4, 'private@example.invalid'], line: 10 },
  ];
  const result = parseTable(rows);
  assert.equal(result.items[0].line, 10);
  assert.equal(result.items[0].raw, 'EL1008 | 4');
  assert.equal(
    parseTable([{ cells: ['sample', 'EL1008', '3 pcs'], line: 1 }]).items[0].raw,
    'sample | EL1008 | 3 pcs'
  );
});

const optionalSource = [
  { line: 2, cells: ['Model', 'Qty', 'Long text', 'Name'] },
  { line: 4, cells: ['EL1008', '30', 'LC1D09M7 19 pcs', 'contact@example.invalid'] },
  {
    line: 5,
    cells: ['custom', '17', 'For LC1D09M7, repeat LC1D09M7. demo@example.invalid', 'not a part'],
  },
  { line: 6, cells: ['', '18', 'code-9834', 'person-57'] },
  { line: 7, cells: ['', '6', 'MADLN15SG 2 pcs', 'other'], hidden: true, formulas: [2] },
];
test('an optional lookup column adds distinct recognized parts only when the primary search misses', () => {
  const plain = parseTable(optionalSource);
  assert.deepEqual(
    plain.items.map(i => i.model),
    ['EL1008']
  );
  assert.equal(plain.skipped.length, 3);
  const result = parseTable(optionalSource, { mapping: { ...plain.mapping, supplement: 2 } });
  assert.deepEqual(
    result.items.map(i => [i.line, i.model, i.qty]),
    [
      [4, 'EL1008', 30],
      [5, 'LC1D09M7', null],
      [7, 'MADLN15SG', 2],
    ]
  );
  assert.deepEqual(
    result.skipped.map(i => i.line),
    [6]
  );
  assert.ok(result.items.slice(1).every(i => i.issues.includes('supplemental')));
  assert.ok(result.items[2].issues.includes('formula') && result.items[2].issues.includes('hidden'));
  assert.deepEqual(summarize(result.items), summarize(plain.items));
  assert.doesNotMatch(JSON.stringify(jsonReport(result)), /example\.invalid|person-57|code-9834/);
  assert.doesNotMatch(JSON.stringify(jsonReport(result, { raw: true })), /contact@example|person-57/);
});
test('a supplemental lookup is explicit, bounded and cannot take the quantity column', () => {
  const mapping = parseTable(optionalSource).mapping;
  assert.throws(() => parseTable(optionalSource, { mapping: { ...mapping, supplement: 1 } }), {
    code: 'duplicateColumn',
  });
  assert.throws(
    () => parseTable(optionalSource, { mapping: { ...mapping, model: -1, supplement: 2 } }),
    { code: 'needPrimary' }
  );
  const rows = [optionalSource[0], { line: 5, cells: ['', '2', 'Z'.repeat(4100)] }];
  assert.equal(parseTable(rows).items.length, 0);
  assert.throws(() => parseTable(rows, { mapping: { ...mapping, supplement: 2 } }), {
    code: 'lineLong',
  });
});
test('an optional lookup can recover a title behind an unknown part without discarding the original', () => {
  const rows = [
    { line: 1, cells: ['Product title', 'Model', 'Qty', 'Long text'] },
    { line: 2, cells: ['Drive MADLN15SG', 'CUSTOM-7', '46', 'Please advise'] },
    { line: 3, cells: ['Drive MADLN15SG', 'TBC', '17', 'MADLN15SG, also EL1008'] },
  ];
  const plain = parseTable(rows);
  assert.deepEqual(
    plain.items.map(i => i.model),
    ['CUSTOM-7']
  );
  const result = parseTable(rows, { mapping: { ...plain.mapping, supplement: 3 } });
  const extra = result.items.filter(i => i.issues.includes('supplemental'));
  assert.deepEqual(
    extra.map(i => [i.model, i.qty, i.line]),
    [
      ['MADLN15SG', null, 2],
      ['MADLN15SG', null, 3],
      ['EL1008', null, 3],
    ]
  );
  assert.deepEqual(result.items[0], plain.items[0]);
  assert.deepEqual(summarize(result.items), []);
});

test('pack sizes, recurring demand and price breaks cannot silently become order amounts', () => {
  for (const notes of [
    '每箱12件',
    '每套含 4 件',
    '每包 5 件',
    '10件/盒',
    '12件每箱',
    '每月需 80件',
    '4pcs/kit',
    '4 Piece(s) per kit',
    '4 Pcs / Box',
    '8 pcs per month',
    '8 pcs each week',
    '5 pcs or 10',
    '3件或5',
    '10 or 20 pieces',
    '5 pcs, 10 per box',
  ]) {
    const result = parse('EL1008 ' + notes);
    assert.equal(result.items.length, 1, notes);
    assert.ok(result.items[0].issues.includes('ambiguousQty'), notes);
    assert.deepEqual(summarize(result.items), [], notes);
  }
  for (const notes of ['12 pcs', '12 件', 'Qty: 12 box(es)', '12 Piece(s) @ USD 2', '12 EA']) {
    const result = parse('EL1008 ' + notes);
    assert.equal(summarize(result.items)[0]?.qty, 12, notes);
  }
});
