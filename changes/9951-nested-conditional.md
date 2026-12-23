In detail:

- **Verilog translated to VHDL, a `?:` inside an operation inside another (#9951):** it takes the sign and the width of the whole
  expression; the signal made for it had those of the inner one alone.
