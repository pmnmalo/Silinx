In short:

- **Signed values made from slices are built right:** with the Silinx toolchain, a signed value made from a logic
  expression or a multiplexer on a part of a wider bus (`resize(signed(a(15 downto 0) xor k), 32)`,
  `$signed(sel ? a[15:0] : b[15:0])`) lost its sign on the board, though its simulation was right. Implement again a
  design that has one.

In detail:

- **Synthesis: the sign of an expression on a slice of a wider bus (#9280):** Yosys sizes an operation on size casts
  (`16'(a >> 0) ^ k`) at the width of the casts' operands, so `$signed(…)` around it took a zero as its sign, in every
  family of the Silinx toolchain and in the compiled Try it: sign extensions, arithmetic shifts, products, quotients,
  comparisons. A logical shift right or a rotation of a signed slice brought copies of its sign in. The operand is now cast
  to its own width, and shifted as unsigned. Tests: `test/synth-signed-slices.test.js` (the simulator and the netlist
  against a reference, 34 forms in VHDL and Verilog).
