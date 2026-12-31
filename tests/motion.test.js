import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, summarize, normalizeModel, rules } from '../src/index.js';

const one = (line, expected) => {
  const { items } = parse(line);
  assert.deepEqual(
    items.map(i => [i.brand, i.model, i.qty, i.issues]),
    [expected],
    line
  );
};

test('servo, PLC, robot and touch panel orders keep different component families separate', () => {
  for (const [brand, part] of [
    ['Baldor', 'BSM100C-2250AA'],
    ['Baldor', 'MT-4535-BTYCN'],
    ['ABB', 'FMH2A03TR-EN23W'],
    ['ABB', '3HAC029818-001'],
    ['Pro-face', 'PFXGP4201TAD'],
    ['Delta', 'DOP-103BQ'],
    ['FATEK', 'FBS-14MAT'],
    ['SEW-EURODRIVE', 'MDX61B0005-5A3-4-00'],
    ['Weintek', 'CMT3072X'],
    ['Avalue', 'ECM-APL2-B'],
    ['Omron', 'CQM1H-CPU61'],
    ['Mitsubishi Electric', 'FX1N-60MT-DSS'],
  ])
    one('Please quote ' + part.toLowerCase() + ' 7 Piece(s)', [brand, part, 7, []]);
});

test('servo option letters stay intact, with nonstandard extensions held for review', () => {
  for (const part of ['MFDDTB3A2F', 'MFDHTB3A2E']) one(part + ' 6 pcs', ['Panasonic', part, 6, []]);
  for (const [brand, part] of [
    ['Panasonic', 'MFDHTB3A2991'],
    ['ABB', 'FMH2A03TR-EN23XY'],
    ['Baldor', 'BSM100C-2250AAQ'],
    ['Siemens', '1FT7064-5AF71-1BG0-Z'],
    ['Siemens', '6SL3210-5BE21-1UV0-Z'],
  ]) {
    one(part + ' 8 sets', [brand, part, 8, ['suffix']]);
    assert.deepEqual(summarize(parse(part + ' 8 sets').items), []);
  }
});

test('spaced or compact order numbers normalize only for supported series', () => {
  for (const [part, examples] of [
    ['1FK7064-7AF71-1UG0', ['1FK7 064 7AF71 1UG0', '1fk70647af711ug0']],
    ['6AU1435-2AD00-0AA0', ['6au1 435-2AD00-0AA0', '6AU14352AD000AA0']],
    ['6EP1332-1SH71', ['6EP13321SH71', '6ep1 332 1sh71']],
    ['3UF7000-1AU00-0', ['3UF70001AU000', '3UF7 000-1AU00-0']],
    ['DOP-103BQ', ['DOP103BQ', 'dop - 103bq']],
    ['20DD2P1A3EYNAEBSE', ['20D-D2P1A3EYNAEBSE']],
  ]) {
    for (const s of examples) assert.equal(normalizeModel(s), part, s);
    const { items } = parse([part, ...examples].map(s => s + ' 3 pcs').join('\n'));
    assert.deepEqual(
      summarize(items).map(i => [i.model, i.qty]),
      [[part, 3 * (1 + examples.length)]]
    );
  }
});

test('shared prefixes, ratings, letter swaps and incomplete codes are not order-ready', () => {
  for (const part of [
    'BSM100C',
    'MT-0501',
    'FMH2A99TR-EN23W',
    '1FT6',
    '1FL6042-1AF61',
    '3HAC029818',
    'DOP-100',
    'CMT3000',
    'FX2N-24',
    'NP1X1607',
    'PFXGP4201',
    'CQM1-CPU',
    '25B-D1P4',
    'FBS-14',
    'SUS304L',
    '6EP1332-1SH7I',
    '25B-D1P4N1O4',
    '1FK7064-7AF7I-1UGO',
    'DOP-103BQ-EXTRA',
  ]) {
    const { items } = parse(part + ' 5 pcs');
    assert.deepEqual(summarize(items), [], part);
  }
});

test('a truncated drive or controller cannot consume a separate purchase amount', () => {
  for (const [part, n] of [
    ['3UF7000-1AU00', 3],
    ['1FK7064-7AF71', 1200],
    ['6ES7214-1AG40', 3000],
  ]) {
    const { items } = parse(part + ' ' + n + ' pcs');
    assert.deepEqual(
      items.map(i => [i.model, i.qty, i.issues]),
      [[part, n, ['unmatched']]]
    );
  }
  one('6EP1 332 1SH71 7 pcs', ['Siemens', '6EP1332-1SH71', 7, []]);
});

