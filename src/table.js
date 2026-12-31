import { clean, canonicalBrand, normalizeModel } from './normalize.js';
import { normalizeUnit } from './quantity.js';
import { limits, ParseError, parseText, parseEntries } from './parser.js';

export function decodeText(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > 10 * 1024 * 1024) throw new ParseError('fileSize');
  const utf16 =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : '';
  let text;
  try {
    text = new TextDecoder(utf16 || 'utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      text = new TextDecoder('gb18030', { fatal: true }).decode(bytes);
    } catch {
      throw new ParseError('encoding');
    }
  }
  if (text.includes('\0')) throw new ParseError('encoding');
  return text;
}

// Quoted fields may contain delimiters, escaped quotes and newlines. Preserve physical start lines.
export function readDelimited(input, separator = ',') {
  if (input.length > limits.length) throw new ParseError('tooLong');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rows = [];
  let cells = [],
    value = '',
    quoted = false,
    line = 1,
    first = 1,
    count = 0,
    closed = false;
  function add() {
    if (cells.length >= limits.columns || ++count > limits.cells)
      throw new ParseError('tooManyCells', first);
    cells.push(value);
    value = '';
    closed = false;
  }
  function done() {
    add();
    if (cells.some(c => c.trim())) rows.push({ cells, line: first });
    if (rows.length > limits.rows + 1) throw new ParseError('tooManyRows');
    cells = [];
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        value += char;
        if (char === '\n') line++;
      }
    } else if (char === separator) add();
    else if (char === '\n') {
      done();
      first = ++line;
    } else if (char === '"' && !value) quoted = true;
    else if (closed && char !== ' ') throw new ParseError('malformedCsv', first);
    else if (!closed) value += char;
  }
  if (quoted) throw new ParseError('malformedCsv', first);
  if (value || cells.length || closed) done();
  return rows;
}

const qtyHeading =
  /^(?:数量|采购数量(?:及单位|和单位)?|数量及单位|数量和单位|需求数量|询价数量|订购数量|订货数量|要求数量|需求量|用量|qty(?:and)?unit|quantity(?:and)?unit|qty|quantity|qtyreqd|requestedqty|requiredqty|orderqty)(pcs?|pieces?|ea|units?|sets?|pairs?|kits?|box(?:es)?|packs?|rolls?|kg|m|个|只|件|台|块|支|片|套|套件|组|对|双|箱|盒|包|卷|米|千克|公斤)?$/;
