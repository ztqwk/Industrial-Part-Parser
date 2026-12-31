# Contributing / 参与贡献

You can report a missed code, an incorrect quantity, a false positive, or an import problem. One short synthetic line and the expected result are usually enough. For new families, include a link to an official catalog or product page.

欢迎提交误识别、漏识别、单位错误或导入问题。请提供最小模拟样例、预期结果和厂商公开资料。不要上传真实询价单、邮箱、采购价格、客户资料或内部字典。

## Work on a rule

1. Write a failing test with the requested behavior in `tests/`. Use independently written examples, including at least one near miss, such as a plausible suffix or a voltage that must stay out of the count.
2. For a new family, add an anchored pattern with a unique ID in [src/rules.js](src/rules.js). Preserve separators that distinguish variants. Keep custom company codes in a local CSV.
3. Add the reference and code to [docs/sources.md](docs/sources.md). Flag examples based only on a family structure. Update the English and Chinese coverage counts if they change.
4. Run all tests. Check the example in the browser, including the review reason and grouped amount. Rebuild `index.html` from the source and include it in the change.

Use a public part-number example or invent a clearly synthetic one. Keep private catalogs, statistics, screenshots and excerpts from real requests out of commits, issues and test logs. When comparing counts locally, check which entries changed and why. A larger match count alone cannot establish an improvement in accuracy.

For a table change, import [lookup.csv](examples/lookup.csv) twice. Enable the last lookup selector for column D only on the second import. Expect three extra review entries, no change to grouped quantities and no unselected note text in the detailed output. Check that the counts export contains only fixed keys and numbers.

For an interface change, check both languages, keyboard operation, a narrow viewport and an offline browser. Keep new labels and explanations available in Chinese and English.

## Build and test

Node.js 24 and the pnpm version pinned in [package.json](package.json) are recommended for development. Only development dependencies need installation. From the project root, the core tests also run directly with Node.js 22 or newer.

```sh
node --test tests/*.test.js
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm format:check
pnpm check
```

`pnpm check` runs the core tests, builds the standalone app with esbuild, and opens it in a disconnected Playwright browser. To use an installed Google Chrome on macOS or Linux, skip the Chromium installation and run `PLAYWRIGHT_CHROME=chrome pnpm check`. To run only the browser suite after building, use `pnpm test:browser`.

The build computes the content security policy hashes for the inline script and style. Edit the files in `src/`, then run `pnpm build`. Hand-editing the generated HTML can prevent it from running.

## Project layout

| Area | Files |
| --- | --- |
| Input, rules and grouping | `src/table.js`, `src/normalize.js`, `src/rules.js`, `src/quantity.js`, `src/parser.js` |
| Workbook support | `src/archive.js`, `src/xlsx.js` |
| Reports and CLI | `src/report.js`, `cli.js` |
| Browser interface | `src/app.js`, `src/import.js`, `src/results.js`, `src/dialogs.js`, `src/language.js`, `src/ui.js` |
| UI assets and build | `src/template.html`, `src/app.css`, `src/icons.js`, `src/rail.svg`, `scripts/build.mjs` |

## Review and releases

The primary maintainer [@ztqwk](https://github.com/ztqwk) handles issue triage, rule review and releases. Please explain what changed, how it was tested and what remains uncertain. Keep contributions under the project’s MIT license.

Before releasing, review staged files for sensitive data and unneeded binaries, verify a clean rebuild, run the offline browser suite against the extracted archive, and check the exported workbook independently. Recheck documentation and any screenshots that changed. Use the version in `package.json` and record user-visible changes in [the changelog](CHANGELOG.md).
