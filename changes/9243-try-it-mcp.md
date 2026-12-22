In detail:

- **The MCP's `try_it` on a truth table, a Boolean algebra, a Petri net and an HDL module (#9243):** `file` one of them and
  `cycles` its inputs per step, through the functions of the interface's Try it: a table's row, outputs and don't cares; a
  Petri net's transitions fired, marking and outputs, a deadlock said; a VHDL or Verilog source's `module` as its RTL
  schematic. One with errors, a package or a test bench is refused, saying why (`server/mcp-try-model.js`).
