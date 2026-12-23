In detail:

- **Verilog translated to VHDL, a negated literal compared (#10034):** `(1 & a) < -(8'shff)`, with `a` of 8 bits, is compared at
  32 bits, the width of the comparison; it was compared at 8.
