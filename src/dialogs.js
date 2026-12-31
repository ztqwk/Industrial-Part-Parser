import {
  brands,
  rules,
  kinds,
  normalizeModel,
  canonicalBrand,
  matchRule,
  normalizeUnit,
  validQty,
  makeCatalog,
  decodeText,
  readDelimited,
  guessSeparator,
  summarize,
  ParseError,
} from './index.js';
import { toCsv, toTsv, report, jsonReport, statsReport, stateOf, locationOf } from './report.js';
import { writeWorkbook } from './xlsx.js';
import {
  $,
  button,
  close,
  download,
  el,
  error,
  field,
  input,
  modal,
  name,
  previewTable,
  select,
  toast,
} from './ui.js';
import { category, describeIssue, lang, l, t } from './language.js';
import sampleCatalog from '../examples/catalog.csv';

export function editDialog(item, save, toggle, lookup) {
  const adding = !item.id;
  const extras = adding
    ? []
    : [
        button(
          item.excluded ? t('恢复此项', 'Restore') : t('排除此项', 'Exclude'),
          () => {
            toggle(item);
            close();
          },
          'button danger'
        ),
      ];
  const model = input('editModel', item.model, 100),
    brand = input('editBrand', item.brand, 70);
  const unit = input('editUnit', item.unit, 18),
    qty = input('editQty', item.qty, 18);
  const categoryOptions = Object.keys(kinds).map(k => [k, category(k)]);
  if (item.kind && !Object.hasOwn(kinds, item.kind)) categoryOptions.push([item.kind, item.kind]);
  const kind = select('editKind', categoryOptions, item.kind || 'other');
  qty.inputMode = 'decimal';
  const note = input('editNote', item.note, 240);
  const dialog = modal(adding ? t('补录型号', 'Add an item') : t('核对明细', 'Check entry'), {
    submit: t('确认并保存', 'Confirm and save'),
    extras,
    onSave() {
      const code = normalizeModel(model.value);
      const manufacturer = canonicalBrand(brand.value);
      const n = Number(qty.value.trim()),
        u = normalizeUnit(unit.value);
      if (
        !code ||
        code.length > 100 ||
        !manufacturer ||
        !/^\d+(?:\.\d{1,6})?$/.test(qty.value.trim()) ||
        !validQty(n)
      ) {
        error(
          t(
            '请填写完整型号、品牌和正数数量，最多 6 位小数。',
            'Enter a code, brand and positive quantity with up to six decimals.'
          ),
          'modalError'
        );
        return false;
      }
      const known = matchRule(code);
      const compatible = manufacturer === known?.brand;
      save({
        ...item,
        model: code,
        brand: manufacturer,
        kind: kind.value,
        unit: u,
        qty: n,
        note: note.value.trim(),
        rule: compatible ? known.id : '',
        family: compatible ? known.family : '',
        original: item.original || item.model || '',
        method: 'manual',
        edited: true,
        excluded: false,
        initialIssues: item.initialIssues || item.issues,
        issues: [],
      });
    },
  });
  if (item.raw) {
    dialog.append(
      el(
        'div',
        '',
        el('small', '', t('原始行 ', 'Source row ') + locationOf(item)),
        el('pre', '', item.raw)
      )
    );
  }
  if (item.issues.length) {
    const reasons = el('div', 'notices');
    for (const issue of item.issues) reasons.append(el('div', 'notice', describeIssue(issue)));
    dialog.append(reasons);
  }
  if (!adding) {
    const trace = [
      l(stateOf(item)),
      item.family,
      item.rule,
      item.hints?.length ? t('原品牌线索 ', 'Brand hint ') + item.hints.join(' / ') : '',
    ].filter(Boolean);
    dialog.append(el('small', '', trace.join(' · ')));
  }
  const brandsList = el('datalist');
  brandsList.id = 'brandsList';
  for (const [value, alias] of brands) brandsList.append(new Option(alias, value));
  brand.setAttribute('list', 'brandsList');
  const unitList = el('datalist');
  unitList.id = 'unitsList';
  for (const v of ['pcs', 'set', 'pair', 'm', 'box', 'roll', 'pack', 'kg', 'kit'])
    unitList.append(new Option(v, v));
  unit.setAttribute('list', 'unitsList');
  const tip = el('small', 'full');
  model.onchange = () => {
    const code = normalizeModel(model.value);
    const predicted = lookup?.get(code) || matchRule(code);
    if (predicted?.brand) {
      brand.value = predicted.brand;
      kind.value = Object.hasOwn(kinds, predicted.kind) ? predicted.kind : 'other';
      tip.textContent = t(
        '已按新型号更新品牌和类别，请确认。',
        'Check the suggested brand and category.'
      );
    } else if (code !== item.model) {
      if (brand.value === item.brand) brand.value = '';
      kind.value = 'other';
      tip.textContent = t(
        '未匹配新型号，请手动核对品牌。',
        'No rule matches. Check the brand manually.'
      );
    }
    tip.hidden = !tip.textContent;
  };
  tip.hidden = true;
  note.placeholder = t('可选，备注会随明细导出。', 'Optional. Notes are exported with the entries.');
  unit.placeholder = t('未标明可留空', 'Optional');
  dialog.append(
    el(
      'div',
      'fields',
      field(l('model'), model, true),
      tip,
      field(l('brand'), brand),
      field(l('kind'), kind),
      field(l('qty'), qty),
      field(l('unit'), unit),
      field(l('note'), note, true),
      brandsList,
      unitList
    ),
    el(
      'small',
      '',
      t(
        '保存表示你已核对这一条明细。确认后的数量将计入合并清单。',
        'Saving confirms this entry. Its quantity will count toward the grouped list.'
      )
    )
  );
  if (!item.model) model.focus();
  else if (!item.qty) qty.focus();
  else brand.focus();
}

