In detail:

- **Verilog translated to VHDL, a negated literal of 32 bits or more (#9793):** in a wider expression, `(-32'd511) + f` with `f` of
  33 bits, it is computed at the expression's width; the bits above its own were lost.
