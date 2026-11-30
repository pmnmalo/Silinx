In short:

- **The editor marks the compilers' errors on their lines:** Compile Firmware's errors and warnings, and any other run's
  with a file and a line, are underlined in the open editor of that file, in every language; an Arduino's or a PIC24's
  assembly program is checked as you type, and its toolbar has Check Syntax.

In detail:

- **A run's messages on their lines (#6465):** the console's errors and warnings of a run (Compile Firmware, an
  implementation), by file and line, are marked in the open editors of those files (`setRunDiagnostics` of
  `web/js/editor.js`, from `renderDiagnostics` of `web/js/console.js`), every language's editor drawing its marks.
- **An assembly program's check (#6465):** `core/asm-check.js` assembles an AVR's `.asm` (Silinx's AVR assembler) or a
  PIC24's `.s` / `.asm` (silinx-pic24's) as Compile Firmware does, nothing written: the editor's check as it is typed,
  its toolbar's Check Syntax ("Analyzing AVR assembly file …"), and the MCP server's `check_syntax` with `file`
  (`server/mcp-check-file.js`), the same lines. `test/asm-check.test.js`, `test/mcp-check-file.test.js`,
  `test/ui/editor-asm-check.test.js`.