export function groupDialog(group, items, edit) {
  const body = modal(group.model);
  const ids = new Set(group.ids);
  body.append(el('p', '', group.brand + ' · ' + t('合计 ', 'Total ') + group.qty + ' ' + group.unit));
  const list = el('div', 'notices');
  for (const i of items.filter(x => ids.has(x.id))) {
    const b = button(
      locationOf(i) + '   ·   ' + i.qty + ' ' + i.unit + '   ·   ' + l(stateOf(i)),
      () => edit(i),
      'button',
      'edit'
    );
    b.title = i.raw;
    list.append(b);
  }
  body.append(
    el(
      'small',
      '',
      t(
        '选择来源行进行核对。若是同一封邮件的转发，可排除重复行。',
        'Select a source row. Exclude repeats introduced by forwarded emails.'
      )
    ),
    list
  );
}

export function catalogDialog(catalog, update) {
  const body = modal(t('自定义型号字典', 'Custom catalog'));
  const file = el('input');
  file.type = 'file';
  file.accept = '.tsv,.csv';
  file.id = 'catalogFile';
  file.onchange = async () => {
    if (!file.files.length) return;
    try {
      const f = file.files[0];
      if (!/\.(csv|tsv)$/i.test(f.name)) throw new ParseError('catalogType');
      if (f.size > 10 * 1024 * 1024) throw new ParseError('fileSize');
      const text = decodeText(await f.arrayBuffer());
      const next = makeCatalog(readDelimited(text, guessSeparator(text)));
      if (body.contains(file) && $('modal').open && update(next)) close();
    } catch (e) {
      error(e, 'modalError');
    } finally {
      file.value = '';
    }
  };
  body.append(
    el(
      'p',
      '',
      t(
        '用日常维护的料号表补充小众品牌。字典按完整型号精确匹配，优先于内置规则。品牌不一致时仍须复核。',
        'Import your parts list for niche brands. Exact catalog matches take priority. Brand conflicts still require review.'
      )
    ),
    previewTable(readDelimited(sampleCatalog).map(r => r.cells)),
    el(
      'small',
      '',
      t(
        '使用 CSV 或 TSV。必填型号、品牌，类别可选。每个型号一行，不要包含空格。',
        'CSV or TSV with Model, Brand and optional Category. Use one code without spaces per row.'
      )
    ),
    field(t('选择字典文件', 'Choose catalog'), file),
    button(
      t('下载 CSV 样例', 'Download sample CSV'),
      () =>
        download(
          new Blob(['\uFEFF' + sampleCatalog], { type: 'text/csv;charset=utf-8' }),
          'catalog.csv'
        ),
      'button',
      'download'
    ),
    el(
      'div',
      'notice neutral',
      t(
        '字典只在当前页面生效。重新载入页面后会清除。',
        'The catalog is kept in memory until you reload this page.'
      )
    )
  );
  if (catalog.size)
    body.append(
      button(
        t('移除当前 ' + catalog.size + ' 条记录', 'Remove ' + catalog.size + ' entries'),
        () => {
          if (update(new Map())) close();
        },
        'button',
        'trash'
      )
    );
}

