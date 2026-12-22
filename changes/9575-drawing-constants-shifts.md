In short:

- An ASM chart's constants that go below 0 (a generic less a number), and its shifts by an amount of 2^31 or more, do in the
  generated VHDL and Verilog what the drawing does.

In detail:

- **A drawing's constants below 0 and its large shift amounts in the generated HDL (#9575):** a value of a drawing has no
  sign; `(N - 5) < 3` with a generic N = 1 was compared with one in the VHDL and in the Verilog (`$unsigned` now), and so was
  `(3 >> k) - 5 < 3` in the Verilog, in a state diagram too. An amount of 2^31 or more (a wide register's, `m - 1` of m = 0)
  did not fit the VHDL's `integer`: it shifts everything out now, as in the drawing. The other expressions' HDL is as it
  was, and the new one is read back as the same chart. Test: drawing-constants-shifts.
