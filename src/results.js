import { summarize, groupKey } from './parser.js';
import { label, stateOf, locationOf } from './report.js';
import { t, l, category, lang } from './language.js';
import { icon } from './icons.js';
import { $, button, el, name } from './ui.js';

const pageSize = 50;
const tabs = ['detail', 'review', 'summary', 'skipped'];
const resetView = () => {
  $('search').value = '';
  $('brandFilter').value = '';
};
export function resultGrid({ edit, add, group }) {
  let result = { items: [], skipped: [] },
    groups = [],
    repeats = new Map();
  let view = 'detail',
    page = 0,
    dirty = false,
    rows = [];

  function setTab(next) {
    if (next === view) return;
    view = next;
    page = 0;
    resetView();
    render();
    $('tabs').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
  }
  function rowFor(i, index) {
    const tr = el('tr', i.excluded ? 'out' : '');
    tr.dataset.row = index;
    const open = () => (view === 'summary' ? group(i) : view === 'skipped' ? add(i) : edit(i));
    const action = button(
      '',
      open,
      'square',
      view === 'summary' ? 'chevron' : view === 'skipped' ? 'plus' : 'edit'
    );
    name(
      action,
      view === 'summary'
        ? t('查看明细 ', 'View entries ') + i.model
        : view === 'skipped'
          ? t('补录第 ', 'Add from row ') + i.line + t(' 行', '')
          : t('编辑 ', 'Edit ') + i.model
    );
    tr.onclick = e => {
      if (e.target.closest('button') || document.getSelection()?.toString()) return;
      open();
    };
    if (view === 'skipped') {
      tr.className = 'skipped';
      tr.append(
        el('td', '', locationOf(i)),
        el('td', '', i.raw),
        el('td', '', l(i.reason)),
        el('td', '', action)
      );
      return tr;
    }
    const id = el('td', '', el('span', 'part', i.model));
    if (view !== 'summary') {
      const line = el(
        'small',
        '',
        i.line ? t('第 ' + i.line + ' 行', 'Row ' + i.line) : t('手动补录', 'Added')
      );
      if (i.sheet) line.title = i.sheet;
      const n = repeats.get(i.id);
      if (n && !i.excluded) {
        const tag = el('span', 'repeat', icon('layers'), t('同项 ' + n, '×' + n));
        tag.title = t(
          '同品牌、型号及单位。合并前请排查重复询价。',
          'Repeated brand, code and unit. Check for duplicate requests.'
        );
        line.append(tag);
      }
      id.append(line);
    } else {
      const a = el(
        'small',
        '',
        t(i.ids.length + ' 条明细', i.ids.length === 1 ? '1 entry' : i.ids.length + ' entries')
      );
      a.title = i.lines.join(', ');
      id.append(a);
    }
    const brand = el('td', '', i.brand || t('待确认', 'Unspecified'), el('small', '', category(i.kind)));
    const qty = el(
      'td',
      '',
      el('span', 'number', i.qty == null ? '—' : String(i.qty)),
      el('span', 'uom', i.unit ? ' ' + i.unit : '')
    );
    let flag;
    if (view === 'summary') {
      const lines = i.lines.slice(0, 3).join(', ') + (i.lines.length > 3 ? ' …' : '');
      flag = el('small', '', lines);
      flag.title = i.lines.join(', ');
    } else {
      const state = stateOf(i);
      const cls =
        state === 'review'
          ? 'warning'
          : state === 'excluded'
            ? 'off'
            : state === 'manual'
              ? 'manual'
              : '';
      flag = el(
        'span',
        'status ' + cls,
        icon(state === 'review' ? 'warning' : state === 'excluded' ? 'close' : 'tick'),
        l(state === 'review' ? i.issues[0] : state)
      );
      flag.title = state === 'review' ? i.issues.map(l).join(' / ') : i.family || l(state);
    }
    tr.append(id, brand, qty, el('td', '', flag), el('td', '', action));
    return tr;
  }

  function render() {
    const data = {
      detail: result.items,
      review: result.items.filter(i => i.issues.length && !i.excluded),
      summary: groups,
      skipped: result.skipped,
    };
    const hidden = view === 'skipped',
      summary = view === 'summary';
    $('tabs').replaceChildren(
      ...tabs.map(k => {
        const b = button(l(k), () => setTab(k), '');
        b.dataset.view = k;
        b.setAttribute('aria-pressed', String(k === view));
        b.append(el('span', 'badge' + (data[k].length ? '' : ' zero'), String(data[k].length)));
        return b;
      })
    );
    const filter = $('brandFilter');
    const old = filter.value;
    filter.hidden = hidden;
    const brands = [...new Set(data[view].map(i => i.brand).filter(Boolean))].sort();
    filter.replaceChildren(new Option(t('全部品牌', 'All brands'), ''));
    for (const brand of brands) filter.add(new Option(brand, brand));
    if (brands.includes(old)) filter.value = old;
    const q = $('search').value.toLowerCase().trim();
    rows = data[view].filter(
      i =>
        (!filter.value || i.brand === filter.value) &&
        (!q ||
          [
            i.model,
            i.brand,
            i.family,
            i.raw,
            i.note,
            i.kind && category(i.kind),
            i.line,
            ...(i.hints || []),
          ]
            .join(' ')
            .toLowerCase()
            .includes(q))
    );
    $('search').placeholder = hidden
      ? t('搜索原文', 'Search input')
      : t('搜索型号、品牌或类别', 'Search code, brand, category');
    name($('search'), $('search').placeholder);
    name(filter, t('按品牌筛选', 'Filter by brand'));
    name($('prev'), t('上一页', 'Previous'));
    name($('next'), t('下一页', 'Next'));
    const note = dirty
      ? t('原文已更改，请重新识别。', 'Input changed. Parse again to update results.')
      : summary
        ? t(
            '按品牌、完整型号、单位合计。待复核与已排除项不计入，重复询价请先排除。',
            'Grouped by brand, full code and unit. Check repeats. Flagged and excluded items stay out.'
          )
        : view === 'review'
          ? t(
              '点击任一行核对原文并修改，确认后计入合并清单。',
              'Open a row to check the source and confirm it before grouping.'
            )
          : hidden
            ? t(
                '这里保留没有提取到型号的行。可点右侧加号补录。',
                'These lines have no detected code. Select + to add an item.'
              )
            : '';
    $('hint').hidden = !note;
    $('hint').textContent = note;
    $('hint').className = 'hint' + (dirty || view === 'review' ? '' : ' neutral');
    const titles = hidden
      ? [
          ['source', 'qtycol'],
          ['raw', ''],
          ['status', 'flagcol'],
          ['', 'actioncol'],
        ]
      : [
          ['model', 'partcol'],
          ['brand', 'brandcol'],
          ['qty', 'qtycol'],
          [summary ? 'source' : 'status', 'flagcol'],
          ['', 'actioncol'],
        ];
    $('thead').replaceChildren(
      el(
        'tr',
        '',
        ...titles.map(([key, cls]) => {
          const v = key === 'brand' ? t('品牌 / 类别', 'Brand / category') : label(key, lang());
          const th = el('th', cls, v);
          if (!key) name(th, t('操作', 'Action'));
          return th;
        })
      )
    );
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.max(0, Math.min(page, pages - 1));
    const entries = rows.slice(page * pageSize, (page + 1) * pageSize);
    $('tbody').replaceChildren(...entries.map(rowFor));
    $('grid').scrollTop = 0;
    $('empty').hidden = !!entries.length;
    const blank = dirty
      ? t('点击“识别型号”更新结果', 'Parse the updated input')
      : data[view].length
        ? t('没有符合筛选条件的结果', 'No results match these filters')
        : view === 'review'
          ? t('没有待复核的项目', 'No flagged items')
          : summary
            ? t('暂无可合并的明细，请先复核。', 'Check the flagged items first.')
            : hidden
              ? t('没有未提取的行', 'No unparsed lines')
              : result.skipped.length
                ? t('未识别出型号，请查看“未提取”。', 'No codes found. Check Unparsed.')
                : t(
                    '粘贴询价内容或选择文件，再点击识别。',
                    'Paste a request or select a file, then parse.'
                  );
    $('empty').replaceChildren(icon('list'), el('p', '', blank));
    const count = new Set(rows.map(i => i.brand).filter(Boolean)).size;
    $('count').textContent =
      t('共 ' + rows.length + ' 条', rows.length === 1 ? '1 row' : rows.length + ' rows') +
      (!hidden && count
        ? t(' · ' + count + ' 个品牌', count === 1 ? ' · 1 brand' : ' · ' + count + ' brands')
        : '');
    $('page').textContent = page + 1 + ' / ' + pages;
    $('prev').disabled = page === 0;
    $('next').disabled = page >= pages - 1;
    $('copy').disabled = dirty || !rows.length || hidden;
    $('export').disabled = dirty || (!result.items.length && !result.skipped.length);
    $('add').disabled = dirty;
  }

  $('brandFilter').onchange = $('search').oninput = () => {
    page = 0;
    render();
  };
  $('prev').onclick = () => {
    page--;
    render();
  };
  $('next').onclick = () => {
    page++;
    render();
  };
  $('add').onclick = () => add();
  return {
    render,
    update(next, { reset = false, stale = false } = {}) {
      dirty = stale;
      result = next;
      groups = summarize(result.items);
      const buckets = new Map();
      for (const i of result.items) {
        if (i.excluded) continue;
        const key = groupKey(i);
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(i.id);
      }
      repeats = new Map();
      for (const ids of buckets.values())
        if (ids.length > 1) for (const id of ids) repeats.set(id, ids.length);
      if (reset) {
        view = 'detail';
        page = 0;
        resetView();
      }
      render();
    },
    current() {
      return { view, rows };
    },
    detail() {
      setTab('detail');
    },
  };
}
