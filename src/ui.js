import { icon } from './icons.js';
import { t, message } from './language.js';
export const $ = id => document.getElementById(id);
export function el(tag, cls, ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children);
  return node;
}
export function button(text, action, cls = 'button', glyph = '') {
  const node = el('button', cls, text);
  if (glyph) node.prepend(icon(glyph));
  node.type = 'button';
  node.onclick = action;
  return node;
}
export function field(title, control, wide = false) {
  return el('label', wide ? 'formlabel full' : 'formlabel', title, control);
}
export function select(id, options, value) {
  const node = el('select');
  node.id = id;
  for (const [v, caption] of options) node.add(new Option(caption, v));
  if (value != null) node.value = value;
  return node;
}
export function input(id, value = '', max = 80) {
  const node = el('input');
  node.id = id;
  node.value = value ?? '';
  node.maxLength = max;
  node.spellcheck = false;
  return node;
}
export function name(node, title) {
  node.setAttribute('aria-label', title);
  node.title = title;
}
export function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('toast').hidden = true), 3200);
}
export function error(e, place = 'error') {
  const node = $(place);
  node.hidden = !e;
  node.textContent = e ? (typeof e === 'string' ? e : message(e)) : '';
}
export function download(blob, filename) {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const close = () => $('modal').close();
export function modal(title, { wide = false, submit, onSave, extras = [], cancel } = {}) {
  const dialog = $('modal');
  error(null, 'modalError');
  $('modalTitle').textContent = title;
  dialog.setAttribute('aria-labelledby', 'modalTitle');
  dialog.classList.toggle('wide', wide);
  $('modalBody').replaceChildren();
  $('modalFoot').replaceChildren(...extras);
  if (submit) {
    const save = el('button', 'primary', submit);
    save.type = 'submit';
    save.id = 'save';
    $('modalFoot').append(button(cancel || t('取消', 'Cancel'), close), save);
  }
  $('modalForm').onsubmit = async event => {
    event.preventDefault();
    if (!submit) return;
    const save = $('save');
    if (save.disabled) return;
    try {
      save.disabled = true;
      if ((await onSave()) !== false) close();
    } catch (e) {
      error(e, 'modalError');
    } finally {
      save.disabled = false;
    }
  };
  if (!dialog.open) dialog.showModal();
  $('modalBody').scrollTop = 0;
  return $('modalBody');
}
export function previewTable(rows) {
  const table = el('table');
  const [head, ...body] = rows;
  table.append(el('thead', '', el('tr', '', ...head.map(v => el('th', '', String(v))))));
  const tb = el('tbody');
  for (const row of body) {
    const tr = el('tr');
    for (const v of row) {
      const c = el('td', '', String(v ?? ''));
      c.title = String(v ?? '');
      tr.append(c);
    }
    tb.append(tr);
  }
  table.append(tb);
  return el('div', 'preview', table);
}
