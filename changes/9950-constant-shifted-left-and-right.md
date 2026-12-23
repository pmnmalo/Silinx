In detail:

- **Verilog translated to VHDL, a constant shifted by a variable amount (#9950):** `((8'shff << 2) << h) >> h` is computed on a
  vector of the expression's width: the bits shifted out at the left are lost, as in Verilog.
