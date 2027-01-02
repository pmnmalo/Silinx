In detail:

- **A VHDL `?=` or `?/=` with a `-` translated to Verilog (#12190)**: `v ?= "01--"` was `v == 4'b01xx`, which is never true, with no message; it is
  `(v & 4'b1100) == 4'b0100`. A `-` known only as it runs, and an `X`, `Z`, `W` or `U` in the literal, are an error. Test: translate-matching.