test('similar letters trigger a check without changing a code or guessing a brand', () => {
  for (const part of ['AO6B-6117-H101', 'EL1O08', '25B-D1P4N1O4', '1FK7064-7AF71-IUG0']) {
    const { items } = parse(part + ' 6 pcs');
    assert.deepEqual(
      items.map(i => [i.model, i.brand, i.issues]),
      [[part, '', ['unmatched', 'confusable']]],
      part
    );
    assert.deepEqual(summarize(items), []);
  }
  one('A06B-6117-H101 6 pcs', ['FANUC', 'A06B-6117-H101', 6, []]);
  one('A06B-0212-B000#0100 5 EA', ['FANUC', 'A06B-0212-B000#0100', 5, []]);
  one('A06B-0212-B000# 5 EA', ['FANUC', 'A06B-0212-B000', 5, ['suffix']]);
});
test('transducers, PLC modules and configured monitors keep meaningful options', () => {
  one('三菱 OSA105ET 5 件', ['Mitsubishi Electric', 'OSA105-ET', 5, []]);
  one('SI5100 4 pcs', ['ifm', 'SI5100', 4, []]);
  one('NP1F-HC2MR1 3 pcs', ['Fuji Electric', 'NP1F-HC2MR1', 3, []]);
  one('BCH0401O02A1C 2 pcs', ['Schneider Electric', 'BCH0401O02A1C', 2, []]);
  const interfaceCode = '3500/22-01-04-01';
  one(interfaceCode + ' 2 pcs', ['Bently Nevada', interfaceCode, 2, []]);
  one('3500/42-02-00 7 pcs', ['Bently Nevada', '3500/42-02-00', 7, []]);
  for (const item of ['3500/42M', '3500/22M']) {
    one(item + ' 3 pcs', ['Bently Nevada', item, 3, ['suffix']]);
  }
  for (const part of [
    '3500/42-99-99',
    '3500/22-01-04',
    'OSB105ET',
    'OSA105-ETA',
    'SI500',
    'NP1F-HD',
    'A06B-6117-H10',
    'A06B-6117-H101-FAKE',
    'D661-2745EXTRA',
    'BCH0401002A1C',
  ]) {
    assert.deepEqual(summarize(parse(part + ' 5 pcs').items), [], part);
  }
});

test('a model can never choose two competing families in the rule browser', () => {
  for (const r of rules) {
    assert.deepEqual(
      rules.filter(k => k.pattern.test(r.example)).map(k => k.id),
      [r.id],
      r.example
    );
  }
});

test('contact filtering preserves an explicit manufacturer and a real part label', () => {
  one('Telemecanique EL1008 6 pcs', ['Beckhoff', 'EL1008', 6, ['brandConflict']]);
  one('RFQ for EL1008 6 pcs', ['Beckhoff', 'EL1008', 6, []]);
  one('SKU: TELCO-7788 4 pcs', ['', 'TELCO-7788', 4, ['unmatched']]);
});

test('communication, I/O and feedback modules need the entire option code', () => {
  for (const [code, kind] of [
    ['20-750-1133C-1R2T', 'io'],
    ['20-750-2262C-2R-XT', 'io'],
    ['20-750-PNET2P', 'network'],
    ['20-750-20COMM-ER', 'network'],
    ['20-750-DENC-1-XT', 'automation'],
  ]) {
    const r = parse(code + ' 3 pcs');
    assert.equal(r.items[0]?.kind, kind, code);
    assert.equal(summarize(r.items)[0]?.qty, 3, code);
  }
  for (const code of ['20-750-1133C-2R', '20-750-2262C', '20-750-DENC-1-X', '20-750-20COMM-XX']) {
    assert.deepEqual(summarize(parse(code + ' 5 pcs').items), [], code);
  }
});

test('keep cable length variants separate and reject incomplete controller codes', () => {
  for (const [brand, code] of [
    ['Schneider Electric', 'VW3M5103R750'],
    ['Schneider Electric', 'VW3M8102R15'],
    ['Fuji Electric', 'NP1PM-256E'],
    ['Fuji Electric', 'NP1PU-048E'],
    ['Delta', 'TP04P-22XA1T'],
    ['Delta', 'TP04P-16TP1R'],
    ['Delta', 'TP70P-211LC1T'],
    ['Fuji Electric', 'NP1PU-128EN'],
  ])
    one(code + ' 4 sets', [brand, code, 4, []]);
  const groups = summarize(parse('VW3M5103R750 5 pcs\nVW3M5103R30 8 pcs').items);
  assert.deepEqual(
    groups.map(g => g.qty),
    [5, 8]
  );
  for (const code of [
    'VW3M5103R',
    'VW3M8102R77',
    'NP1PM-256',
    'NP1PU-48E',
    'TP04P-22XA1',
    'TP04P-99TP1T',
  ]) {
    assert.deepEqual(summarize(parse(code + ' 7 pcs').items), [], code);
  }
});

test('Delta panel screen and handheld options need matching families and complete endings', () => {
  for (const [input, code] of [
    ['DOP-110WS', 'DOP-110WS'],
    ['DOP 112MX', 'DOP-112MX'],
    ['dop107he42', 'DOP-107HE42'],
    ['DOP-107HS46', 'DOP-107HS46'],
  ])
    one(input + ' 3 pcs', ['Delta', code, 3, []]);
  for (const partial of ['DOP-107H', 'DOP-199BQ', 'DOP-112HE42', 'DOP-107HE4', 'DOP-107HS47']) {
    assert.deepEqual(summarize(parse(partial + ' 4 pcs').items), [], partial);
  }
});
