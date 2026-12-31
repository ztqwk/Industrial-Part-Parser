import { kinds } from './rules.js';
import { summarize } from './parser.js';

const labels = {
  detail: ['全部明细', 'All items'],
  review: ['待复核', 'Review'],
  summary: ['合并清单', 'Grouped'],
  skipped: ['未提取', 'Unparsed'],
  model: ['产品型号', 'Part number'],
  brand: ['品牌', 'Brand'],
  kind: ['类别', 'Category'],
  family: ['系列', 'Family'],
  qty: ['数量', 'Qty'],
  unit: ['单位', 'Unit'],
  status: ['状态', 'Status'],
  issues: ['复核原因', 'Check'],
  source: ['来源行', 'Source row'],
  raw: ['询价原文', 'Original input'],
  rule: ['规则编号', 'Rule ID'],
  count: ['明细数', 'Entries'],
  note: ['备注', 'Note'],
  pattern: ['格式匹配', 'Pattern'],
  catalog: ['字典命中', 'Catalog'],
  candidate: ['候选', 'Candidate'],
  manual: ['人工确认', 'Confirmed'],
  excluded: ['已排除', 'Excluded'],
  missingQty: ['缺少数量', 'No quantity'],
  ambiguousQty: ['数量不明', 'Ambiguous qty'],
  alternative: ['备选型号', 'Alternative parts'],
  invalidQty: ['数量异常', 'Invalid qty'],
  bareQty: ['数字待核', 'Bare number'],
  fraction: ['非整数', 'Fractional count'],
  unmatched: ['未知型号', 'Unknown code'],
  brandConflict: ['品牌冲突', 'Brand conflict'],
  qtyConflict: ['数量冲突', 'Qty conflict'],
  unitConflict: ['单位冲突', 'Unit conflict'],
  catalogConflict: ['字典冲突', 'Catalog conflict'],
  unfamiliarUnit: ['未知单位', 'Unknown unit'],
  coil: ['核对线圈', 'Check coil'],
  confusable: ['核对 O/0、I/1', 'Check O/0 or I/1'],
  suffix: ['核对后缀', 'Check suffix'],
  formula: ['公式或错误值', 'Formula or error'],
  noModel: ['未找到型号', 'No code found'],
  hidden: ['隐藏行', 'Hidden row'],
  original: ['原始型号', 'Initial model'],
  initial: ['原复核原因', 'Initial flags'],
  supplied: ['原品牌线索', 'Brand hints'],
  supplemental: ['补查型号', 'Extra column'],
  multiColumn: ['多列候选', 'Multiple columns'],
};
export function label(key, lang = 'zh') {
  return Object.hasOwn(labels, key) ? labels[key][lang === 'en' ? 1 : 0] : key;
}
export function kindName(key, lang = 'zh') {
  return Object.hasOwn(kinds, key) ? kinds[key][lang === 'en' ? 1 : 0] : key;
}
export const locationOf = i => (i.sheet ? i.sheet + '!' : '') + (i.line || '—');
export function stateOf(i) {
  return i.excluded ? 'excluded' : i.issues.length ? 'review' : i.edited ? 'manual' : i.method;
}

// Keep full source references in detail rows, even when a group spans thousands of items.
function lineList(lines, lang) {
  if (lines.length < 4) return lines.join(', ');
  const segments = [];
  let start = 0;
  while (start < lines.length) {
    const current = lines[start].match(/^(.*?)(\d+)$/);
    let end = start;
    if (current)
      while (
        end + 1 < lines.length &&
        lines[end + 1] === current[1] + (Number(current[2]) + end + 1 - start)
      )
        end++;
    if (end - start >= 2) segments.push(lines[start] + '–' + (Number(current[2]) + end - start));
    else segments.push(...lines.slice(start, end + 1));
    start = end + 1;
  }
  const display = segments.join(', ');
  if (display.length < 32000) return display;
  return segments.slice(0, 12).join(', ') + (lang === 'zh' ? ' … 详见全部明细' : ' … see All items');
}

