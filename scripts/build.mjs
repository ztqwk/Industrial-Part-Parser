import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const hash = text => createHash('sha256').update(text).digest('base64');
const { version } = JSON.parse(await read('package.json'));
const result = await build({
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  entryPoints: ['src/app.js'],
  format: 'iife',
  bundle: true,
  platform: 'browser',
  charset: 'utf8',
  target: 'es2022',
  write: false,
  legalComments: 'none',
  loader: { '.txt': 'text', '.csv': 'text' },
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await read('src/app.css');
const substitutions = {
  SCRIPT_HASH: hash(js),
  STYLE_HASH: hash(css),
  JS: js,
  CSS: css,
  LICENSE: await read('LICENSE'),
  VERSION: version,
  DIAGRAM: await read('src/rail.svg'),
};
const template = (await read('src/template.html'))
  .replace('<!-- INLINE_STYLES -->', '<style>__CSS__</style>')
  .replace('<!-- INLINE_SCRIPT -->', '<script>__JS__</script>');
const page = template.replace(/__([A-Z_]+)__/g, (_, k) => {
  if (!(k in substitutions)) throw Error(k);
  return substitutions[k];
});
for (const kind of ['style', 'script']) {
  const block = page.match(new RegExp('<' + kind + '>([\\s\\S]+?)</' + kind + '>'))?.[1];
  if (!block || !page.includes("'sha256-" + hash(block) + "'"))
    throw Error('Inline ' + kind + ' failed the CSP check');
}
await writeFile(new URL('../index.html', import.meta.url), page);
console.log('Built index.html (' + Buffer.byteLength(page) + ' bytes).');
