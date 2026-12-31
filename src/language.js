import { label, kindName } from './report.js';

let language = 'zh';
export function setLanguage(next) {
  language = next;
}
export const lang = () => language;
export const t = (zh, en) => (language === 'zh' ? zh : en);
export const l = k => label(k, language);
export const category = k => kindName(k, language);
export const ui = {
  work: ['识别工作台', 'Workspace'],
  rules: ['型号规则', 'Rules'],
  help: ['使用说明', 'Help'],
  offline: ['仅在本机处理', 'Offline processing'],
  heading: ['工业自动化型号识别', 'Industrial part number parser'],
  lead: [
    '从询价邮件或采购表格中提取型号、品牌和数量，按单位合并重复项。',
    'Extract parts, brands and quantities from RFQs. Group repeated items by unit.',
  ],
  source: ['询价原文', 'Request'],
  example: ['演示数据', 'Example'],
  clear: ['清空', 'Clear'],
  choose: ['选择文件或拖到这里', 'Choose a file or drop it here'],
  paste: ['粘贴邮件或清单', 'Paste an email or list'],
  sample: ['载入示例', 'Load example'],
  remap: ['调整列', 'Map columns'],
  parse: ['识别型号', 'Parse request'],
  catalog: ['自定义型号字典', 'Custom catalog'],
  results: ['识别结果', 'Results'],
  copy: ['复制', 'Copy'],
  export: ['导出', 'Export'],
  add: ['补录', 'Add'],
  caution: [
    '格式匹配仅供初筛。报价前请核对完整订货号、规格和数量。',
    'Check order codes, specifications and quantities against the manufacturer before quoting.',
  ],
};

