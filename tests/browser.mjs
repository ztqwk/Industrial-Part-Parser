// Run only against the built offline file in a fresh, disconnected browser context.
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readFile, mkdir, copyFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { openZip, zipFiles } from '../src/archive.js';
import { readDelimited } from '../src/table.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const artifact = process.env.IPP_PAGE || resolve(root, 'index.html');
const shots = process.env.IPP_SCREENSHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHROME || undefined });
const errors = [],
  requests = [];
async function open(locale, width = 1420, height = 1000) {
  const page = await browser.newPage({ viewport: { width, height }, offline: true, locale });
  page.setDefaultTimeout(4500);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (!/^(?:file|blob|data):/.test(r.url())) requests.push(r.url());
  });
  page.on('console', c => {
    if (c.type() === 'error') errors.push(c.text());
  });
  page.on('dialog', d => d.accept());
  await page.goto(pathToFileURL(artifact).href);
  return page;
}
async function shot(page, name) {
  if (shots) await page.screenshot({ path: resolve(shots, name + '.png'), fullPage: true });
}
async function checkViewport(page) {
  const { w, view } = await page.evaluate(() => ({
    w: document.documentElement.scrollWidth,
    view: window.innerWidth,
  }));
  assert.ok(w <= view + 1, 'Viewport overflow ' + w + ' > ' + view);
}
async function run() {
  const p = await open('zh-CN');
  const at = selector => p.locator(selector);
  const rows = () => at('#tbody tr');
  const all = () => at('#tbody').innerText();
  const click = selector => at(selector).click();
  const tab = key => click('[data-view=' + key + ']');
  const file = async f => {
    await at('#file').setInputFiles(resolve(root, 'examples', f));
  };
  async function download(format, raw = false) {
    await click('#export');
    await at('#format').selectOption(format);
    if (raw) await at('#includeRaw').check();
    const waiting = p.waitForEvent('download');
    await click('#save');
    const exportFile = await waiting;
    if (shots)
      await copyFile(
        await exportFile.path(),
        resolve(shots, 'checked-' + (raw ? 'raw-' : '') + format + '.' + format)
      );
    return readFile(await exportFile.path());
  }
  const type = async s => {
    await at('#sourceText').fill(s);
    assert.equal(await at('#export').isDisabled(), true);
    await click('#parse');
  };
  assert.equal(await rows().count(), 8);
  await checkViewport(p);
  await shot(p, 'workspace-zh');
  await click('#export');
  await at('#format').selectOption('stats');
  assert.match(await at('#modalBody').innerText(), /仅保留行数/);
  assert.equal(await at('#includeRaw').isDisabled(), true);
  await shot(p, 'counts-zh');
  await click('#close');
  await tab('summary');
  assert.equal(await rows().count(), 5);
  assert.match(await rows().first().innerText(), /6 pcs/);
  await click('#tbody tr:first-child .square');
  assert.equal(await at('#modalBody button').count(), 2);
  await click('#close');
  await tab('review');
  assert.equal(await rows().count(), 2);
  await click('#tbody tr:first-child .square');
  assert.match(await at('#modalBody pre').innerText(), /SY5120/);
  await shot(p, 'review-zh');
  await at('#editQty').fill('0');
  await click('#save');
  assert.equal(await at('#modalError').isVisible(), true);
  await at('#editQty').fill('9');
  await at('#editUnit').fill('pcs');
  await click('#save');
  assert.equal(await rows().count(), 1);
  await tab('summary');
  assert.equal(await rows().count(), 6);
  await tab('detail');
  await click('#tbody tr:first-child .square');
  await click('#modalFoot .danger');
  await tab('summary');
  assert.match(await all(), /4 pcs/);
  await tab('detail');
  await click('#tbody tr:first-child .square');
  await click('#modalFoot .danger');
  await tab('summary');
  assert.match(await rows().first().innerText(), /6 pcs/);
  await tab('skipped');
  assert.equal(await rows().count(), 1);
  await click('#tbody tr:first-child .square');
  await at('#editModel').fill('EL1008');
  await at('#editQty').fill('1');
  await click('#save');
  assert.match(await all(), /Beckhoff/);
  await click('#language');
  assert.match(await p.title(), /Industrial/);
  await click('#ruleNav');
  await at('#ruleSearch').fill('MADLN15SG');
  assert.equal(await at('.rulebox').count(), 1);
  await click('#close');
  await click('#help');
  assert.equal(await at('#modalBody h3').count(), 5);
  await click('#close');
  await click('#clear');
  assert.equal(await rows().count(), 0);
  await click('#sample');
  await click('#catalog');
  await at('#catalogFile').setInputFiles(resolve(root, 'examples/catalog.csv'));
  await at('#modal').waitFor({ state: 'hidden' });
  assert.match(await all(), /Example Works/);
  await click('#catalog');
  await click('#modalBody button:last-child');
  assert.doesNotMatch(await all(), /Example Works/);
  console.log(
    'PASS source lines, grouped counts, review, manual add, exclusions, language, rules and catalog'
  );
  await file('demo.xlsx');
  await at('#save:enabled').waitFor();
  assert.equal(await at('#sheet option').count(), 2);
  assert.equal(await at('#map-model').inputValue(), '2');
  assert.equal(await at('#map-qty').inputValue(), '3');
  await shot(p, 'mapping-en');
  await click('#save');
  assert.equal(await rows().count(), 9);
  await tab('review');
  assert.equal(await rows().count(), 3);
  await tab('summary');
  assert.match(await all(), /6 pcs/);
  await click('#remap');
  await at('#sheet').selectOption('1');
  await at('#save:enabled').waitFor();
  await click('#save');
  assert.equal(await rows().count(), 7);
  await tab('summary');
  assert.equal(await rows().count(), 6);
  assert.match(await all(), /2 set/);
  assert.match(await all(), /6 pcs/);
  await file('rfq.csv');
  await at('#save:enabled').waitFor();
  await click('#save');
  assert.equal(await rows().count(), 8);
  const data = await download('xlsx');
  const archive = openZip(data);
  const sheet1 = await archive.read('xl/worksheets/sheet1.xml');
  assert.match(sheet1, /6ES7214-1AG40-0XB0/);
  assert.match(sheet1, /r="D2"><v>6<\/v>/);
  assert.doesNotMatch(sheet1, /DEMO-7048-X/);
  const pending = await archive.read('xl/worksheets/sheet3.xml');
  assert.match(pending, /DEMO-7048-X/);
  await at('#file').setInputFiles({
    name: 'result.xlsx',
    mimeType: data.type || 'application/octet-stream',
    buffer: data,
  });
  await at('#save:enabled').waitFor();
  assert.equal(await at('#sheet option').count(), 4);
  await click('#save');
  assert.equal(await rows().count(), 5);
  assert.match(await all(), /6 pcs/);
  // Excel accepts both XML representations of a hidden row. Cached formulas
  // and hidden rows must all be visible for review, but absent from totals.
  const parts = {};
  for (const path of [
    '[Content_Types].xml',
    '_rels/.rels',
    'xl/workbook.xml',
    'xl/_rels/workbook.xml.rels',
    'xl/styles.xml',
    ...[1, 2, 3, 4].map(n => 'xl/worksheets/sheet' + n + '.xml'),
  ])
    parts[path] = await archive.read(path);
  parts['xl/worksheets/sheet1.xml'] = sheet1
    .replace('<row r="2"', '<row r="2" hidden="1"')
    .replace('<row r="3"', '<row r="3" hidden="true"')
    .replace('<c r="D4"><v>1</v>', '<c r="D4"><f>2-1</f><v>1</v>');
  await at('#file').setInputFiles({
    name: 'flags.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await zipFiles(parts).arrayBuffer()),
  });
  await at('#save:enabled').waitFor();
  await click('#save');
  await tab('review');
  assert.equal(await rows().count(), 3);
  assert.equal((await all()).match(/Hidden row/g)?.length, 2);
  assert.match(await all(), /Formula or error/);
  await tab('summary');
  assert.equal(await rows().count(), 2);
  await file('rfq.txt');
  await at('#sourceText:not([readonly])').waitFor();
  assert.equal(await rows().count(), 8);
  await at('#search').fill('6ES7214');
  assert.equal(await rows().count(), 2);
  assert.equal(await at('#count').innerText(), '2 rows · 1 brand');
  const out = await download('csv');
  assert.equal(readDelimited(out.toString()).length, 3);
  await at('#search').fill('');
  await at('#brandFilter').selectOption('SMC');
  assert.equal(await rows().count(), 1);
  assert.equal(await at('#count').innerText(), '1 row · 1 brand');
  console.log(
    'PASS real two-sheet XLSX, remapping, hidden rows, stored formulas, TXT, CSV, Excel export/reimport and filters'
  );
  await click('#clear');
  await type(
    'Private note: orders@example.invalid\nLC1D09M7 2pcs\n=SUM(100,200)\n<img src=x onerror=alert(1)>'
  );
  assert.equal(await rows().count(), 1);
  const parsed = JSON.parse((await download('json')).toString());
  assert.equal(parsed.summary[0].qty, 2);
  assert.doesNotMatch(JSON.stringify(parsed), /example\.invalid/);
  const raw = await download('xlsx', true);
  const escaped = await openZip(raw).read('xl/worksheets/sheet4.xml');
  assert.match(escaped, /orders@example\.invalid/);
  assert.match(escaped, /&lt;IMG|&lt;img/);
  assert.doesNotMatch(escaped, /<f>/);
  await tab('skipped');
  assert.equal(await at('#tbody img').count(), 0);
  await at('#file').setInputFiles({
    name: 'bad.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  });
  await at('#error').waitFor({ state: 'visible' });
  assert.match(await at('#error').innerText(), /workbook/);
  await tab('detail');
  assert.equal(await rows().count(), 1);
  await type(Array.from({ length: 102 }, () => 'EL1008 1 pcs').join('\n'));
  assert.equal(await rows().count(), 50);
  await click('#next');
  await click('#next');
  assert.equal(await rows().count(), 2);
  await tab('summary');
  assert.match(await all(), /102 pcs/);
  await click('#clear');
  await click('#sample');
  await p.keyboard.press('Tab');
  await at('#sourceText').focus();
  await p.keyboard.insertText('MADLN15SG 8pcs');
  await at('#sourceText').press('Control+Enter');
  assert.equal(await rows().count(), 1);
  assert.match(await all(), /8 pcs/);
  await click('#clear');
  await type(
    '型号或料号\t采购数量及单位\tInternal ref\n1FK7 064 7AF71 1UG0\t19 Piece(s)\tEL1008\nAO6B-6117-H101\t6 Set(s)\tEL1008'
  );
  assert.equal(await rows().count(), 2);
  assert.match(await all(), /1FK7064-7AF71-1UG0/);
  assert.doesNotMatch(await all(), /EL1008/);
  await tab('review');
  assert.equal(await rows().count(), 1);
  await click('#tbody tr:first-child .square');
  assert.match(await at('#modalBody').innerText(), /No characters were changed/);
  await click('#close');
  await click('#export');
  await at('#includeRaw').check();
  await at('#format').selectOption('stats');
  assert.equal(await at('#includeRaw').isDisabled(), true);
  assert.equal(await at('#includeRaw').isChecked(), false);
  await shot(p, 'counts-en');
  const pendingStats = p.waitForEvent('download');
  await click('#save');
  const statsFile = await pendingStats;
  assert.equal(statsFile.suggestedFilename(), 'industrial-parts-counts.json');
  const json = await readFile(await statsFile.path(), 'utf8');
  assert.doesNotMatch(json, /EL1008|AO6B|Siemens|1FK7|pcs|sets|19|Internal/);
  assert.deepEqual(JSON.parse(json), {
    schemaVersion: 1,
    rows: 2,
    rowsWithMatch: 1,
    rowsWithCandidatesOnly: 1,
    rowsManualOnly: 0,
    skippedRows: 0,
    entries: 2,
    byMethod: { pattern: 1, catalog: 0, candidate: 1, manual: 0 },
    review: 1,
    excluded: 0,
    flags: { unmatched: 1, confusable: 1 },
  });
  await tab('summary');
  assert.match(await all(), /19 pcs/);
  console.log('PASS RFQ header mapping, lookalike review, and count-only JSON from a filtered view');
  await file('lookup.csv');
  await at('#save:enabled').waitFor();
  assert.equal(await at('#map-supplement').inputValue(), '-1');
  await click('#save');
  assert.equal(await rows().count(), 1);
  assert.doesNotMatch(await at('#sourceText').inputValue(), /DEMO-REF|SI5100/);
  await click('#remap');
  await at('#map-supplement').selectOption('3');
  await checkViewport(p);
  await shot(p, 'extra-column');
  await click('#save');
  await tab('review');
  assert.equal(await rows().count(), 3);
  assert.match(await all(), /SI5100/);
  assert.match(await all(), /CQM1-ID211/);
  assert.match(await all(), /FBS-14MAT/);
  assert.doesNotMatch(await all(), /DEMO-REF|8 set|10 pcs/);
  const counts = JSON.parse((await download('stats')).toString());
  assert.equal(counts.rows, 3);
  assert.equal(counts.rowsWithMatch, 3);
  assert.equal(counts.flags.supplemental, 3);
  await tab('summary');
  assert.equal(await rows().count(), 1);
  assert.match(await all(), /3 pcs/);
  console.log('PASS optional lookup, deduplication, projected preview and unchanged totals');
  await p.close();
  console.log('PASS privacy, escaped markup, invalid upload, pagination and keyboard parsing');
  for (const [locale, w, h] of [
    ['en-US', 1420, 1000],
    ['zh-CN', 390, 844],
    ['en-US', 320, 740],
    ['zh-CN', 1024, 768],
  ]) {
    const page = await open(locale, w, h);
    await checkViewport(page);
    await shot(page, locale + '-' + w);
    await page.locator('[data-view=review]').click();
    await page.locator('#tbody tr:first-child .square').click();
    await checkViewport(page);
    await page.locator('#close').click();
    await page.locator('#export').click();
    await page.locator('#format').selectOption('stats');
    await checkViewport(page);
    await shot(page, 'stats-' + locale + '-' + w);
    await page.locator('#close').click();
    await page.locator('#file').setInputFiles(resolve(root, 'examples', 'lookup.csv'));
    await page.locator('#save:enabled').waitFor();
    await page.locator('#map-supplement').selectOption('3');
    await checkViewport(page);
    if (w <= 390) await shot(page, 'extra-' + locale + '-' + w);
    await page.locator('#save').click();
    await page.locator('[data-view=review]').click();
    assert.equal(await page.locator('#tbody tr').count(), 3);
    await checkViewport(page);
    await page.close();
  }
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('PASS responsive views, zero remote requests, zero browser errors');
}
try {
  await run();
} catch (e) {
  console.error('Browser errors', errors);
  throw e;
} finally {
  await browser.close();
}
