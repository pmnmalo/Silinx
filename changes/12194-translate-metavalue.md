In short:

- Translating VHDL to Verilog now refuses a comparison with a `-`, `X`, `Z`, `W` or `U`, such as `v /= "01--"`, which gave a Verilog that is never true.

In detail:

- **A VHDL comparison with a `-`, `X`, `Z`, `W` or `U` translated to Verilog (#12194)**: `v /= "01--"`, always true for a `v` of 0 and 1, was
  `v != 4'b01xx`, never true, with no message. It is an error, with `=`, `<` and the others, which names `?=` or `?/=` for a `-`. Test: translate-matching.
