import { brands, matchRule } from './rules.js';

export function clean(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
    .replace(/[‐‑‒–—―−﹣]/g, '-')
    .replace(/[\u00a0\t\r\n ]+/g, ' ')
    .trim()
    .toUpperCase();
}

// Preserve significant separators. Only join complete, recognized variants.
export function normalizeModel(value) {
  const text = clean(value).replace(/\s*([./-])\s*/g, '$1');
  const code = text
    .replace(/^(OS[AE]10[45])ET$/, '$1-ET')
    .replace(/^DOP ?(1\d{2}[A-Z]{1,2}(?:\d{2})?)$/, 'DOP-$1')
    .replace(/^20D-([A-Z0-9]+)$/, '20D$1')
    .replace(
      /^(6EP\d) ?(\d{3})[ -]?(\d[A-Z]{2}\d{2})(?:[ -]?(\d[A-Z]{2}\d))?$/,
      (_, p, n, a, b) => p + n + '-' + a + (b ? '-' + b : '')
    )
    .replace(/^(3UF7) ?(\d{3})[ -]?(\d[A-Z]{2}\d{2})-?(\d(?:[A-Z]{2}\d)?)$/, '$1$2-$3-$4')
    .replace(
      /^(6(?:ES7|AV[26]|SL\d|GK\d|AU1)|1F(?:K7|T[67]|L6)) ?(\d{3})[ -]?([A-Z0-9]{5})(-?| )([A-Z0-9]{4})(-Z)?$/,
      (part, p, n, a, sep, b, z) =>
        sep === ' ' && /^\d{4}$/.test(b) ? part : p + n + '-' + a + '-' + b + (z || '')
    );
  return code !== text && matchRule(code) ? code : text;
}

// A plain trailing 3 or 3000 can be the order amount. Never use it to finish a short code.
export function joinModelBlocks(text) {
  return text.replace(
    /\b(?:(?:6(?:ES7|AV[26]|SL\d|GK\d|AU1)|1F(?:K7|T[67]|L6)) *\d{3}[ -]*[A-Z0-9]{5}[ -]*[A-Z0-9]{4}|6EP\d *\d{3}[ -]*\d[A-Z]{2}\d{2}(?:[ -]*\d[A-Z]{2}\d)?|3UF7 *\d{3}[ -]*\d[A-Z]{2}\d{2}(?: *- *)?\d(?:[A-Z]{2}\d)?|DOP *-? *1\d{2}[A-Z]{1,2}(?:\d{2})?)(?![A-Z0-9])/g,
    part => {
      const code = normalizeModel(part);
      return matchRule(code) ? code : part;
    }
  );
}

const aliases = new Map(brands.flatMap(([name, ...rest]) => [name, ...rest].map(a => [clean(a), name])));
const brandTokens = new RegExp(
  '(?:^|[^A-Z0-9])(' +
    [...aliases.keys()]
      .sort((a, b) => b.length - a.length)
      .map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|') +
    ')(?![A-Z0-9])',
  'g'
);

export function canonicalBrand(name) {
  return aliases.get(clean(name)) || String(name ?? '').trim();
}

export function findBrands(value) {
  const matches = [];
  for (const m of clean(value).matchAll(brandTokens)) {
    const start = m.index + m[0].length - m[1].length;
    // "AB 1756-IB16" names a manufacturer. An "AB" segment in XYZ-1200-AB is part of the code.
    const end = start + m[1].length;
    if (
      /^[A-Z]/.test(m[1]) &&
      (/[A-Z0-9][-./_+#]$/.test(m.input.slice(0, start)) || /^[-./_+#][A-Z0-9]/.test(m.input.slice(end)))
    )
      continue;
    matches.push({ start, end: start + m[1].length, brand: aliases.get(m[1]) });
  }
  return matches;
}
