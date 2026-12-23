In detail:

- **Verilog translated to VHDL, a shift of constants beside a bit (#9923):** in `a % ((1 << 5) | 1'b1)` the shift was cut to the
  bit's width, so the divisor was 1; it is now the number it is in Verilog, at its width: the divisor is 33.
