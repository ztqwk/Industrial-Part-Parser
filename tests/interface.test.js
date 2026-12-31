import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, parseTable, readDelimited, rules, summarize, brands } from '../src/index.js';
import { statsReport } from '../src/report.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = (args, input = '') =>
  spawnSync(process.execPath, ['cli.js', ...args], { cwd: root, input, encoding: 'utf8' });

test('the bundled text example produces the documented JSON and no source field', () => {
  const result = run(['examples/rfq.txt']);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.schemaVersion, 1);
  assert.equal(output.items.length, 8);
  assert.equal(output.skipped.length, 1);
  assert.equal(output.summary.length, 5);
  assert.equal(output.items.filter(i => i.issues.length).length, 2);
  for (const item of [...output.items, ...output.skipped]) assert.ok(!('raw' in item));
  assert.deepEqual(output.summary[0].lines, ['2', '7']);
  assert.equal(output.summary[0].qty, 6);
});

test('the catalog and localized CSV work together on the command line', () => {
  const result = run([
    '--lang',
    'zh',
    '--csv',
    'summary',
    '--catalog',
    'examples/catalog.csv',
    'examples/rfq.csv',
  ]);
  assert.equal(result.status, 0, result.stderr);
  const rows = readDelimited(result.stdout);
  assert.equal(rows.length, 7);
  assert.equal(rows[0].cells[0], '产品型号');
  assert.deepEqual(rows.at(-1).cells.slice(0, 5), [
    'DEMO-7048-X',
    'Example Works',
    'Demo terminal',
    '5',
    'pcs',
  ]);
});

test('stdin supports explicit disclosure of raw lines and selective reports', () => {
  const text = 'Private note for example only\nLC1D09M7 5 pcs\nEL1008';
  const safe = run(['--csv', 'skipped'], text);
  assert.equal(safe.status, 0);
  assert.doesNotMatch(safe.stdout, /Private note/);
  const raw = run(['--raw', '--csv', 'skipped'], text);
  assert.match(raw.stdout, /Private note/);
  const review = run(['--csv', 'review'], text);
  assert.match(review.stdout, /EL1008/);
  assert.doesNotMatch(review.stdout, /LC1D09M7/);
});

test('unsupported inputs return a nonzero exit code without partial results', () => {
  for (const args of [
    ['examples/demo.xlsx'],
    ['--csv', 'unknown'],
    ['--lang', 'xx'],
    ['examples/rfq.csv', 'examples/rfq.txt'],
    ['--catalog', 'examples/rfq.txt'],
  ]) {
    const r = run(args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Industrial Part Parser/);
    assert.equal(r.stdout, '');
  }
});

test('every rule is traceable to a source and the corresponding worked example', () => {
  const doc = readFileSync(new URL('../docs/sources.md', import.meta.url), 'utf8');
  const lines = doc.split('\n').filter(line => line.startsWith('| `'));
  assert.equal(lines.length, rules.length);
  for (const r of rules) {
    const line = lines.find(s => s.startsWith('| `' + r.id + '` | '));
    assert.ok(line?.includes('[' + r.example + '](https://'), r.id);
    assert.ok(line.includes('| ' + r.brand + ' |'), r.id);
    assert.ok(line.includes('| ' + r.family + ' |'), r.id);
  }
});

test('published coverage and both lookup walkthroughs stay in sync with the parser', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  assert.ok(
    read('README.md').includes(rules.length + ' patterns across ' + brands.length + ' manufacturers')
  );
  assert.ok(
    read('README.zh-CN.md').includes(brands.length + ' 个品牌的 ' + rules.length + ' 条系列规则')
  );
  const rows = readDelimited(read('examples/lookup.csv'));
  const first = parseTable(rows);
  const extra = parseTable(rows, { mapping: { ...first.mapping, supplement: 3 } });
  assert.equal(statsReport(first).rowsWithMatch, 1);
  assert.equal(statsReport(extra).rowsWithMatch, 3);
  assert.equal(statsReport(extra).flags.supplemental, 3);
  assert.equal(statsReport(extra).review, 3);
  assert.deepEqual(summarize(first.items), summarize(extra.items));
  assert.deepEqual(
    summarize(extra.items).map(g => [g.qty, g.unit]),
    [[3, 'pcs']]
  );
  assert.doesNotMatch(JSON.stringify(extra), /DEMO-REF/);
});

test('the documented JavaScript example preserves distinct units and unresolved entries', () => {
  const { items, skipped } = parse('LC1D09M7 2 pcs\nLC1D09M7 1 set\nSY5120-5LZD-01');
  assert.equal(skipped.length, 0);
  assert.equal(items[2].issues[0], 'missingQty');
  assert.deepEqual(
    summarize(items).map(g => [g.qty, g.unit]),
    [
      [2, 'pcs'],
      [1, 'set'],
    ]
  );
});
