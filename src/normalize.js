import { brands } from './rules.js';

export function clean(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
    .replace(/[‐‑‒–—―−﹣]/g, '-')
    .replace(/[\u00a0\t\r\n ]+/g, ' ')
    .trim()
    .toUpperCase();
}

// Preserve punctuation that distinguishes variants. O and 0, I and 1 are never exchanged.
export function normalizeModel(value) {
  return clean(value)
    .replace(/\s*([./-])\s*/g, '$1')
    .replace(
      /^(6(?:ES7|AV[26]|SL\d|GK\d|EP\d)) ?(\d{3})-?([A-Z0-9]{5})-?([A-Z0-9]{4})(-Z)?$/,
      (_, prefix, code, a, b, z) => prefix + code + '-' + a + '-' + b + (z || '')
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
