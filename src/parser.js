import { clean, joinModelBlocks, normalizeModel, findBrands, canonicalBrand } from './normalize.js';
import { matchRule, needsOptionCheck, hasLookalike } from './rules.js';
import {
  assignQuantities,
  readQtyCell,
  normalizeUnit,
  validQty,
  foldPlurals,
  knownUnit,
} from './quantity.js';

export const limits = {
  rows: 10000,
  length: 2000000,
  line: 4096,
  items: 20000,
  columns: 256,
  cells: 150000,
};
export class ParseError extends Error {
  constructor(code, line = 0) {
    super(code);
    this.name = 'ParseError';
    this.code = code;
    this.line = line;
  }
}

const tokenPattern = /[A-Z0-9]+(?:[-./_+#][A-Z0-9]+)*/g;
const ignore =
  /^(?:(?:[0-9.]+(?:V(?:AC|DC)?|VAC|VDC|VOLT[S]?|MA|A|W|KW|MW|HZ|KHZ|MHZ|RPM|M|FT|KG|G|CM|MM|BIT|MB|GB|PIN|P|HP|KVA|PH|PHASE|AMP|AMPS|PCS?|EA|NOS|SETS?|UNITS?|PAIRS?|BOXES|PACKS?|ROLLS?|DAYS?|WEEKS?|USD|EUR|RMB|CNY))|(?:AC|DC|IP|DI|DO|AI|AO|USD|CNY|EUR|RMB|ISO|DIN|EN|QTY|REV|VER|V|X|S\/N|ITEM|LINE)[./-]?[0-9.]+V?|(?:RFQ|PO|PI|SO|INV|ORDER|QUOTE|REF|INQUIRY|REQ|TEL|FAX|PHONE|VAT|DATE|ZIP|MOQ|LOT|ID|HS|SN)[-_/#]?\d[\w./-]*|(?:19|20)\d\d[-./]\d{1,2}[-./]\d{1,2}|(?:S7|S5)-\d{3,4}|\d+\/\d+(?:HZ|V|VAC|VDC)|[1-9]\d?PHASE|[0-9.]+X[0-9.]+(?:X[0-9.]+)?(?:MM|CM)?|[0-9.]+(?:VAC|VDC|V|KW|HZ)\/[0-9.]+(?:VAC|VDC|V|KW|HZ))$/;
// Common technical attributes in descriptions, matched only as whole tokens.
const specification =
  /^(?:\d+(?:PCS?|PIECES?|UNITS?|SETS?)\/(?:BOX|CARTON|CASE|PACK|KIT|SET|ROLL|DAY|WEEK|MONTH|YEAR)|RS-?(?:232|422|485)(?:\/(?:RS-?)?(?:232|422|485))*|USB[123](?:\.\d)?|S(?:US|S)(?:201|304|316|430)L?|NEMA-?(?:8|11|14|17|23|24|34|42)|IP\d{2}(?:\/IP\d{2})+|\d+(?:\.\d+)?(?:L|ML|PIECES?|KITS?|BOX|PRS?|METERS?|METRES?)|\d+(?:\.\d+)?[-/]\d+(?:\.\d+)?(?:KHZ|HZ|VAC|VDC|V|RPM|KW|MA))$/;
const indicator =
  /(?:^|[^A-Z0-9])(?:P\/?N|MPN|PART(?: +(?:NO|NUMBER))?|MODEL|TYPE|SKU|型号|料号|订货号)[. #:=]*$/;
const separator = /[;；、|\n]/;
const once = parts => [...new Set(parts.filter(Boolean))];

function prepare(value) {
  // Remove non-product spans before tokenization. Keep the original row separately for review.
  const cleaned = foldPlurals(
    clean(
      String(value).replace(/([A-Za-z0-9./-]{4,})x(\d{1,5})(?=$|[^A-Za-z0-9])/g, (all, model, n) =>
        matchRule(normalizeModel(model)) ? model + ' ×' + n : all
      )
    )
  )
    .replace(/[0-9]+(?:[.,]\d+)? *\/ *(?:PCS?|EACH|EA|SETS?|UNITS?)\b/g, ' ')
    .replace(/(?:HTTPS?:\/\/|WWW\.)[^\s，。；;]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/g, ' ')
    .replace(
      /(?:^|[^A-Z0-9])(?:S\/N|SERIAL(?: NO| NUMBER)?|序列号) *[.:#]* *[A-Z0-9][A-Z0-9./_-]*/g,
      ' '
    )
    .replace(
      /(?:^|[^A-Z0-9])(?:(?:WECHAT|WHATSAPP|TELEGRAM|SKYPE|MOBILE|PHONE|TEL|FAX|联系方式|微信号?|手机号?|电话)(?![A-Z0-9])(?: +(?:NO\.?|ID|NUMBER))? *[:=#]? *|(?:RFQ|P\.?O\.?|INQUIRY|ORDER|REFERENCE|REF)(?: +(?:NO\.?|ID|NUMBER) *[:=#]? *| *[:=#] *)|(?:订单号|询价号|单据编号) *[:=#]? *)@?\+?[A-Z0-9][A-Z0-9_.+/-]*/g,
      ' '
    )
    .replace(/(?:^|\s)@[A-Z0-9][A-Z0-9_.-]*/g, ' ')
    .replace(/\b(?:19|20)\d\d[-./]\d{1,2}[-./]\d{1,2}\b/g, ' ')
    .replace(/\b((?:MY|LY)[1234][A-Z0-9-]*) +(\d{1,3}(?:\/\d{1,3})?) *V *(DC|AC)\b/g, '$1 $3$2V')
    .replace(/\b((?:MY|LY)[1234][A-Z0-9-]*) +(DC|AC) +(\d{1,3}(?:\/\d{1,3})?) *V\b/g, '$1 $2$3V')
    .replace(/\bCPU +(?:1[25]\d\d[A-Z]?|[34]\d\d[A-Z]?)(?= |$)/g, ' ');
  return joinModelBlocks(cleaned)
    .replace(
      /(^|[^A-Z0-9])((?:MR|FR|FX[0-9][A-Z]*|CP[12][A-Z]|E[23][A-Z]|PZ|FS|CX|17[0-9]{2}) *(?:- *[A-Z0-9.]+ *){1,4})/g,
      (all, before, block) => {
        const candidate = block.trim().replaceAll(' ', '');
        return matchRule(candidate) ? before + candidate + (block.endsWith(' ') ? ' ' : '') : all;
      }
    )
    .replace(/(?<=[A-Z0-9]) - (?=[A-Z0-9])/g, ' ')
    .replace(/(FX[0-9][A-Z]*-\d+[ME][RT][A-Z0-9]*) *\/ *([A-Z]{1,5})(?=$|[^A-Z0-9])/g, '$1/$2')
    .replace(/(^|[^A-Z0-9/_+.#-])(\d{1,6})X(?=[A-Z0-9][A-Z0-9./-]{4})/g, '$1$2X ')
    .replace(/([A-Z0-9./-]{4,})X(\d{1,5})(?=$|[^A-Z0-9])/g, (all, model, n) =>
      !matchRule(normalizeModel(all)) && matchRule(normalizeModel(model)) ? model + ' X' + n : all
    );
}

function maybeCode(token, explicit) {
  if (token.length > 80 || token.length < 3 || !/\d/.test(token)) return false;
  if (ignore.test(token) || specification.test(token) || /^(?:\d+[-./]){1,4}\d+$/.test(token))
    return false;
  if (explicit && /^\d{4,20}$/.test(token)) return true;
  if (!/[A-Z]/.test(token)) return false;
  if (explicit) return true;
  return (
    token.length >= 5 &&
    /[A-Z]{2,}|[A-Z][0-9][A-Z]|^[0-9]{3,}-[A-Z]/.test(token) &&
    (/[./_#-]/.test(token) || /\d{2,}/.test(token))
  );
}

function spansOf(text, context) {
  const spans = [];
  const hints = findBrands(text);
  for (const m of text.matchAll(tokenPattern)) {
    const start = m.index;
    if (start < (spans.at(-1)?.end || 0)) continue;
    let end = start + m[0].length;
    const tail = text.slice(end);
    const extra = /^E[23][A-Z]-/.test(m[0])
      ? tail.match(/^ \d{1,3}(?:\.\d+)?M(?![A-Z0-9])/)
      : /^(?:MY|LY)[1234]/.test(m[0])
        ? tail.match(/^ (?:AC|DC)\d{1,3}(?:\/\d{1,3})?V?(?![A-Z0-9])/)
        : null;
    if (extra) end += extra[0].length;
    const original = text.slice(start, end);
    const model = normalizeModel(original);
    const rule = matchRule(model);
    const local = context.catalog?.get(model);
    const labeled = indicator.test(text.slice(0, start));
    // Numbers in ordinary prose are often prices, years or counts. A numeric part
    // needs a part label, a dedicated column, or an exact catalog/rule match.
    if (!local && !rule && !labeled) {
      if (/^\d+$/.test(model) && !(context.designated && text === model)) continue;
      if (/^(?:QTY|Q\.TY|QUANTITY|QUANT)\.?\d/.test(model) && readQtyCell(model).qty) continue;
    }
    if (
      !rule &&
      !local &&
      !maybeCode(model, labeled || context.designated || !!context.brand || hints.length > 0)
    )
      continue;
    if (!rule && !local && hints.some(h => start === h.start && end === h.end)) continue;
    const issues = [];
    if (!local && !rule) {
      issues.push('unmatched');
      if (hasLookalike(model)) issues.push('confusable');
    }
    if (rule?.id === 'om-relay' && !extra) issues.push('coil');
    if (rule && needsOptionCheck(rule.id, model)) issues.push('suffix');
    if (rule && !extra && /^[-/_+#]/.test(tail)) {
      issues.push('suffix');
      if (/^- /.test(tail)) end++;
    }
    if (rule && local && clean(rule.brand) !== clean(local.brand)) issues.push('catalogConflict');
    spans.push({ model, original, start, end, rule, local, issues });
  }
  return { spans, hints };
}

function extractSegment(input, context) {
  const text = prepare(input).replace(/[A-Z0-9./_#-]+(?:\+[A-Z0-9./_#-]+)+/g, code => {
    const parts = code.split('+');
    return parts.every(c => matchRule(normalizeModel(c)) || context.catalog?.has(c))
      ? parts.join(' + ')
      : code;
  });
  const { spans, hints } = spansOf(text, context);
  const amounts = assignQuantities(text, spans);
  const globalHints = once(hints.map(h => h.brand));
  return spans.map((s, i) => {
    const prior = spans[i - 1]?.end || 0;
    const between = hints.filter(h => h.start >= prior && h.end <= s.start).map(h => h.brand);
    const aliases =
      spans.length === 1
        ? globalHints
        : between.length
          ? between
          : globalHints.length === 1 && hints.length === 1 && i === 0
            ? globalHints
            : [];
    const supplied = once([context.brand, ...aliases]);
    const inferred = s.local?.brand || s.rule?.brand;
    const brand = inferred || supplied[0] || '';
    const issues = [...s.issues];
    if (supplied.some(a => clean(a) !== clean(brand))) issues.push('brandConflict');
    const kind = s.local?.kind || s.rule?.kind || 'other';
    const family = s.rule?.family || '';
    const method = s.local ? 'catalog' : s.rule ? 'pattern' : 'candidate';
    return {
      model: s.model,
      original: s.original,
      brand,
      kind,
      family,
      method,
      rule: s.rule?.id || '',
      hints: supplied,
      issues,
      amount: amounts[i],
    };
  });
}

function parseRow(entry, catalog) {
  const { input, brand, designated, qty, unit, formula, raw, line, sheet } = entry;
  const ctx = { brand: canonicalBrand(brand), catalog, designated };
  let parts = String(input ?? '')
    .split(separator)
    .filter(s => s.trim());
  // Do not detach a quantity field after a separator from a lone model.
  let items = parts.flatMap(s => extractSegment(s, ctx));
  if (parts.length > 1 && items.length === 1) {
    const joint = extractSegment(parts.join(' '), ctx);
    if (joint.length === 1) items = joint;
  }
  if (
    items.length === 0 &&
    designated &&
    prepare(input).trim() === clean(input) &&
    /^[A-Z0-9][A-Z0-9._+#/-]{1,79}$/.test(clean(input)) &&
    /\d/.test(clean(input))
  ) {
    const code = normalizeModel(input);
    const local = catalog?.get(code);
    items.push({
      model: code,
      original: String(input),
      brand: local?.brand || ctx.brand,
      kind: local?.kind || 'other',
      family: '',
      rule: '',
      method: local ? 'catalog' : 'candidate',
      hints: once([ctx.brand]),
      issues: local ? (ctx.brand && ctx.brand !== local.brand ? ['brandConflict'] : []) : ['unmatched'],
      amount: { qty: null, unit: '', issues: ['missingQty'] },
    });
  }
  const alternative = items.length > 1 && /\bOR\b|或/.test(clean(input));
  return items.map(({ amount, ...item }) => {
    let use = amount;
    if (qty !== undefined && (clean(qty) || amount.qty == null)) {
      const cell = readQtyCell(qty, unit);
      if (items.length > 1 && clean(qty)) {
        use = { qty: null, unit: cell.unit, issues: ['ambiguousQty'] };
      } else {
        use = cell;
        if (
          amount.qty != null &&
          (amount.qty !== cell.qty || (amount.unit && cell.unit && amount.unit !== cell.unit))
        ) {
          use.issues.push('qtyConflict');
        }
        if (!cell.unit && cell.qty === amount.qty) use.unit = amount.unit;
      }
    } else if (unit) {
      const u = normalizeUnit(unit);
      if (u && !knownUnit(u)) use.issues.push('unfamiliarUnit');
      if (amount.unit && amount.unit !== u) use.issues.push('unitConflict');
      use.unit = u;
    }
    const fractional =
      use.qty !== null && !Number.isInteger(use.qty) && !['m', 'kg', ''].includes(use.unit);
    const issues = once([
      ...item.issues,
      ...use.issues,
      formula && 'formula',
      entry.hidden && 'hidden',
      entry.ambiguous && 'multiColumn',
      entry.unitConflict && 'unitConflict',
      alternative && 'alternative',
      fractional && 'fraction',
    ]);
    return {
      ...item,
      qty: use.qty,
      unit: use.unit,
      issues,
      line,
      sheet: sheet || '',
      raw,
      edited: false,
    };
  });
}

// Never attach a row-level purchase amount to an incidental mention in a second column.
function checkSupplement(entry, hits, catalog) {
  if (hits.some(h => h.method !== 'candidate')) return;
  const seen = new Set(hits.map(h => h.model));
  for (const [input, formula] of [
    [entry.extraTitle, entry.titleFormula],
    [entry.supplement, entry.extraFormula],
  ]) {
    if (!input || input === entry.input) continue;
    const extra = parseRow(
      {
        ...entry,
        input,
        raw: input,
        designated: false,
        qty: undefined,
        unit: '',
        formula: formula || /^[=+@]/.test(input.trim()),
      },
      catalog
    );
    for (const hit of extra) {
      if (hit.method === 'candidate' || seen.has(hit.model)) continue;
      seen.add(hit.model);
      hit.issues.unshift('supplemental');
      hits.push(hit);
    }
  }
}

export function parseEntries(entries, options = {}) {
  const items = [],
    skipped = [];
  let chars = 0;
  if (entries.length > limits.rows) throw new ParseError('tooManyRows');
  for (const entry of entries) {
    if (!entry.raw?.trim() && !entry.supplement) continue;
    const extraLength = entry.supplement?.length || 0;
    chars += entry.raw.length + extraLength;
    if (chars > limits.length) throw new ParseError('tooLong');
    if (entry.raw.length > limits.line || extraLength > limits.line)
      throw new ParseError('lineLong', entry.line);
    const hits = parseRow(entry, options.catalog);
    checkSupplement(entry, hits, options.catalog);
    if (!hits.length)
      skipped.push({
        line: entry.line,
        sheet: entry.sheet || '',
        raw: entry.raw,
        reason: entry.formula ? 'formula' : 'noModel',
      });
    for (const hit of hits) {
      if (items.length >= limits.items) throw new ParseError('tooManyItems');
      items.push({ id: items.length + 1, ...hit });
    }
  }
  return { items, skipped };
}

export function parseText(text, options = {}) {
  if (typeof text !== 'string') throw new TypeError('Expected a string');
  if (text.length > limits.length) throw new ParseError('tooLong');
  const entries = text.split(/\r\n?|\n/).map((raw, i) => ({ raw, input: raw, line: i + 1 }));
  if (entries.length && entries.at(-1).raw === '') entries.pop();
  return parseEntries(entries, options);
}

export function groupKey(item) {
  return JSON.stringify([clean(item.brand), normalizeModel(item.model), normalizeUnit(item.unit)]);
}

export function summarize(items) {
  const map = new Map();
  for (const item of items) {
    if (item.excluded || item.issues.length || !validQty(item.qty) || !item.model || !item.brand)
      continue;
    const key = groupKey(item);
    if (!map.has(key))
      map.set(key, {
        model: item.model,
        brand: item.brand,
        kind: item.kind,
        unit: item.unit,
        qty: 0,
        ids: [],
        lines: [],
      });
    const row = map.get(key);
    // Fixed six decimal places, with an exact integer accumulator even for long orders.
    row.qty = BigInt(row.qty) + BigInt(Math.round(item.qty * 1e6));
    row.ids.push(item.id);
    row.lines.push((item.sheet ? item.sheet + '!' : '') + item.line);
  }
  return Array.from(map.values(), row => ({ ...row, qty: Number(row.qty) / 1e6 }));
}
