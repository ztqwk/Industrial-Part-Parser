import { openZip, zipFiles } from './archive.js';
import { ParseError, limits } from './parser.js';

const elements = (parent, tag) => Array.from(parent.getElementsByTagNameNS('*', tag));
const first = (parent, tag) => parent.getElementsByTagNameNS('*', tag)[0];
function xmlDoc(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new ParseError('badXlsx');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (first(doc, 'parsererror')) throw new ParseError('badXlsx');
  return doc;
}
const unescapeExcel = s =>
  s.replace(/_x([0-9a-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
function readString(node) {
  return unescapeExcel(
    elements(node, 't')
      .filter(t => t.parentNode.localName !== 'rPh')
      .map(t => t.textContent)
      .join('')
  );
}
export function columnName(i) {
  let name = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
function columnIndex(ref) {
  const letters = ref.match(/^[A-Z]+/i)?.[0].toUpperCase() || '';
  let n = 0;
  for (const letter of letters) n = n * 26 + letter.charCodeAt(0) - 64;
  return n - 1;
}

function worksheet(data, strings) {
  const rows = [];
  let populated = 0,
    previous = 0,
    chars = 0;
  const sheetData = first(data, 'sheetData');
  if (!sheetData) throw new ParseError('badXlsx');
  for (const row of elements(sheetData, 'row')) {
    const line = Number(row.getAttribute('r') || previous + 1);
    if (!Number.isInteger(line) || line <= previous || line > 1048576) throw new ParseError('badXlsx');
    previous = line;
    const cells = [],
      formulas = [];
    let nextColumn = 0;
    for (const c of elements(row, 'c')) {
      const idx = c.hasAttribute('r') ? columnIndex(c.getAttribute('r')) : nextColumn;
      if (idx < nextColumn || idx > 16383) throw new ParseError('badXlsx');
      nextColumn = idx + 1;
      const type = c.getAttribute('t'),
        raw = first(c, 'v')?.textContent || '';
      let value = raw;
      if (first(c, 'f') || type === 'e') formulas.push(idx);
      if (type === 's') {
        if (!/^\d+$/.test(raw) || +raw >= strings.length) throw new ParseError('badXlsx');
        value = strings[Number(raw)];
      } else if (type === 'inlineStr') value = readString(c);
      else if (type === 'str') value = unescapeExcel(raw);
      else if (type === 'b') value = ['1', 'true'].includes(raw) ? 'TRUE' : 'FALSE';
      if (value === '' && !first(c, 'f')) continue;
      if (idx >= limits.columns || ++populated > limits.cells)
        throw new ParseError('tooManyCells', line);
      chars += value.length;
      if (chars > limits.length) throw new ParseError('tooLong');
      // Never run a formula. Even a cached value must be explicitly reviewed.
      cells[idx] = value || '[formula]';
    }
    if (!cells.length) continue;
    if (rows.length > limits.rows) throw new ParseError('tooManyRows');
    rows.push({
      line,
      cells: Array.from(cells, v => v ?? ''),
      formulas,
      hidden: ['1', 'true'].includes(row.getAttribute('hidden')),
    });
  }
  return rows;
}

export async function openWorkbook(input) {
  try {
    const zip = openZip(input);
    const workbook = xmlDoc(await zip.read('xl/workbook.xml'));
    const rels = xmlDoc(await zip.read('xl/_rels/workbook.xml.rels'));
    const targets = new Map();
    for (const rel of elements(rels, 'Relationship')) {
      if (
        rel.getAttribute('TargetMode') === 'External' ||
        !rel.getAttribute('Type')?.endsWith('/worksheet')
      )
        continue;
      const value = rel.getAttribute('Target');
      if (!value || /[:\\]|\.\./.test(value)) throw new ParseError('badXlsx');
      const target = value.startsWith('/') ? value.slice(1) : 'xl/' + value.replace(/^\.\//, '');
      if (target.startsWith('xl/')) targets.set(rel.getAttribute('Id'), target);
    }
    const strings = zip.has('xl/sharedStrings.xml')
      ? elements(xmlDoc(await zip.read('xl/sharedStrings.xml')), 'si').map(readString)
      : [];
    const sheets = [];
    for (const sheet of elements(workbook, 'sheet')) {
      if (['hidden', 'veryHidden'].includes(sheet.getAttribute('state'))) continue;
      const id = Array.from(sheet.attributes).find(a => a.localName === 'id')?.value;
      if (!targets.has(id)) continue;
      const path = targets.get(id);
      sheets.push({
        name: sheet.getAttribute('name'),
        async read() {
          try {
            return worksheet(xmlDoc(await zip.read(path)), strings);
          } catch (e) {
            throw e instanceof ParseError ? e : new ParseError('badXlsx');
          }
        },
      });
    }
    if (!sheets.length) throw new ParseError('emptyFile');
    return sheets;
  } catch (e) {
    throw e instanceof ParseError ? e : new ParseError('badXlsx');
  }
}

const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
const main = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const escapeXml = v =>
  String(v)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/_x([0-9a-fA-F]{4})_/g, '_x005F_x$1_')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const styles =
  xml +
  `<styleSheet xmlns="${ns}">
<fonts count="2"><font><sz val="10"/><name val="Helvetica Neue"/></font><font><b/><sz val="10"/><color rgb="FF172B32"/><name val="Helvetica Neue"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDECE9"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function sheetXml(rows) {
  const cols = rows[0]
    .map((_, j) => {
      const measured = Math.max(
        ...rows.slice(0, 600).map(row => String(row[j] ?? '').replace(/[^\x00-\x7F]/g, 'aa').length)
      );
      return `<col min="${j + 1}" max="${j + 1}" width="${Math.min(70, Math.max(15, measured + 6))}" customWidth="1"/>`;
    })
    .join('');
  const body = rows
    .map((row, y) => {
      const cells = row
        .map((v, x) => {
          if (v == null || v === '') return '';
          const ref = columnName(x) + (y + 1);
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
          if (String(v).length > 32767) throw new ParseError('exportSize');
          // Inline strings also protect order codes with leading zeroes and untrusted text beginning with "=".
          const style =
            y === 0
              ? 1
              : ['单位', 'Unit', '来源行', 'Source row', 'Status', '状态'].includes(rows[0][x])
                ? 2
                : 0;
          return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${y + 1}" ht="${y ? 19 : 24}" customHeight="1">${cells}</row>`;
    })
    .join('');
  return (
    xml +
    `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${columnName(rows[0].length - 1)}${rows.length}"/></worksheet>`
  );
}

export function writeWorkbook(sheets) {
  const files = {};
  const links = [],
    titles = [],
    types = [];
  sheets.forEach(({ name, rows }, index) => {
    const id = index + 1,
      path = 'worksheets/sheet' + id + '.xml';
    links.push(`<Relationship Id="rId${id}" Type="${rel}/worksheet" Target="${path}"/>`);
    titles.push(`<sheet name="${escapeXml(name)}" sheetId="${id}" r:id="rId${id}"/>`);
    types.push(`<Override PartName="/xl/${path}" ContentType="${main}worksheet+xml"/>`);
    files['xl/' + path] = sheetXml(rows);
  });
  files['[Content_Types].xml'] =
    xml +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${main}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${main}styles+xml"/>${types.join('')}</Types>`;
  files['_rels/.rels'] =
    xml +
    `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  files['xl/workbook.xml'] =
    xml + `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${titles.join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] =
    xml +
    `<Relationships xmlns="${pkg}">${links.join('')}<Relationship Id="s" Type="${rel}/styles" Target="styles.xml"/></Relationships>`;
  files['xl/styles.xml'] = styles;
  return zipFiles(files);
}
