#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { parse, decodeText, readDelimited, makeCatalog, guessSeparator } from './src/index.js';
import { jsonReport, report, statsReport, toCsv } from './src/report.js';
import { parseArgs } from 'node:util';

const help = `Industrial Part Parser
  node cli.js [--stats | --csv summary|detail|review|skipped] [--raw] [--lang en|zh] [--catalog FILE.csv] [FILE]
Reads TXT, CSV or TSV. With no file, reads stdin. Output is JSON unless --csv is used.
--stats prints only counts for the full batch. Do not combine with --raw or --csv.
Original lines are omitted by default. Use the offline app for Excel workbooks.`;

function read(path) {
  if (path && statSync(path).size > 10 * 1024 * 1024) throw new Error('Input exceeds 10 MiB');
  return decodeText(readFileSync(path || 0));
}
function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      raw: { type: 'boolean' },
      stats: { type: 'boolean' },
      csv: { type: 'string' },
      lang: { type: 'string', default: 'en' },
      catalog: { type: 'string' },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  if (
    positionals.length > 1 ||
    (values.stats && (values.raw || values.csv !== undefined)) ||
    !['en', 'zh'].includes(values.lang) ||
    (values.csv !== undefined && !['summary', 'detail', 'review', 'skipped'].includes(values.csv))
  )
    throw new Error(help);
  const path = positionals[0];
  const format = path?.split('.').at(-1).toLowerCase();
  if (['xlsx', 'xls', 'xlsm'].includes(format)) throw new Error('Open Excel files with index.html');
  let catalog;
  if (values.catalog) {
    const s = read(values.catalog);
    catalog = makeCatalog(readDelimited(s, guessSeparator(s)));
  }
  const result = parse(read(path), { catalog, format });
  const options = { lang: values.lang, raw: !!values.raw };
  if (values.stats) console.log(JSON.stringify(statsReport(result), null, 2));
  else if (values.csv) process.stdout.write(toCsv(report(result, options)[values.csv].rows));
  else console.log(JSON.stringify(jsonReport(result, options), null, 2));
}
try {
  main();
} catch (e) {
  const reason = process.argv.includes('--stats')
    ? 'Unable to create counts. Check the input and options.'
    : e.message;
  console.error('Industrial Part Parser: ' + reason + (e.line ? ' (row ' + e.line + ')' : ''));
  process.exitCode = 1;
}
