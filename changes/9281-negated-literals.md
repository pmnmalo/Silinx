In short:

- **Verilog's `x + -1` above 32 bits:** a negated number in an unsigned expression wider than 32 bits (`x + -1`,
  `x & -8`, `x == -1` with a 64-bit `x`) had its high bits at 0, in the simulation and on the board; it now has the
  expression's width.

In detail:

- **A negated decimal literal takes its context's width (#9281):** `-1` is the operator `-` on the literal 1, extended before
  it is negated (IEEE 1364-2005 5.5.2); its 32 bits were extended with zeros in an unsigned expression. Signed expressions
  and those of 32 bits or less were right, and are as before. Tests: `test/negated-literals.test.js` (44 forms at 32 to 128
  bits, the simulator and the netlist against a reference).
