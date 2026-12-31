# Data handling and security

The standalone browser app runs locally without accounts, network access, external scripts or an application database. The browser can retain downloads or clipboard content. Browser extensions, organizational policies, synchronized folders and other software on the computer are outside this project's control.

- Use a trusted copy of the app. To reproduce the build, follow [the development instructions](CONTRIBUTING.md).
- Open only spreadsheets you have permission to process. The importer limits ZIP expansion, rejects recognized macro projects and encrypted ZIP entries, and does not evaluate formulas. Unexpected or complex workbooks may be rejected.
- Check the local column preview before importing. It can display all fields. With mapped model or description columns, review text uses the product fields. A supplemental hit can include its source text. Free text and unmapped tables can contain whole lines. Contact detection is incomplete. Remove sensitive data before pasting or importing whenever possible.
- Detailed exports omit original lines by default. They still include extracted identifiers, worksheet names, notes and manually supplied fields. Check them before sharing. Use synthetic examples in public discussions.
- **Counts only · JSON** and CLI `--stats` emit batch counts with a fixed vocabulary. They omit item-level values, identifiers and notes. Small counts can still reveal business activity. Keep private comparisons local. The CLI rejects `--stats` together with `--raw` or `--csv`.
- XLSX exports write strings as text cells. CSV and clipboard outputs prefix likely spreadsheet formulas with an apostrophe. Spreadsheet programs can still reinterpret text, dates or leading zeros. Prefer XLSX for part numbers.
- The JavaScript API keeps original lines in memory for review. Use `jsonReport` when serializing results and inspect the output. See [the API documentation](docs/api.md).
- A matched pattern is an aid to review. Verify order codes and engineering specifications against the current manufacturer documentation.

## Reporting a concern

If GitHub offers **Report a vulnerability** in this repository’s Security tab, use that private channel. If it is unavailable, open a minimal issue requesting a private contact with [@ztqwk](https://github.com/ztqwk) without posting sensitive details, exploit material or private documents. Include the affected version and a brief description of the impact.

请勿在公开 Issue 中上传客户文件、个人信息或敏感的复现材料。若仓库没有私密报告入口，请仅说明受影响的版本与大致影响，联系维护者安排私下沟通。
