In short:

- **Some VHDL designs are smaller again:** the T80 processor's registers are back in the FPGA's distributed RAM.
- **A VHDL `case` whose choices are ranges that cover every value, with no `when others`, no longer makes a false latch**, which gave a
  wrong circuit.

In detail:

- **A VHDL `case` with no `others`, a value for every code and every one chosen one by one, is written for Yosys with its choices as they
  are, whatever its selector (#12041)**: a slice, an operation or a function's result had its last choice as the default since #11890, which
  the cast of #11900 had made needless. The other text moved the mapping of the T80, whose register file then stayed in flip-flops (361 for
  233, and 1994 LUTs for 1857).
- **One with ranges as choices, `when p to q`, has its last choice as the default there too (#12041)**: it is a chain of ifs, and a variable
  given in it became a latch, with a warning and wrong values, where the selector was the name of a signal or a variable. Test:
  synth-case-complete.
