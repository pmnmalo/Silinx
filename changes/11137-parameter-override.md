In short:

- Verilog: `#(.S(a + b))` keeps the carry when the parameter `S` is wider than `a` and `b`. A warning says so where ISE would build another value.

In detail:

- **What an instance or a `defparam` gives a parameter with a range or a type is computed as wide as the parameter (#11137):** 4 + 5 of two 3-bit values is 9 in a `[3:0]`, as in Icarus Verilog. Where the expression's own width gives another value (1), a warning at that line says both, for ISE builds that one, as Verilator and Yosys do: in Check Syntax, the simulation and the synthesis's log, and in the MCP server's builds with Vivado or Quartus, which now begin with the design's own warnings.