export function report(result, options = {}) {
  const { lang = 'zh', raw = false } = options;
  const l = k => label(k, lang);
  const withRaw = raw ? ['raw'] : [];
  const sheet = (name, columns, rows) => ({ name: l(name), rows: [columns.map(l), ...rows] });
  const detail = items =>
    items.map(i => [
      i.model,
      i.brand,
      kindName(i.kind, lang),
      i.qty,
      i.unit,
      l(stateOf(i)),
      i.issues.map(l).join(' / '),
      locationOf(i),
      i.family,
      i.rule,
      i.note || '',
      ...(raw
        ? [i.raw, i.original, i.hints.join(' / '), (i.initialIssues || i.issues).map(l).join(' / ')]
        : []),
    ]);
  const columns = [
    'model',
    'brand',
    'kind',
    'qty',
    'unit',
    'status',
    'issues',
    'source',
    'family',
    'rule',
    'note',
    ...(raw ? ['raw', 'original', 'supplied', 'initial'] : []),
  ];
  const grouped = options.groups || summarize(result.items);
  return {
    summary: sheet(
      'summary',
      ['model', 'brand', 'kind', 'qty', 'unit', 'count', 'source'],
      grouped.map(i => [
        i.model,
        i.brand,
        kindName(i.kind, lang),
        i.qty,
        i.unit,
        i.ids.length,
        lineList(i.lines, lang),
      ])
    ),
    detail: sheet('detail', columns, detail(result.items)),
    review: sheet('review', columns, detail(result.items.filter(i => i.issues.length && !i.excluded))),
    skipped: sheet(
      'skipped',
      ['source', 'status', ...withRaw],
      result.skipped.map(i => [locationOf(i), l(i.reason), ...(raw ? [i.raw] : [])])
    ),
  };
}

// Counts use a closed vocabulary. Never copy object keys or values from a request into this file.
const knownFlags = new Set([
  'confusable',
  'unmatched',
  'suffix',
  'coil',
  'missingQty',
  'invalidQty',
  'ambiguousQty',
  'alternative',
  'bareQty',
  'fraction',
  'brandConflict',
  'catalogConflict',
  'unitConflict',
  'qtyConflict',
  'unfamiliarUnit',
  'formula',
  'hidden',
  'multiColumn',
  'supplemental',
]);

export function statsReport({ items, skipped }) {
  const byMethod = { pattern: 0, catalog: 0, candidate: 0, manual: 0 };
  const flags = {};
  const rows = new Map();
  let review = 0,
    excluded = 0;
  for (const entry of items) {
    const method = Object.hasOwn(byMethod, entry.method) ? entry.method : 'candidate';
    byMethod[method]++;
    // Use a distinct key for each manual entry without a source row. Keys never leave the map.
    const key = entry.line ? JSON.stringify([entry.sheet || '', entry.line]) : Symbol();
    const priority = method === 'manual' ? 0 : method === 'candidate' ? 1 : 2;
    rows.set(key, Math.max(rows.get(key) ?? 0, priority));
    if (entry.excluded) {
      excluded++;
      continue;
    }
    if (!entry.issues.length) continue;
    review++;
    for (const flag of new Set(entry.issues.map(k => (knownFlags.has(k) ? k : 'other')))) {
      flags[flag] = (flags[flag] || 0) + 1;
    }
  }
  const groups = [0, 0, 0];
  for (const priority of rows.values()) groups[priority]++;
  return {
    schemaVersion: 1,
    rows: rows.size + skipped.length,
    rowsWithMatch: groups[2],
    rowsWithCandidatesOnly: groups[1],
    rowsManualOnly: groups[0],
    skippedRows: skipped.length,
    entries: items.length,
    byMethod,
    review,
    excluded,
    flags,
  };
}

// CSV quoting alone cannot keep Excel from evaluating a leading formula character.
function spreadsheetText(value) {
  const s = String(value ?? '');
  return /^[\s\u0000-\u001f\u200b-\u200f\ufeff]*[=+\-@＝＋－＠]/u.test(s) ? "'" + s : s;
}
export function toCsv(rows) {
  return (
    '\uFEFF' +
    rows
      .map(row =>
        row
          .map(value => {
            const s = spreadsheetText(value).replaceAll('"', '""');
            return '"' + s + '"';
          })
          .join(',')
      )
      .join('\r\n') +
    '\r\n'
  );
}
export function toTsv(rows) {
  return rows
    .map(row => row.map(value => spreadsheetText(value).replace(/[\r\n\t]+/g, ' ')).join('\t'))
    .join('\n');
}
export function jsonReport(result, { raw = false } = {}) {
  const clean = row => {
    if (raw) return row;
    const { raw: source, original, hints, initialIssues, ...rest } = row;
    return rest;
  };
  return {
    schemaVersion: 1,
    summary: summarize(result.items),
    items: result.items.map(clean),
    skipped: result.skipped.map(clean),
  };
}
