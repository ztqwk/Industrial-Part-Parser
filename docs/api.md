# Using the parser

[README](../README.md) · [中文使用说明](../README.zh-CN.md) · [Rule references](sources.md)

## Text and catalogs

Run the following examples from the source directory as ES modules. Use `node --input-type=module` for code on standard input.

```js
import { readFileSync } from 'node:fs'
import { parse, makeCatalog, readDelimited, summarize } from './src/index.js'
import { jsonReport } from './src/report.js'

const catalog = makeCatalog(readDelimited(readFileSync('examples/catalog.csv', 'utf8')))
const result = parse('DEMO-7048-X 5 pcs\nLC1D09M7', { catalog })
const pending = result.items.filter(item => item.issues.length && !item.excluded)
console.log(pending[0].issues) // ['missingQty']
console.log(summarize(result.items)[0].qty) // 5
console.log(JSON.stringify(jsonReport(result))) // excludes original lines
```

`parse(text, options)` detects tab-separated content and delimited data with recognized headers. Set `format` to `'text'` for free-form input, `'csv'` for a delimited file, or `'tsv'` to force tabs. Text files should use UTF-8. `decodeText(bytes)` also accepts BOM-marked UTF-16 and tries GB18030 if UTF-8 fails.

The local catalog maps a normalized model to a brand and an optional category. A duplicate key raises `catalogDuplicate`. A matching catalog entry sets the displayed brand. If a built-in pattern indicates a different brand, `catalogConflict` keeps the row out of totals. Use the browser editor to resolve conflicts.

## Headerless tables

`readDelimited` returns records with one-based physical start lines, including for quoted, multiline cells. Column indexes in a mapping are zero-based. The value `-1` disables an assignment. `header` indexes the parsed rows. `start` is the index of the first data record.

```js
import { readDelimited, detectColumns, parseTable } from './src/index.js'

const rows = readDelimited('2,LC1D09M7,pcs\n8,MADLN15SG,pair')
const mapping = { ...detectColumns(rows), header: -1, start: 0, qty: 0, model: 1, unit: 2 }
const result = parseTable(rows, { mapping, sheet: 'Demo' })
console.log(result.items.map(i => [i.line, i.model, i.qty]))
// [[1, 'LC1D09M7', 2], [2, 'MADLN15SG', 8]]
```

`detectColumns` scans up to the first 20 nonempty records. Repeated candidate columns require review. After assigning all conflicting columns explicitly, reset `mapping.ambiguous` to `[]`. Assign distinct columns for part, manufacturer, quantity, unit and optional supplement. A supplement requires a mapped model or description. An explicit table quantity has priority over a single inline count. Disagreement sets a review flag.

## Optional lookup and local comparison

`mapping.supplement` defaults to off (omit it or use `-1`). With a zero-based column index, a row without a primary pattern or catalog hit also checks the mapped description, if unused, and the extra column. A blank model or a placeholder such as `N/A` can already use its mapped title as the primary input. Extra matches are deduplicated by normalized code within a row. The app preserves primary candidates and discards unrecognized extra tokens. A supplemental entry can have its own inline amount, but never inherits the row's quantity. It needs confirmation even if an amount is present.

```js
import { readFileSync } from 'node:fs'
import { readDelimited, parseTable, summarize } from './src/index.js'
import { statsReport } from './src/report.js'

const rows = readDelimited(readFileSync('examples/lookup.csv', 'utf8'))
const first = parseTable(rows)
const extra = parseTable(rows, { mapping: { ...first.mapping, supplement: 3 } })
console.log(statsReport(first).rowsWithMatch, statsReport(extra).rowsWithMatch) // 1 3
console.log(statsReport(extra).flags.supplemental) // 3
console.log(summarize(extra.items).map(g => [g.qty, g.unit])) // [[3, 'pcs']]
```

`statsReport(result)` returns counts for the complete batch. Source rows are identified by worksheet and line. Each manual addition without a source line counts separately. `rows` is the sum of four mutually exclusive categories.

| Field | Row definition |
| --- | --- |
| `rowsWithMatch` | At least one pattern or catalog match, including matches that need review or were excluded. |
| `rowsWithCandidatesOnly` | A candidate but no pattern or catalog hit. |
| `rowsManualOnly` | Only manual entries. |
| `skippedRows` | No extracted entry. |

`entries` and `byMethod` include excluded entries. `review` and `flags` exclude them. Each entry can have several flags, counted once each. Unrecognized flag names map to `other`. The output contains only fixed keys and numbers, including the schema version. Use it to compare behavior locally. A human-checked reference set is needed to measure precision and recall.

## Data returned

| Value | Meaning |
| --- | --- |
| `items` | One record per extracted part with a batch-local ID, source line, optional sheet, normalized model, brand, category key, family, rule ID, method, numeric quantity or `null`, unit and issues. |
| `method` | `pattern`, `catalog`, `candidate` or `manual`. It describes how the row was obtained. Always check `issues` as well. |
| `skipped` | Nonempty lines with no extracted part. A partially parsed line will only appear in `items`. |
| `summarize(items)` | One row per normalized brand, full code and unit. `ids` and `lines` trace contributing entries. Only positive quantities with a brand and model count. Excluded and flagged rows stay out. |
| `jsonReport(result)` | JSON-safe object with `schemaVersion: 1`, `summary`, `items` and `skipped`. UI names are localized in Excel and CSV. JSON keeps internal identifiers. |

The parser retains input for interactive review. Mapped tables use the selected product fields and mapped title. Supplemental entries can carry the full text of the field where the match was found. Unmapped rows can contain all columns. `jsonReport` and `report` omit `raw`, `original`, `hints` and `initialIssues` by default. Set `{ raw: true }` to include the source fields where available. Other fields such as model, sheet, brand and notes can still contain sensitive information. Do not log raw parser results from private documents.

## Review codes

| Codes | Follow-up |
| --- | --- |
| `unmatched`, `suffix`, `coil` | Check the complete code, option suffix and coil voltage against a suitable reference. |
| `confusable` | A single O/0 or I/1 change might fit a family. Compare the original marking. No character is silently changed. |
| `supplemental` | Verify that the additional part was requested and confirm the quantity separately. |
| `brandConflict`, `catalogConflict` | Resolve brand disagreement with the incoming request or local catalog. |
| `missingQty`, `ambiguousQty`, `bareQty`, `invalidQty`, `fraction` | Obtain a definite positive quantity in the intended unit. Do not infer a default of one. |
| `alternative` | Confirm which of the listed alternatives are needed. |
| `unitConflict`, `qtyConflict`, `unfamiliarUnit` | Compare units and amounts in the header, mapped cells and inline text. |
| `multiColumn`, `formula`, `hidden` | Check mappings, saved spreadsheet values and row visibility. |

The valid quantity range is greater than zero and at most 999,999,999, with up to six decimal places. Grouping sums millionths using integers, then produces JavaScript numbers. Large totals can lose decimal precision when converted to numbers. Reconcile against the original records before financial use.

## Errors and limits

`ParseError` exposes a machine-readable `code` and a source `line` when available. Oversized batches, invalid mappings and malformed explicit CSV inputs stop the parse. A valid input with no recognizable code can instead return only skipped rows. The CLI writes errors to standard error and exits with status 1.

The web app reads each selected XLSX sheet locally. It supports ordinary stored and DEFLATE-compressed ZIP members, up to 1,500 entries, 20 MiB per expanded member and 56 MiB total expanded size. It ignores external workbook relationships and reads saved formula values without executing them. Export uses plain text and numeric cells. No formulas or macros are generated.