export function showRules() {
  const body = modal(t('型号规则', 'Pattern library'), { wide: true });
  const search = input('ruleSearch');
  search.type = 'search';
  search.placeholder = t('搜索品牌、系列或示例型号', 'Search brand, family or example');
  name(search, search.placeholder);
  const grid = el('div', 'rulegrid');
  function draw() {
    grid.replaceChildren();
    const q = search.value.trim().toLowerCase();
    for (const aliases of brands) {
      const [brand, zh] = aliases;
      const list = rules.filter(
        r =>
          r.brand === brand &&
          [...aliases, r.family, r.example, category(r.kind), r.id].join(' ').toLowerCase().includes(q)
      );
      if (!list.length) continue;
      const box = el(
        'section',
        'rulebox',
        el('h3', '', brand + (lang() === 'zh' && zh !== brand ? ' · ' + zh : ''))
      );
      for (const r of list)
        box.append(el('p', '', r.family + ' · ' + category(r.kind)), el('code', '', r.example));
      grid.append(box);
    }
    if (!grid.childElementCount)
      grid.append(
        el(
          'p',
          '',
          t('未找到匹配项，可通过自定义字典补充。', 'No matches. Add codes with the custom catalog.')
        )
      );
  }
  body.append(
    el(
      'p',
      '',
      t(
        '当前内置 ' +
          brands.length +
          ' 个品牌的 ' +
          rules.length +
          ' 条系列规则。下方列出格式示例，实际可订货性请向原厂核实。',
        brands.length +
          ' brands and ' +
          rules.length +
          ' family patterns. These examples illustrate syntax. Verify availability with the manufacturer.'
      )
    ),
    search,
    grid
  );
  search.oninput = draw;
  draw();
  search.focus();
}

export function showHelp() {
  const body = modal(t('使用说明', 'Quick guide'));
  const steps = [
    [
      t('1. 粘贴或导入', '1. Paste or import'),
      t(
        '粘贴客户邮件，每种型号单独一行，例如 LC1D09M7 8 pcs。也可以直接粘贴带表头的 Excel 区域，或拖入 XLSX、CSV、TSV 和 TXT 文件。',
        'Use one item per line, such as LC1D09M7 8 pcs. Paste Excel cells with a header, or drop an XLSX, CSV, TSV or TXT file.'
      ),
    ],
    [
      t('2. 复核不确定的明细', '2. Review uncertain entries'),
      t(
        '选择明细可查看原文、纠正品牌、补充数量或排除重复行。原文中的电压、价格和行号不会作为默认数量。未提取的内容可手动补录。',
        'Open a row to inspect the input, edit the brand, enter a missing quantity or exclude a duplicate. Check the Unparsed tab for lines that may need manual entry.'
      ),
    ],
    [
      t('3. 核对合并清单', '3. Check grouped quantities'),
      t(
        '相同品牌、完整型号和单位才会相加。个、件、台等计件单位归为 pcs，套为 set，空单位单列。相同询价若被转发多次，请先排除多余明细。',
        'Only equal brands, full part numbers and normalized units are grouped. Each and piece are pcs. Sets and unspecified units are separate. Exclude duplicate forwarded requests first.'
      ),
    ],
    [
      t('4. 复制或导出', '4. Copy or export'),
      t(
        '复制和 CSV 针对当前筛选结果。Excel 和 JSON 包含本批全部数据，默认不附原文。源工作表名、人工备注和补录内容可能包含业务信息，分享前请检查。',
        'Copy and CSV use the current filter. Excel and JSON include the full batch. Raw input is off by default. Check notes, sheet names and manual fields before sharing.'
      ),
    ],
    [
      t('隐私与范围', 'Privacy and limits'),
      t(
        '程序离线运行，无上传、无账号、无本地历史。刷新页面会清空字典和改动。单次最多 10 MiB、10,000 行，每次处理一个可见工作表。仅识别文本，不读取图片、旧版 XLS、含宏或加密文件。',
        'Offline, no accounts, uploads or saved history. Reloading clears edits and the catalog. Up to 10 MiB and 10,000 rows, one visible sheet per import. No OCR, legacy XLS, macros or encrypted files.'
      ),
    ],
  ];
  for (const [title, copy] of steps)
    body.append(el('section', '', el('h3', '', title), el('p', '', copy)));
}

function viewSheet(result, { view, rows }, raw) {
  if (view === 'summary')
    return report({ items: [], skipped: [] }, { lang: lang(), groups: rows, raw }).summary;
  return report(
    { items: view === 'skipped' ? [] : rows, skipped: view === 'skipped' ? rows : [] },
    { lang: lang(), raw }
  )[view];
}

