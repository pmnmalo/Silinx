In short:

- **More files checked as you type:** every FPGA family's constraints file (PCF, LPF, CST, CCF, XDC, QSF, as the UCF
  was), JSON files and TOML files (CircuitPython's `settings.toml`), their mistakes underlined, and Check Syntax in
  their toolbar.

In detail:

- **Every constraints file checked as typed (#6475):** a PCF, LPF, CST, CCF, XDC or QSF opens as a UCF does: checked
  as it is typed by `core/constraints-diagnostics.js` (the MCP's `check_constraints`'s), its Check Syntax running Check
  Constraints.
- **A JSON or TOML file checked (#6475):** `core/data-check.js` checks a JSON file (its verdict `JSON.parse`'s, its
  messages the same in every browser) and a TOML file (a key set twice, a value that is not one; in a `settings.toml`,
  what CircuitPython does not read: a table's keys, a triple-quoted string); the editor's check as typed, its Check
  Syntax ("Analyzing JSON file …") and the MCP's `check_syntax` with `file`, the same lines (`ownChecker` of
  `web/js/processes.js`, the assembly's too). `test/data-check.test.js`, `test/mcp-check-file.test.js`,
  `test/ui/editor-data-check.test.js`.
