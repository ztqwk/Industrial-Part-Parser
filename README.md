# Industrial Part Parser

[简体中文](README.zh-CN.md) · [Family examples and references](docs/sources.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

Turn industrial automation requests for quotation (RFQs) into a list of part numbers, manufacturers, quantities and units. Check uncertain entries against the original lines, then export the grouped list to Excel. Works offline in English and Chinese.

**[Download the offline app](https://github.com/ztqwk/Industrial-Part-Parser/releases/latest)** and open the `.html` asset in a recent desktop browser. Or choose **Code → Download ZIP**, extract the archive and open `index.html`. No server, account, API key or package installation is needed.

![English workspace showing two spellings of the same Siemens code, a missing quantity and an unfamiliar part](docs/workspace-en.png)

## Check a request

1. Start with the built-in [example](examples/rfq.txt). It gives 8 entries, 2 flagged entries, 5 groups and 1 unparsed greeting. The two Siemens lines add up to 6 pcs.
2. Click **Clear**, paste a request and press **Ctrl+Enter** or **⌘+Enter**. Alternatively, drop in the [two-sheet demo workbook](examples/demo.xlsx), choose a worksheet and verify the header and column mapping.
3. Open **Review** to check quantities, units, brand conflicts and unfamiliar codes. Choose a row to edit it or exclude a duplicate. **Unparsed** keeps lines without a detected code so you can add missed parts.
4. Open **Grouped** and click a total to trace its source entries. Exclude repeated forwards before you quote. Save your export before reloading the page.

| Input | Result |
| --- | --- |
| `Siemens 6ES7214-1AG40-0XB0 2 pcs` and `6es7 214-1ag40-0xb0 4 EA` on separate lines | One Siemens group with 6 pcs |
| `OMRON E2E-X5ME1 2M 12 pcs` | The cable length stays in the part number |
| `SMC SY5120-5LZD-01` | Missing quantity, kept out of totals |
| `EL1008 12 pcs per box` | A package size needs a confirmed purchase quantity |
| `EL1008 2 pcs or MADLN15SG 3 pcs` | Both alternatives require review |

### Find parts mentioned only in a title or description

Import the [synthetic lookup table](examples/lookup.csv). Under **Extra column for missed parts (optional)** choose **D · Technical details**. If the primary input has no rule or catalog match, the app checks the mapped title and the selected column. This adds three entries to **Review**. They do not inherit the quantity column. **Grouped** still shows just the original 3 pcs. Check the request before confirming any extra part. The option starts off.

## What the results mean

The built-in [103 patterns across 28 manufacturers](docs/sources.md) cover selected families of PLCs, drives, sensors, relays, valves and other components. Rules preserve meaningful suffixes, normalize common spaces and dashes, and do not exchange `O` with `0` or `I` with `1`.

- **Pattern** means the string fits a family rule. Check the complete ordering code, options, ratings and compatibility with the manufacturer before quoting or ordering. This tool cannot establish product existence, authenticity, availability or interchangeability.
- **Catalog** means an exact normalized code was found in a CSV you supplied. Load [catalog.csv](examples/catalog.csv) to resolve the synthetic `DEMO-7048-X`. Use unique `Model,Brand,Category` columns. Category is optional. Use single-token codes with letters, digits and common part separators. A conflict with an existing family goes to review.
- **Grouped** adds entries with the same normalized brand, full code and unit. `pcs`, `EA`, `件` and `台` count as pieces. Sets, pairs and blank units stay separate. Flagged and excluded entries do not contribute. Repeated lines are additive, even when identical.
- **Confirmed** means someone saved a manual correction. Review each entry in context. A line with a partial match may still contain a missed part.

## Inputs, outputs and privacy

| Operation | Scope |
| --- | --- |
| Paste or open | TXT, CSV, TSV, or one visible sheet from a standard XLSX file. Set part columns to **Text** in the source workbook to preserve leading zeros. |
| Copy or export CSV | Current filtered view across all pages. Copy is unavailable in Unparsed. |
| Export XLSX | Full batch in Grouped, All items, Review and Unparsed sheets. Quantity cells are numeric and part numbers are text. |
| Export JSON | Full batch with machine-readable issue codes, source line numbers and group membership. |
| Counts only · JSON | Full batch totals for rows, entries, match methods and review flags. Excludes model numbers, quantities, worksheet names, brands and free text. |

For local comparisons, use **Export → Counts only · JSON**. A match counts a row once, even if several codes were found or one needs review. A match count alone cannot measure accuracy. Even counts may reveal activity in a small batch.

The app makes no network requests and stores no project history. Reloading clears the working data, corrections and local catalog. The default exports omit original input lines. **Check sheet names, notes and extracted fields before sharing.** Files you save and text you copy remain outside the app.

Up to 10 MiB per file, 10,000 data rows, 20,000 entries, 2 million text characters, 4,096 characters per row, 256 columns and 150,000 cells. Further archive limits apply. Formulas are never calculated. Hidden rows and detected formula values in mapped fields require review. Numeric spreadsheet display formats are not reconstructed. No OCR, PDF, legacy XLS, encrypted or macro-enabled workbooks. See [data handling](SECURITY.md).

## Command line and JavaScript

Run from the extracted source directory with Node.js 22 or newer. The parser and CLI use no third-party runtime packages. Use the browser app for XLSX.

```sh
node cli.js examples/rfq.txt
node cli.js --stats examples/rfq.txt
node cli.js --csv summary --lang zh examples/rfq.csv
node cli.js --catalog examples/catalog.csv --csv review examples/rfq.txt
printf 'LC1D09M7 2 pcs\n' | node cli.js
```

The default output is JSON with `schemaVersion`, `items`, `skipped` and `summary`. Choose `--csv summary`, `detail`, `review` or `skipped` for a single table. Use `--stats` on its own or with a catalog. It cannot be combined with `--csv` or `--raw`. Add `--raw` only when the recipient should see the original lines. A successful parse can still contain unresolved rows. Inspect `issues` and `skipped` before using totals.

```js
import { parse, summarize } from './src/index.js'

const { items, skipped } = parse('LC1D09M7 2 pcs\nLC1D09M7 1 set\nSY5120-5LZD-01')
console.log(summarize(items).map(group => [group.qty, group.unit]))
// [[2, 'pcs'], [1, 'set']]
console.log(items[2].issues, skipped.length)
// ['missingQty'] 0
```

The in-memory JavaScript API includes raw lines. See [parser and report contracts](docs/api.md) for a safe export example and column overrides.

## Maintenance

[@ztqwk](https://github.com/ztqwk) is the primary maintainer for issue triage, rule changes and releases. For a missed code, include a synthetic input, expected output and a public manufacturer reference. Keep real quotes and customer files private.

Run `node --test tests/*.test.js` for the core suite. The [contributor guide](CONTRIBUTING.md) covers the browser build, offline tests and release checks.

[MIT licensed](LICENSE). Manufacturer names and product identifiers belong to their respective owners. This independent project has no manufacturer affiliation.