const headers = {
  model:
    /^(?:型号|型号或料号|品牌或型号|型号或系列|料号或型号|型号规格|规格型号|产品型号|订货型号|设备型号|物料型号|订货号|产品编号|零件号|原厂型号|料号|货号|规格|mpn|pn|modelpart(?:no|number)|part(?:no|number)model|model(?:no|number|code)?|manufacturerpart(?:no|number)|part(?:no|num|number|code|id)|catalog(?:ue)?(?:no|number)|orderno|orderingcode|ordercode|reference|sku|part|itemcode|品番)$/,
  brand:
    /^(?:品牌|指定品牌|制造商|厂商|厂家|生产厂家|厂牌|品牌名称|brand|manufacturer|make|vendor|mfr|mfg)$/,
  qty: qtyHeading,
  unit: /^(?:单位|计量单位|数量单位|采购单位|uom|unit|units|unitofmeasure)$/,
  desc: /^(?:需求标题|求购产品|询价标题|producttitle|requesttitle|产品描述|描述|物料描述|品名|名称|物料名称|商品名称|品名规格|产品名称|详细描述|项目描述|型号描述|description|itemdescription|productdescription|product|materialdescription|details|itemname|name|specification)$/,
  kind: /^(?:类别|产品类别|分类|category|kind|type)$/,
};
const headerKey = value =>
  clean(value)
    .toLowerCase()
    .replace(/[\s&._()[\]#:/\\’'’-]/g, '');

const metadataHeading =
  /^(?:email(?:address)?|mail|phone|tel|contact(?:name)?|buyer|customer|price|unitprice|notes?|remarks?|邮箱|电话|联系方式|联系人|客户|买家|单价|报价|备注)$/;
export function detectColumns(rows) {
  let best = { start: 0, model: -1, brand: -1, qty: -1, unit: -1, desc: -1, kind: -1, header: -1 };
  let score = 0;
  for (let index = 0; index < Math.min(20, rows.length); index++) {
    const found = {},
      ambiguous = new Set();
    rows[index].cells.forEach((cell, j) => {
      const key = headerKey(cell);
      for (const [k, pattern] of Object.entries(headers)) {
        if (!pattern.test(key)) continue;
        if (Object.hasOwn(found, k)) {
          if (['model', 'qty', 'unit', 'brand'].includes(k)) ambiguous.add(k);
        } else found[k] = j;
      }
    });
    if (found.model == null && found.desc == null) continue;
    // A generic name next to a model may be a contact, not a product description.
    if (
      found.model != null &&
      found.desc != null &&
      /^(?:name|名称)$/.test(headerKey(rows[index].cells[found.desc]))
    )
      delete found.desc;
    const metadata = rows[index].cells.some(s => metadataHeading.test(headerKey(s)));
    const points = (found.model != null ? 3 : 0) + Object.keys(found).length;
    if (
      points <= score ||
      (Object.keys(found).length === 1 && rows[index].cells.length > 1 && !metadata)
    )
      continue;
    score = points;
    best = {
      start: index + 1,
      header: index,
      model: -1,
      brand: -1,
      qty: -1,
      unit: -1,
      desc: -1,
      kind: -1,
      ambiguous: [...ambiguous],
      ...found,
    };
  }
  return best;
}

export function guessSeparator(text) {
  const sample = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/, 12)
    .filter(Boolean);
  if (sample.some(s => s.includes('\t'))) return '\t';
  let winner = ',',
    max = 0;
  for (const sep of [',', ';', '|']) {
    const scores = sample.map(s => s.split(sep).length - 1);
    const points = scores.filter(x => x > 0).length * 2 + scores.reduce((a, x) => a + Math.min(x, 6), 0);
    if (points > max) {
      winner = sep;
      max = points;
    }
  }
  return winner;
}

function checkMapping(map) {
  const selected = ['brand', 'model', 'qty', 'unit', 'supplement'].map(k => map[k]).filter(n => n >= 0);
  if (map.supplement >= 0 && !(map.model >= 0 || map.desc >= 0)) throw new ParseError('needPrimary');
  if (map.desc >= 0 && map.model < 0) selected.push(map.desc);
  if (new Set(selected).size !== selected.length) throw new ParseError('duplicateColumn');
}

// Keep only product fields in the review and export text when the user has mapped the table.
export function mappedCells(cells, map) {
  if (!(map.model >= 0 || map.desc >= 0)) return cells;
  const indexes = new Set([map.model, map.desc, map.brand, map.qty, map.unit]);
  return cells.filter((_, i) => indexes.has(i));
}

export function parseTable(rows, options = {}) {
  const map = options.mapping || detectColumns(rows);
  checkMapping(map);
  const heading = map.header >= 0 && map.qty >= 0 ? rows[map.header]?.cells[map.qty] : '';
  const defaultUnit = normalizeUnit(headerKey(heading).match(qtyHeading)?.[1]);
  const entries = rows.slice(map.start).map(row => {
    const { cells, line, formulas = [] } = row;
    const get = k => (map[k] >= 0 ? String(cells[map[k]] ?? '').trim() : undefined);
    const model = get('model');
    const rowUnit = get('unit');
    const description = get('desc');
    const code = description && /^(?:N\/?A|TBD|NONE|未注明|未填写|-)$/.test(clean(model)) ? '' : model;
    const selected = cells.map((v, i) => ([map.brand, map.qty, map.unit].includes(i) ? '' : v));
    // A missing description must never redirect extraction to contact, price or reference columns.
    const input = code || description || (map.model >= 0 || map.desc >= 0 ? '' : selected.join(' '));
    const raw = mappedCells(cells, map).join(' | ');
    const formula =
      /^[=+@]/.test(input.trim()) ||
      formulas.some(
        i =>
          !(map.model >= 0 || map.desc >= 0) ||
          [map.model, map.qty, map.brand, map.unit, map.desc].includes(i)
      );
    return {
      line,
      sheet: options.sheet || '',
      input,
      raw,
      designated: !!code,
      supplement: get('supplement'),
      extraTitle: map.supplement >= 0 && map.desc !== map.supplement && code ? description : '',
      titleFormula: formulas.includes(map.desc),
      extraFormula: formulas.includes(map.supplement),
      formula,
      hidden: !!row.hidden,
      ambiguous: !!map.ambiguous?.length,
      brand: get('brand'),
      qty: get('qty'),
      unit: rowUnit || defaultUnit,
      unitConflict: !!(rowUnit && defaultUnit && normalizeUnit(rowUnit) !== defaultUnit),
    };
  });
  return { ...parseEntries(entries, options), mapping: map };
}

// Auto-detect spreadsheet pastes. A comma in normal prose is not sufficient evidence of a table.
export function parse(input, options = {}) {
  if (typeof input !== 'string') throw new TypeError('Expected a string');
  if (input.length > limits.length) throw new ParseError('tooLong');
  if (options.format === 'text') return parseText(input, options);
  const tabular = ['csv', 'tsv'].includes(options.format);
  if (tabular || /[\t,;|]/.test(input)) {
    const sep = options.format === 'tsv' ? '\t' : guessSeparator(input);
    let rows;
    try {
      rows = readDelimited(input, sep);
    } catch (e) {
      if (tabular || sep === '\t') throw e;
    }
    if (rows && (tabular || sep === '\t' || detectColumns(rows).header >= 0))
      return parseTable(rows, options);
  }
  return parseText(input, options);
}

// Dictionaries contain plain values only. They cannot install code or regular expressions.
export function makeCatalog(rows) {
  const mapping = detectColumns(rows);
  if (mapping.brand < 0 || mapping.model < 0) throw new ParseError('catalogHeader');
  const result = new Map();
  for (const { cells, line, formulas = [] } of rows.slice(mapping.start)) {
    const model = normalizeModel(cells[mapping.model]);
    const brand = canonicalBrand(cells[mapping.brand]);
    const kind = String(cells[mapping.kind] || '').trim();
    if (!model && !brand && !kind) continue;
    if (
      !/^[A-Z0-9][-A-Z0-9./+#_]{1,79}$/.test(model) ||
      !brand ||
      brand.length > 70 ||
      kind.length > 60 ||
      formulas.length
    )
      throw new ParseError('catalogRow', line);
    if (result.has(model)) throw new ParseError('catalogDuplicate', line);
    result.set(model, { brand, kind });
  }
  if (!result.size) throw new ParseError('emptyFile');
  return result;
}
