# Changelog

## 0.2.0

- Added 46 family patterns across motion control, robot parts, PLCs, operator panels and monitoring equipment. The rule list now covers 103 patterns from 28 manufacturers.
- Recognize more bilingual RFQ headers and quantity forms such as `Piece(s)`, `Set(s)` and `Box(es)`. Keep unfamiliar suffixes and possible O/0 or I/1 mistakes visible for review.
- Keep common package sizes, periodic demand and alternative quantities out of automatic totals in free text.
- Added optional lookup in a title and one extra column. Additional matches require review and do not inherit the row's quantity.
- Exclude unrelated columns from mapped review text. Reduce false candidates from contact labels, reference numbers and technical specifications.
- Added **Counts only · JSON**, CLI `--stats` and `statsReport` for offline comparisons. Included a synthetic [lookup example](examples/lookup.csv) and regression tests.

## 0.1.0

- Added an offline English and Chinese interface for text, CSV, TSV and XLSX requests.
- Added 57 family rules for 20 manufacturers, references and a local catalog for exact codes.
- Added source-line review, manual corrections, exclusions and grouping by brand, part number and unit.
- Added Excel, CSV and JSON reports, a Node.js command line and an ES module API.
- Included synthetic examples and tests covering parser behavior, spreadsheets, privacy and browser interaction.
