In short:

- **Python checked as you type:** a MicroPython or CircuitPython program is checked by MicroPython's own compiler, so
  the editor underlines what the board would refuse, with a hint for the usual slips (a ':' missing at the end of a
  line, a block not indented, a string or a bracket not closed); Check Syntax in its toolbar.

In detail:

- **A Python program's check (#6479):** `core/py-check.js` compiles it with MicroPython's WebAssembly port (the
  `@micropython/micropython-webassembly-pyscript` package Silinx has: `compile()`, nothing run), its error by line with
  MicroPython's message and the hint of a student's usual slip; the editor's check as typed (asynchronous, as the
  constraints'), its toolbar's Check Syntax ("Analyzing Python file …") and the MCP's `check_syntax` with `file`, the
  same lines. Where MicroPython cannot be loaded (the standalone page with no server), no check, Check Syntax says so.
  `test/py-check.test.js` (every example's program clean), `test/mcp-check-file.test.js`, `test/ui/editor-py-check.test.js`.
