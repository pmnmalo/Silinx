In short:

- **Don't cares read back from HDL:** a module whose outputs are set to a don't care (VHDL `'-'`, `"1-0"`,
  `(others => '-')`; Verilog `1'bx`, `3'b1x0`, `'bx`), as an ASM chart's HDL writes them, can be converted to an ASM
  chart or a state diagram again: its don't cares are the chart's X.

In detail:

- **An ASM chart's don't care read from HDL (#5842):** Convert to State Machine (ASM)… and Convert to State Diagram
  (FSM)…, a chart kept in sync with its HDL, and the MCP's `convert_module` read a combinational output's don't care,
  its whole value or some of its bits, in an action or as its default, as the chart writes it (`X`, `"1X0"`,
  `3'b1x0`); the HDL of a chart with don't cares read back gives the same chart and the same HDL. A registered
  output's or a register's don't care is refused, as in the chart, and so is one inside an expression.
