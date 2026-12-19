In short:

- An assistant sees and applies the quick fixes ("Fix: …") of Check Syntax's messages, as the Errors tab and the editor offer them.

In detail:

- **The quick fixes in the MCP server (#8947):** `check_syntax` lists each error's and warning's quick fixes (`fixes`: their titles), as
  the Errors / Warnings tabs show them (`core/quickfix.js`, the same function, the first three of a message), and the
  new `quick_fix` (the files set) lists the fixes of a line or applies one: the file written, its messages checked
  again. No fix on a drawing's generated HDL (its drawing is edited) nor on a file that is no VHDL or Verilog source.
  `fixModules` gives a compiled library's modules as the fixes take them. Tests: mcp-quickfix,
  mcp, mcp-modules.
