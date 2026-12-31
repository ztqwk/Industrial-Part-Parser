import { brands, rules, limits, ParseError } from './index.js';
import { icon } from './icons.js';
import { mappedCells } from './table.js';
import { lang, setLanguage, t, translatePage } from './language.js';
import { $, error, name, toast } from './ui.js';
import { readFile, mapFile, parseSource } from './import.js';
import { resultGrid } from './results.js';
import {
  editDialog,
  groupDialog,
  catalogDialog,
  showRules,
  showHelp,
  exportDialog,
  copyRows,
} from './dialogs.js';
import sample from '../examples/rfq.txt';

const area = $('sourceText');
const blank = () => ({ items: [], skipped: [] });
let source = { text: '' },
  result = blank(),
  catalog = new Map();
let edited = false,
  dirty = false,
  example = false,
  loadId = 0;
const grid = resultGrid({ edit, add, group: g => groupDialog(g, result.items, edit) });
const canReset = () =>
  !edited ||
  confirm(t('重新处理将清除手动修改。确认继续？', 'Reprocessing clears manual edits. Continue?'));

function edit(item) {
  editDialog(
    item,
    changed => {
      if (item.id) result.items[result.items.indexOf(item)] = changed;
      else {
        changed.id = result.items.length + 1;
        result.items.push(changed);
        if (item.fromSkipped) result.skipped = result.skipped.filter(i => i !== item.fromSkipped);
        delete changed.fromSkipped;
      }
      edited = true;
      grid.update(result);
      if (!item.id) grid.detail();
      toast(t('已确认，合并清单已更新。', 'Confirmed. Groups updated.'));
    },
    original => {
      original.excluded = !original.excluded;
      edited = true;
      grid.update(result);
      toast(
        original.excluded
          ? t('本项已排除，可在明细中恢复。', 'Excluded. Reopen it in All items to restore.')
          : t('已恢复此项。', 'Entry restored.')
      );
    },
    catalog
  );
}
function add(skipped) {
  if (result.items.length >= limits.items) {
    error(new ParseError('tooManyItems'));
    return;
  }
  edit({
    model: '',
    brand: '',
    qty: null,
    kind: 'other',
    unit: '',
    issues: [],
    hints: [],
    raw: skipped?.raw || '',
    sheet: skipped?.sheet || '',
    line: skipped?.line || 0,
    fromSkipped: skipped,
  });
}

function translate() {
  translatePage();
  $('langText').textContent = t('EN', '中文');
  name($('language'), t('Switch to English', '切换至中文'));
  name($('help'), t('使用说明', 'Quick guide'));
  name($('close'), t('关闭', 'Close'));
  area.placeholder = t(
    '每行一项，例如\nSiemens 6ES7214-1AG40-0XB0 2 pcs\n三菱 FX5U-32MR/ES 3台',
    'One item per line, e.g.\nSiemens 6ES7214-1AG40-0XB0 2 pcs\nMitsubishi FX5U-32MR/ES 3 pcs'
  );
  $('shortcut').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ + Enter' : 'Ctrl + Enter';
  $('catalogNote').textContent = catalog.size
    ? t('本次已载入 ' + catalog.size + ' 个型号', 'Loaded ' + catalog.size + ' local codes')
    : t('导入 CSV，补充常用品牌与料号', 'Add your own part numbers with CSV');
  $('ruleNav').title = t(
    brands.length + ' 个品牌 · ' + rules.length + ' 条规则',
    brands.length + ' brands · ' + rules.length + ' patterns'
  );
  if (source.rows)
    $('srcLabel').textContent = [source.file, source.sheets[source.index].name]
      .filter(Boolean)
      .join(' / ');
  $('srcLabel').title = $('srcLabel').textContent;
  lineCount();
}

function lineCount() {
  const n = source.rows ? source.rows.length : area.value ? area.value.split('\n').length : 0;
  $('lineCount').textContent = source.rows
    ? t(n + ' 行 · 只读预览', n + ' rows · preview')
    : t(n + ' 行', n + ' lines') + (dirty ? t(' · 未识别', ' · not parsed') : '');
  const max = Math.min(limits.rows + 1, n || 1);
  $('gutter').textContent = Array.from({ length: max }, (_, i) => source.rows?.[i]?.line || i + 1).join(
    '\n'
  );
  $('gutter').scrollTop = area.scrollTop;
  $('parse').disabled = !area.value.trim();
}

