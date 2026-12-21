In short:

- **Synthesis: signed values made from slices keep their sign:** `toVerilog` wrote `$signed(16'(a >> 0) ^ k)`, which Yosys
  reads as an unsigned value of `a`'s width.

In detail:

- **The sign of an expression on a slice (#9280):** `toVerilog` casts the operand of `$signed` / `$unsigned` to its own
  width when it is an operator's text with no cast of its own (`&`, `|`, `^`, `?:`), and shifts a signed value right
  logically, or rotates it, as unsigned; a signed operand of an unsigned expression is written `$unsigned` at its own width
  too.
