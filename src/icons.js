const paths = {
  book: 'M4 4h5l3 2 3-2h5v15h-5l-3 2-3-2H4z M12 6v15',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 2.83c-.8.25-1 1-1 2.17 M12 17h.01',
  shield: 'M12 2 4 5V11c0 6 4 9 8 11 4-2 8-5 8-11V5z M8.5 12l2.5 2.5 5-5',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2C6 8 6 16 12 22 18 16 18 8 12 2',
  trash: 'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7m4-7v7',
  upload: 'M3 16v4h18v-4 M12 15V3m-5 5 5-5 5 5',
  reset: 'M4 5v6h6 M4 11a8 8 0 1 1 1 6',
  adjust: 'M3 6h4m4 0h10M3 17h10m4 0h4M7 4h4v4H7zM13 15h4v4h-4z',
  scan: 'M8 3H3v5 M16 3h5v5 M8 21H3v-5 M16 21h5v-5 M7 8v8m4-8v8m3-8v8m3-8v8',
  right: 'M4 12h16m-7-7 7 7-7 7',
  left: 'M15 6l-6 6 6 6',
  chevron: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  db: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12c0 4 16 4 16 0V6 M4 12c0 4 16 4 16 0',
  copy: 'M8 8h12v13H8zM16 5V3H4v13h1',
  download: 'M3 16v4h18v-4 M12 3v12m-5-5 5 5 5-5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  plus: 'M12 5v14 M5 12h14',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6M12 7h.01',
  close: 'M6 6l12 12M18 6 6 18',
  tick: 'M5 12l4 4 10-10',
  warning: 'M12 3 2 20h20L12 3z M12 9v4m0 3h.01',
  edit: 'M4 16 17 3l4 4-13 13-5 1z M14 6l4 4',
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
  folder: 'M3 5h6l2 3h10v12H3z',
  list: 'M4 6h1m3 0h12M4 12h1m3 0h12M4 18h1m3 0h12',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
