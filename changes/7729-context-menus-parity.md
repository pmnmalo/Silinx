In detail:

- **MCP parity of the context menus and Properties (#7729):** `core/mcp-parity-context.js` maps every item of the
  Design pane's rows' menus (the project's, a device's, a module's, a device's file, a Zynq's PS), of the bench's part
  menu and every field of a device's Properties to the MCP tools that do it, or why it has none, as `core/mcp-parity.js`
  does for the menu bar (#4751); `test/mcp-parity-context.test.js` checks its tools are the server's and its fields node
  settings `edit_circuit` sets, and `test/ui/mcp-parity-context.test.js` walks the menus and Properties on the examples
  (lock-fpga, uart-two-fpga, uart-fpga-pico, regs-zynq), failing on an item the table does not know. From the 2026-12
  compliance audit (#7720); docs: ARCHITECTURE.
