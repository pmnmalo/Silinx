In detail:

- **Verilog translated to VHDL, an expression in a `for` generate (#10026):** the signal made for an expression connected to a port, or
  for a `?:` inside an expression, is declared in the generate, one for each time round; it was one for all of them, `X` where
  their values differ.
