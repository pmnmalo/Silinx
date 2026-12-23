In detail:

- **Verilog translated to VHDL, a reduction of a single bit (#10033):** `&e`, `|e` and `^e` are the bit and `~&e`, `~|e`, `~^e` its
  negation; `&` and `^` were written as a vector's, `e'range` and `e(0)`, which VHDL does not have for a bit. `^` of a bit of a
  vector, `^c[1]`, is no longer refused.
