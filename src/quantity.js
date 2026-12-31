import { clean } from './normalize.js';

// Unknown units are retained in separate buckets. A missing unit is never assumed to be "pcs".
const units = {
  pcs: 'PIECES|PIECE|PCS|PC|UNITS|UNIT|EACH|EA|NOS|个|只|件|台|块|支|片|枚|根|颗',
  kit: 'KITS|KIT|套件',
  set: 'SETS|SET|套|组',
  pair: 'PAIRS|PAIR|PRS|PR|对|双',
  box: 'BOXES|BOX|箱|盒',
  pack: 'PACKS|PACK|PKS|PK|包',
  roll: 'ROLLS|ROLL|卷',
  m: 'METRES|METRE|METERS|METER|米|M',
  kg: 'KGS|KG|千克|公斤',
};
// Fold only recognized optional plurals. Do not strip arbitrary parenthesized text.
export function foldPlurals(value) {
  return value
    .replace(/(PIECE|UNIT|PC|SET|KIT|PAIR|PACK|ROLL|METRE|METER)\(S\)(?![A-Z0-9])/g, '$1S')
    .replace(/BOX\(ES\)(?![A-Z0-9])/g, 'BOXES');
}

const unitMap = new Map(Object.entries(units).flatMap(([k, v]) => v.split('|').map(a => [a, k])));
const unitPattern =
  '(?:' + [...unitMap.keys()].sort((a, b) => b.length - a.length).join('|') + ')(?![A-Z0-9])';
const numberPattern = '(?:[0-9]{1,3}(?:,[0-9]{3}){1,3}|[0-9]{1,10})(?:[.][0-9]{1,6})?';
const label = "(?:Q(?:UANTITY|TY|['’]TY|[.]TY)|QUANT[.]?|数量|需求量|采购量|数目)";
// Require a boundary so that "24 V", "220 VAC" and the trailing digits of order codes are ignored.
const explicit = new RegExp(
  '(^|[^A-Z0-9.,/+-])(?:(' +
    label +
    ')[. ]*[:=#*-]? *|([X×*]) *)?' +
    '(' +
    numberPattern +
    ') *(?:(' +
    unitPattern +
    ')|([X×*])(?= |$)|(?=$|[^A-Z0-9.,/+-]|[.,](?![0-9])))',
  'g'
);
const cellPattern = new RegExp(
  '^(?:' + label + '[. ]*[:=#*-]? *)?(' + numberPattern + ') *(' + unitPattern + ')?[.]?$'
);
const range =
  /(?:^|[^A-Z0-9])\d+(?:\.\d+)? *[-~至到\/] *\d+|(?:^|[^\d])[-+] *\d+ *(?:PCS?|件|台|套|个|只|SETS?)/;
export const normalizeUnit = raw => unitMap.get(foldPlurals(clean(raw))) || clean(raw).toLowerCase();
export const knownUnit = key => Object.hasOwn(units, key);
export const validQty = qty =>
  Number.isFinite(qty) && qty > 0 && qty <= 999999999 && /^\d+(?:\.\d{1,6})?$/.test(String(qty));
const number = raw => Number(raw.replaceAll(',', ''));
const empty = issue => ({ qty: null, unit: '', issues: [issue] });

export function readQtyCell(raw, rawUnit = '') {
  const cell = foldPlurals(clean(raw));
  const unit = normalizeUnit(rawUnit);
  if (!cell) return { ...empty('missingQty'), unit };
  const m = cell.match(cellPattern);
  if (!m || !validQty(number(m[1]))) return { ...empty('invalidQty'), unit };
  const suffix = normalizeUnit(m[2]);
  const issues = [];
  if (suffix && unit && suffix !== unit) issues.push('unitConflict');
  if (unit && !knownUnit(unit)) issues.push('unfamiliarUnit');
  return { qty: number(m[1]), unit: unit || suffix, issues };
}

// A package size, recurring demand or an alternative count is not a definite order.
const rateOrChoice =
  /每 *(?:一|个|個)? *(?:箱|盒|包|套|组|組|卷|月|周|年|天)|\/ *(?:箱|盒|包|套|组|組|卷|月|周|年|天)|(?:\b(?:PER|EACH) +|\/ *)(?:BOX|CARTON|CASE|PACK|KIT|SET|ROLL|DAY|WEEK|MONTH|YEAR)\b|(?:\d|件|台|个|只|套|箱|盒|包|PCS?\b|PIECES?\b|UNITS?\b|SETS?\b|EA\b) *(?:\bOR\b|或) *\d/;

// Extract all explicitly associated amounts from a line with model spans already masked.
export function readAmounts(gap) {
  const amounts = [];
  // Commas separating fields are independent from thousands separators.
  const text = foldPlurals(clean(gap))
    .replace(/\b\d+(?:\.\d+)? *[-/] *\d+(?:\.\d+)? *(?:KHZ|HZ|VAC|VDC|V|RPM|KW|MA)\b/g, ' ')
    .replace(/,(?= |[A-Z]|$)/g, ' ')
    .replace(/(?<!\d),(?=\d)/g, ' ');
  for (const m of text.matchAll(explicit)) {
    if (!m[2] && !m[3] && !m[5] && !m[6]) continue;
    const start = m.index + m[1].length;
    const end = m.index + m[0].length;
    const n = number(m[4]);
    const invalid = !validQty(n) || range.test(text.slice(Math.max(0, start - 14), end + 10));
    amounts.push({
      start,
      end,
      qty: invalid ? null : n,
      unit: normalizeUnit(m[5]),
      issues: invalid ? ['invalidQty'] : [],
    });
  }
  if (amounts.length && rateOrChoice.test(text)) return [empty('ambiguousQty')];
  return amounts;
}

function fromAmounts(list) {
  if (list.length !== 1) return empty(list.length ? 'ambiguousQty' : 'missingQty');
  const { qty, unit, issues } = list[0];
  return { qty, unit, issues: [...issues] };
}

export function assignQuantities(text, spans) {
  if (!spans.length) return [];
  const gaps = spans.map((s, i) => text.slice(i ? spans[i - 1].end : 0, s.start));
  gaps.push(text.slice(spans.at(-1).end));
  const amounts = gaps.map(readAmounts);
  if (spans.length === 1) {
    const all = amounts.flat();
    if (all.length) return [fromAmounts(all)];
    // A bare trailing integer is useful for pasted lists, but cannot be trusted as a quantity.
    const bare = gaps[1].trim().match(/^(?:[,;:|] *)?([1-9]\d{0,7})$/);
    if (bare) return [{ qty: Number(bare[1]), unit: '', issues: ['bareQty'] }];
    const invalid = gaps.some(g => range.test(g) || /(?:QTY|数量) *[:=]? *[-+0-9]/.test(g));
    return [empty(invalid ? 'invalidQty' : 'missingQty')];
  }
  // Multiple models require a complete, consistent orientation. Never copy one total to several lines.
  if (!amounts[0].length && amounts.slice(1).every(a => a.length === 1))
    return amounts.slice(1).map(fromAmounts);
  if (!amounts.at(-1).length && amounts.slice(0, -1).every(a => a.length === 1))
    return amounts.slice(0, -1).map(fromAmounts);
  const ambiguous = amounts.some(a => a.length);
  return spans.map(() => empty(ambiguous ? 'ambiguousQty' : 'missingQty'));
}