export async function copyRows(result, current) {
  const text = toTsv(viewSheet(result, current, false).rows);
  try {
    await navigator.clipboard.writeText(text);
    toast(
      t(
        '已复制 ' + current.rows.length + ' 行，可粘贴到 Excel。',
        'Copied ' + current.rows.length + ' rows for Excel.'
      )
    );
  } catch {
    const body = modal(t('复制清单', 'Copy rows'));
    const box = el('textarea');
    box.value = text;
    box.readOnly = true;
    body.append(field(t('请按 ⌘C 或 Ctrl+C 复制', 'Press ⌘C or Ctrl+C'), box));
    box.select();
  }
}

export function exportDialog(result, current) {
  const format = select('format', [
    ['xlsx', t('Excel 工作簿 · 全部结果', 'Excel workbook · full batch')],
    ['csv', t('CSV · 当前筛选', 'CSV · current filter')],
    ['json', t('JSON · 全部结果', 'JSON · full batch')],
    ['stats', t('仅导出统计 · JSON', 'Counts only · JSON')],
  ]);
  const raw = input('includeRaw');
  raw.type = 'checkbox';
  const note = el('div', 'notice neutral');
  const disclosure = el('small');
  const body = modal(t('导出结果', 'Export results'), {
    submit: t('下载文件', 'Download'),
    onSave() {
      const opts = { lang: lang(), raw: raw.checked };
      const counts = format.value === 'stats';
      const ext = counts ? 'json' : format.value,
        base = counts ? 'industrial-parts-counts' : 'industrial-parts';
      let blob;
      if (ext === 'xlsx') blob = writeWorkbook(Object.values(report(result, opts)));
      else if (ext === 'csv')
        blob = new Blob([toCsv(viewSheet(result, current, raw.checked).rows)], {
          type: 'text/csv;charset=utf-8',
        });
      else
        blob = new Blob(
          [JSON.stringify(counts ? statsReport(result) : jsonReport(result, opts), null, 2)],
          {
            type: 'application/json',
          }
        );
      download(blob, base + (ext === 'csv' ? '-' + current.view : '') + '.' + ext);
      toast(t('已生成导出文件。', 'Export generated.'));
    },
  });
  function explain() {
    $('save').disabled = format.value === 'csv' && !current.rows.length;
    const counts = format.value === 'stats';
    raw.disabled = counts || (format.value === 'csv' && current.view === 'summary');
    if (raw.disabled) raw.checked = false;
    disclosure.textContent = counts
      ? t(
          '小批量计数也可能透露业务情况。请在本机对比，分享前先检查。',
          'Even counts can reveal business activity in a small batch. Compare locally and check before sharing.'
        )
      : t(
          '默认省略原文。备注、工作表名及手动录入的信息仍可能含有客户资料，外发前请检查。',
          'Source text is off by default. Check notes, worksheet names and manual fields for sensitive information before sharing.'
        );
    if (counts) {
      const stats = statsReport(result);
      note.textContent = t(
        '全批 ' +
          stats.rows +
          ' 行，' +
          stats.rowsWithMatch +
          ' 行匹配规则或字典。仅保留行数、明细数和复核原因计数。省略型号、品牌、数量、原文、表名和备注。',
        stats.rows +
          ' rows, ' +
          stats.rowsWithMatch +
          ' with a rule or catalog match. Only batch counts and review flag counts are included. No codes, brands, quantities, input, sheet names or notes.'
      );
      return;
    }
    note.textContent =
      format.value === 'csv'
        ? t(
            '导出「' + l(current.view) + '」当前筛选的 ' + current.rows.length + ' 行，包含所有分页。',
            'Export ' +
              current.rows.length +
              ' filtered rows from ' +
              l(current.view) +
              ' across all pages.'
          )
        : t(
            '本批共 ' +
              result.items.length +
              ' 条明细，合并清单 ' +
              summarize(result.items).length +
              ' 项。待复核和已排除的明细不会计入合并数量。',
            result.items.length +
              ' entries and ' +
              summarize(result.items).length +
              ' groups. Group totals exclude flagged and excluded entries.'
          );
  }
  body.append(
    field(t('文件格式', 'File type'), format),
    note,
    el('label', 'check', raw, t('附上询价原文和原始识别线索', 'Include input lines and initial hints')),
    disclosure
  );
  format.onchange = explain;
  explain();
}