function commit(next, output, isDemo = false) {
  source = next;
  result = output;
  example = isDemo;
  dirty = false;
  edited = false;
  loadId++;
  area.readOnly = !!next.rows;
  area.value = next.rows
    ? next.rows
        .map((r, i) =>
          i < next.mapping.header
            ? ''
            : mappedCells(r.cells, next.mapping)
                .join('  |  ')
                .replace(/[\r\n]/g, ' ')
        )
        .join('\n')
    : next.text;
  area.scrollLeft = 0;
  area.scrollTop = 0;
  $('sampleFlag').hidden = !example;
  $('sample').hidden = !!next.rows;
  $('remap').hidden = !next.rows;
  $('sample').disabled = example;
  error(null);
  translate();
  grid.update(result, { reset: true });
}
function showExample() {
  if (!canReset()) return;
  const input = { text: sample.trim() };
  commit(input, parseSource(input, catalog), true);
}
function jump() {
  if (matchMedia('(max-width:980px)').matches)
    $('results').scrollIntoView({ behavior: 'instant', block: 'start' });
}
function run() {
  if (!area.value.trim() || !canReset()) return;
  try {
    const data = source.rows ? source : { text: area.value };
    const output = parseSource(data, catalog);
    commit(data, output, example);
    toast(
      t('提取了 ' + output.items.length + ' 条明细。', 'Extracted ' + output.items.length + ' entries.')
    );
    jump();
  } catch (e) {
    error(e);
  }
}
function applyFile(next, output) {
  commit(next, output);
  toast(
    t('已导入 ' + output.items.length + ' 条明细。', 'Imported ' + output.items.length + ' entries.')
  );
  jump();
}
async function importFile(file) {
  if (!file || !canReset()) return;
  const mine = ++loadId;
  error(null);
  try {
    const next = await readFile(file);
    if (mine !== loadId) return;
    if (next.sheets) mapFile(next, catalog, applyFile);
    else applyFile(next, parseSource(next, catalog));
  } catch (e) {
    if (mine === loadId) error(e);
  }
}
function updateCatalog(next) {
  if (!canReset()) return false;
  const current = source.rows ? source : { text: area.value };
  const output = parseSource(current, next);
  catalog = next;
  commit(current, output, example);
  toast(t('字典和识别结果已更新。', 'Catalog and results updated.'));
  return true;
}

document.querySelectorAll('[data-icon]').forEach(node => node.append(icon(node.dataset.icon)));
$('work').onclick = () => {
  if (example) area.select();
  else area.focus();
};
$('language').onclick = () => {
  setLanguage(lang() === 'zh' ? 'en' : 'zh');
  translate();
  grid.render();
  error(null);
};
$('ruleNav').onclick = showRules;
$('help').onclick = showHelp;
$('sample').onclick = showExample;
$('catalog').onclick = () => catalogDialog(catalog, updateCatalog);
$('parse').onclick = run;
$('clear').onclick = () => {
  if (canReset()) {
    commit({ text: '' }, blank());
    area.focus();
  }
};
area.onscroll = () => {
  $('gutter').scrollTop = area.scrollTop;
};
area.onkeydown = e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    run();
  }
};
area.addEventListener('paste', () => {
  if (example) area.select();
});
area.addEventListener('beforeinput', e => {
  if (example && e.inputType.startsWith('insert') && area.selectionStart === area.selectionEnd)
    area.select();
  if (edited && !dirty && !canReset()) e.preventDefault();
});
area.oninput = () => {
  loadId++;
  source = { text: area.value };
  example = false;
  edited = false;
  $('sampleFlag').hidden = true;
  $('sample').disabled = false;
  if (!dirty) {
    dirty = true;
    result = blank();
    grid.update(result, { stale: true, reset: true });
  }
  error(null);
  lineCount();
};
$('upload').onclick = () => $('file').click();
$('file').onchange = () => {
  const file = $('file').files[0];
  $('file').value = '';
  importFile(file);
};
$('remap').onclick = () => {
  if (canReset()) mapFile(source, catalog, applyFile);
};
for (const event of ['dragover', 'drop'])
  document.addEventListener(event, e => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if ($('modal').open) return;
    $('inputPanel').classList.toggle('drag', event === 'dragover');
    if (event === 'drop') {
      if (e.dataTransfer.files.length !== 1)
        error(t('请每次拖入一个文件。', 'Drop one file at a time.'));
      else importFile(e.dataTransfer.files[0]);
    }
  });
document.addEventListener('dragleave', e => {
  if (!e.relatedTarget) $('inputPanel').classList.remove('drag');
});
$('copy').onclick = () => copyRows(result, grid.current());
$('export').onclick = () => exportDialog(result, grid.current());
$('close').onclick = () => $('modal').close();
$('modal').onclick = e => {
  if (e.target === $('modal')) $('modal').close();
};
window.addEventListener('beforeunload', event => {
  if (edited) {
    event.preventDefault();
    event.returnValue = '';
  }
});
setLanguage(navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en');
showExample();
