import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parse } from '../src/index.js';
import * as reports from '../src/report.js';
import { fileURLToPath } from 'node:url';

const run = (args, input = '') =>
  spawnSync(process.execPath, ['cli.js', ...args], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    input,
    encoding: 'utf8',
  });
const sample = 'EL1008 807 pcs; LC1D09M7 915 sets\nDEMO-2177 802 sets\nEL1008\nOther text';
const expected = {
  schemaVersion: 1,
  rows: 4,
  rowsWithMatch: 2,
  rowsWithCandidatesOnly: 1,
  rowsManualOnly: 0,
  skippedRows: 1,
  entries: 4,
  byMethod: { pattern: 3, catalog: 0, candidate: 1, manual: 0 },
  review: 2,
  excluded: 0,
  flags: { unmatched: 1, missingQty: 1 },
};
test('statistics separate source rows, entries, matches and review flags', () => {
  const result = parse(sample);
  assert.deepEqual(reports.statsReport(result), expected);
  const output = run(['--stats'], sample);
  assert.equal(output.status, 0);
  assert.deepEqual(JSON.parse(output.stdout), expected);
});

test('count-only output has a fixed vocabulary even with arbitrary labels and notes', () => {
  const r = parse('EL1008 913 pcs\nLC1D09M7 98765 pcs\nrequest@example.invalid');
  for (const entry of [...r.items, ...r.skipped]) {
    for (const key of [
      'sheet',
      'brand',
      'note',
      'kind',
      'model',
      'raw',
      'family',
      'rule',
      'hints',
      'original',
    ])
      entry[key] = 'RESTRICTED99';
  }
  r.items[0].method = 'RESTRICTED99';
  r.items[0].issues = ['suffix', 'suffix', '__proto__', 'constructor', 'RESTRICTED99'];
  r.items[1].excluded = true;
  const counts = reports.statsReport(r, { raw: true });
  assert.equal(counts.rows, 3);
  assert.equal(counts.excluded, 1);
  assert.equal(counts.review, 1);
  assert.deepEqual(counts.flags, { suffix: 1, other: 1 });
  assert.doesNotMatch(
    JSON.stringify(counts),
    /RESTRICTED|EL1008|913|98765|LC1D09M7|@|proto|constructor|Beckhoff/
  );
});

test('empty input and counts with simultaneous catalog and pattern hits have defined denominators', () => {
  const empty = reports.statsReport(parse(''));
  assert.equal(empty.rows, 0);
  assert.equal(empty.entries, 0);
  const output = run(
    ['--stats', '--catalog', 'examples/catalog.csv'],
    'DEMO-7048-X 812 pcs; EL1008 35 pcs\nEL1008 2 pcs'
  );
  assert.equal(output.status, 0);
  const s = JSON.parse(output.stdout);
  assert.equal(s.rows, 2);
  assert.equal(s.rowsWithMatch, 2);
  assert.deepEqual(s.byMethod, { pattern: 2, catalog: 1, candidate: 0, manual: 0 });
  assert.doesNotMatch(output.stdout, /DEMO-|EL1008|Works|812|35|catalog.csv/);
});

test('file errors in stats mode do not copy a filename into logs', () => {
  const output = run(['--stats', 'missing-private-label-991.txt']);
  assert.equal(output.status, 1);
  assert.equal(output.stdout, '');
  assert.doesNotMatch(output.stderr, /missing-private-label-991/);
});
test('manual entries and excluded items use consistent row and flag counts', () => {
  const r = parse('EL1008 7 pcs; LC1D09M7 1 set\nDEMO-123 unknown');
  r.items.at(-1).excluded = true;
  r.items.push({ method: 'manual', line: 0, issues: [] }, { method: 'manual', line: 0, issues: [] });
  const s = reports.statsReport(r);
  assert.equal(s.rows, 4);
  assert.equal(s.rowsManualOnly, 2);
  assert.equal(s.rowsWithCandidatesOnly, 1);
  assert.equal(s.entries, 5);
  assert.equal(s.excluded, 1);
  assert.equal(s.review, 0);
  assert.deepEqual(s.flags, {});
});

test('incompatible output options fail before processing any data', () => {
  for (const options of [['--raw'], ['--csv', 'detail']]) {
    const bad = run(['--stats', ...options], sample);
    assert.notEqual(bad.status, 0);
    assert.equal(bad.stdout, '');
    assert.doesNotMatch(bad.stderr, /EL1008|DEMO-2177/);
  }
});