const reasons = {
  unmatched: [
    '未命中内置规则或自定义字典，请核对完整型号和品牌。',
    'Check this code and brand against your supplier. No rule or catalog entry matched.',
  ],
  missingQty: ['原文未标明可确定的数量。', 'No clear quantity in the request.'],
  ambiguousQty: [
    '无法确定每个型号的采购量。请核对多个型号、备选数量、包装规格或周期用量。',
    'Check for multiple parts, alternative counts, package sizes or recurring quantities.',
  ],
  alternative: [
    '原文列出了备选型号。请确认要采购的项目，排除其余选项。',
    'The request may list alternatives. Confirm the requested part and exclude the others.',
  ],
  invalidQty: [
    '数量为零、负数、区间或格式异常。请核对。',
    'Check for a zero, negative amount, range or invalid number.',
  ],
  bareQty: [
    '末尾数字没有数量标记，可能是单价。',
    'A trailing number could be a price. Confirm its meaning.',
  ],
  fraction: [
    '计件数量有小数，请核对单位和数量。',
    'The quantity includes a fraction. Check the amount and unit.',
  ],
  brandConflict: [
    '原文中的品牌和型号规则不一致。',
    'The specified brand conflicts with the identified family.',
  ],
  catalogConflict: [
    '自定义字典和内置规则给出的品牌不同。',
    'The catalog brand differs from the built-in rule.',
  ],
  qtyConflict: [
    '数量列和型号列里的数量或单位不同。',
    'The quantity column and the model text disagree.',
  ],
  unitConflict: [
    '表头、数量或单位列的计量单位不一致。',
    'Check the units in the header, quantity and unit cells.',
  ],
  unfamiliarUnit: ['单位未收录，请核对计量口径。', 'Check this unfamiliar unit.'],
  formula: [
    '表格中有公式或错误值。仅显示文件保存的值，未重新计算。',
    'A formula or error is present. Cached values may be stale.',
  ],
  hidden: [
    '这行在原表中被隐藏，请确认是否需要采购。',
    'This source row is hidden. Check that it belongs in the request.',
  ],
  confusable: [
    '字母 O、I 与数字 0、1 容易混淆。已保留输入，请对照铭牌或原厂资料核对。',
    'Compare O and I with 0 and 1 on the label. No characters were changed.',
  ],
  suffix: ['请核对完整型号、后缀和订货选项。', 'Check the full code, suffix and order options.'],
  coil: ['请补充继电器的线圈电压。', 'Check the relay coil voltage.'],
  supplemental: [
    '此型号来自补查列，可能是参考件。未套用数量列，请核对产品和用量。',
    'Found in the extra column. Check that the part is wanted. The quantity column was ignored.',
  ],
  multiColumn: [
    '检测到多个可能的数量或型号列，请手动确认列。',
    'Several headers may represent this field. Check the mapping.',
  ],
};
const errors = {
  fileSize: [
    '文件过大。请使用 10 MiB 以内的小表，或将工作表另存为 CSV。',
    'File or expanded workbook is too large. Use a file below 10 MiB or save a smaller CSV.',
  ],
  emptyFile: [
    '没有找到可处理的数据，请检查文件或选择其他工作表。',
    'No data found. Check the file or choose a different worksheet.',
  ],
  unsupportedFile: [
    '请选择 XLSX、CSV、TSV 或 TXT。老版 XLS 和含宏文件请另存为 XLSX。',
    'Choose XLSX, CSV, TSV or TXT. Save legacy or macro-enabled files as regular XLSX.',
  ],
  catalogType: ['字典仅支持 CSV 或 TSV，请下载模板填写。', 'Use a CSV or TSV file for the catalog.'],
  encoding: [
    '无法识别文件编码，请另存为 UTF-8 文本。',
    'Cannot decode this file. Save it as UTF-8 text.',
  ],
  badXlsx: [
    '无法读取工作簿。请另存为未加密的标准 XLSX 或 CSV。',
    'Cannot read this workbook. Save a standard unencrypted XLSX or CSV.',
  ],
  unsupportedBrowser: [
    '浏览器无法解压 XLSX，请更新浏览器或改用 CSV。',
    'Use a current browser or save as CSV.',
  ],
  tooLong: [
    '文本太长，请分批导入，每批不超过 200 万字符。',
    'Split input into batches of at most 2 million characters.',
  ],
  tooManyRows: ['请分批导入，每批不超过 10,000 行。', 'Use batches of up to 10,000 rows.'],
  tooManyItems: ['本批超过 20,000 条明细，请拆分输入。', 'Split batches of more than 20,000 items.'],
  tooManyCells: [
    '请精简到 256 列以内，单表最多 150,000 个单元格。',
    'Keep up to 256 columns and 150,000 cells per sheet.',
  ],
  lineLong: ['单行超过 4,096 字符，请拆分。', 'Split rows longer than 4,096 characters.'],
  malformedCsv: [
    '表格引号不成对，请检查或另存为 CSV。',
    'Check quoted cells or save the table as CSV again.',
  ],
  needPrimary: [
    '请先选择型号列，再指定补查列。',
    'Assign a part column before choosing an extra column.',
  ],
  duplicateColumn: [
    '型号、数量、单位和品牌需要选择不同的列。',
    'Use different columns for model, quantity, unit and brand.',
  ],
  catalogHeader: [
    '字典必须有型号和品牌两列，例如 Model,Brand,Category。',
    'Include Model and Brand columns. Category is optional.',
  ],
  catalogRow: [
    '检查字典型号和品牌。仅支持不含空格的字母、数字和常用型号符号。',
    'Check the catalog model and brand. Use single-token alphanumeric codes with standard separators.',
  ],
  catalogDuplicate: [
    '字典含重复型号，请保留唯一记录。',
    'Catalog contains a duplicate code. Keep one entry per model.',
  ],
  exportSize: [
    '导出内容过长，请分批处理或改用 JSON。',
    'Output exceeds worksheet limits. Split it or export JSON.',
  ],
  unknown: [
    '处理未完成，请检查输入文件或换用纯文本。',
    'Could not process this input. Check the file or use plain text.',
  ],
};
export const describeIssue = key => (Object.hasOwn(reasons, key) ? t(...reasons[key]) : l(key));
export const message = err =>
  (err.line ? t('第 ' + err.line + ' 行 · ', 'Row ' + err.line + ' · ') : '') +
  t(...(Object.hasOwn(errors, err.code) ? errors[err.code] : errors.unknown));

export function translatePage() {
  document.documentElement.lang = lang() === 'zh' ? 'zh-CN' : 'en';
  document.title = t('工业自动化型号识别 · Part Parser', 'Industrial Part Parser');
  document.querySelectorAll('[data-i]').forEach(el => (el.textContent = t(...ui[el.dataset.i])));
}
