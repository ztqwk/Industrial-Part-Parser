import {
  readDelimited,
  detectColumns,
  decodeText,
  parseTable,
  guessSeparator,
  ParseError,
  parse,
  limits,
} from './index.js';
import { columnName, openWorkbook } from './xlsx.js';
import { t, l, message } from './language.js';
import { $, el, select, field, modal, error, previewTable } from './ui.js';

export async function readFile(file) {
  if (file.size > 10 * 1024 * 1024) throw new ParseError('fileSize');
  if (!file.size) throw new ParseError('emptyFile');
  const format = file.name.split('.').at(-1).toLowerCase();
  const buffer = await file.arrayBuffer();
  if (format === 'xlsx') return { file: file.name, sheets: await openWorkbook(buffer) };
  if (!['txt', 'csv', 'tsv'].includes(format)) throw new ParseError('unsupportedFile');
  const text = decodeText(buffer);
  if (!text.trim()) throw new ParseError('emptyFile');
  if (format === 'txt') return { text };
  const separator = format === 'tsv' ? '\t' : guessSeparator(text);
  const rows = readDelimited(text, separator);
  return { file: file.name, sheets: [{ name: '', read: async () => rows }] };
}

export function parseSource(source, catalog) {
  if (!source.rows) return parse(source.text, { catalog });
  return parseTable(source.rows, {
    mapping: source.mapping,
    catalog,
    sheet: source.sheets[source.index].name,
  });
}

export function mapFile(source, catalog, onImport) {
  let rows = [],
    mapping,
    index = source.index ?? 0,
    revision = 0;
  const body = modal(t('核对表格列', 'Check columns'), {
    wide: true,
    submit: t('导入并识别', 'Import and parse'),
    onSave() {
      const data = { ...source, index, rows, mapping };
      const result = parseSource(data, catalog);
      if (!result.items.length && !result.skipped.length) throw new ParseError('emptyFile');
      onImport(data, result);
    },
  });
  const filename = el('strong', '', source.file);
  const sheet = select(
    'sheet',
    source.sheets.map((s, i) => [i, s.name || 'CSV / TSV']),
    index
  );
  const content = el('div', 'notices');
  body.append(filename);
  if (source.sheets[0].name)
    body.append(
      field(t('工作表（每次导入一张可见表）', 'Worksheet (one visible sheet at a time)'), sheet)
    );
  body.append(content);
  function paint() {
    content.replaceChildren();
    if (!rows.length) {
      error(message(new ParseError('emptyFile')), 'modalError');
      return;
    }
    const width = rows.reduce((max, row) => Math.max(max, row.cells.length), 0);
    const headerChoices = [[-1, t('没有表头', 'No header')]];
    for (const [i, row] of rows.slice(0, 50).entries()) {
      headerChoices.push([
        i,
        t('第 ' + row.line + ' 行', 'Row ' + row.line) +
          '  ·  ' +
          row.cells.filter(Boolean).join(' / ').slice(0, 72),
      ]);
    }
    const header = select('headerRow', headerChoices, mapping.header);
    const fields = el('div', 'fields', field(t('表头所在行', 'Header row'), header, true));
    header.onchange = () => {
      const at = Number(header.value);
      const detected = detectColumns(at >= 0 ? [rows[at]] : []);
      mapping = { ...detected, header: at, start: at + 1 };
      paint();
    };
    const example = rows[mapping.header < 0 ? 0 : mapping.header]?.cells || [];
    const columns = Array.from({ length: width }, (_, i) => [
      i,
      columnName(i) + (example[i] ? ' · ' + example[i].slice(0, 45) : ''),
    ]);
    for (const key of ['model', 'qty', 'brand', 'unit']) {
      const opts = [
        [-1, key === 'model' ? t('整行扫描', 'Scan row') : t('自动识别', 'Auto')],
        ...columns,
      ];
      const control = select('map-' + key, opts, mapping[key]);
      if (key === 'model' && mapping.model < 0 && mapping.desc >= 0)
        control.value = String(mapping.desc);
      control.onchange = () => {
        mapping[key] = +control.value;
        if (key === 'model') mapping.desc = -1;
        if (mapping.ambiguous) mapping.ambiguous = mapping.ambiguous.filter(k => k !== key);
        showNotice();
      };
      fields.append(field(l(key), control));
    }
    const extra = select(
      'map-supplement',
      [[-1, t('不补查', 'Off')], ...columns],
      mapping.supplement ?? -1
    );
    fields.append(
      field(t('未命中时补查一列（可选）', 'Extra column for missed parts (optional)'), extra, true)
    );
    extra.onchange = () => {
      mapping.supplement = Number(extra.value);
      showNotice();
    };
    const note = el('div', 'notice');
    function showNotice() {
      const lines = [];
      if (
        mapping.supplement >= 0 &&
        mapping.desc >= 0 &&
        mapping.model >= 0 &&
        mapping.desc !== mapping.supplement
      )
        lines.push(
          t(
            '同时补查已映射的描述列 ' + columnName(mapping.desc) + '。',
            'Also checks the mapped description in ' + columnName(mapping.desc) + '.'
          )
        );
      if (mapping.supplement >= 0)
        lines.push(
          t(
            '只补查规则或字典命中的型号，全部待复核，不沿用数量列。请选产品描述，避免包含客户信息。',
            'Only rule and catalog matches are added for review. The quantity column is ignored. Choose a description without personal information.'
          )
        );
      if (mapping.ambiguous?.length)
        lines.push(
          t('多列可用，请重新指定', 'Choose among repeated columns') +
            ' ' +
            mapping.ambiguous.map(l).join(' / ')
        );
      if (mapping.header < 0)
        lines.push(
          t(
            '没有检测到表头，建议手动指定型号和数量列。',
            'No header. Assign part number and quantity columns if available.'
          )
        );
      if (rows.some(row => row.hidden))
        lines.push(t('包含隐藏行，将标为待复核。', 'Hidden rows are flagged for review.'));
      if (rows.some(row => row.formulas?.length))
        lines.push(t('不执行公式，请核对保存的数值。', 'Formulas will not run. Check saved values.'));
      note.hidden = !lines.length;
      note.textContent = lines.join(' ');
    }
    showNotice();
    const preview = [
      ['#', ...columns.map(([i]) => columnName(i))],
      ...rows
        .slice(Math.max(0, mapping.header), Math.max(0, mapping.header) + 6)
        .map(r => [r.line, ...columns.map(([i]) => String(r.cells[i] || '').slice(0, 100))]),
    ];
    content.append(
      fields,
      note,
      el(
        'small',
        '',
        t(
          '数据预览 · 共 ' + (rows.length - mapping.start) + ' 行',
          'Preview · ' + (rows.length - mapping.start) + ' data rows'
        )
      ),
      previewTable(preview)
    );
    $('save').disabled = false;
  }
  async function changeSheet() {
    const current = ++revision;
    $('save').disabled = true;
    error(null, 'modalError');
    index = Number(sheet.value);
    content.replaceChildren(el('p', '', t('正在读取…', 'Reading…')));
    try {
      const next = await source.sheets[index].read();
      if (current !== revision || !content.isConnected || !$('modal').open) return;
      rows = next;
      mapping = index === source.index ? structuredClone(source.mapping) : detectColumns(rows);
      if (rows.length > limits.rows + 1) throw new ParseError('tooManyRows');
      paint();
    } catch (e) {
      if (current !== revision || !content.isConnected) return;
      content.replaceChildren();
      error(e, 'modalError');
    }
  }
  sheet.onchange = changeSheet;
  changeSheet();
}
