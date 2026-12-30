In short:

- **A wrong circuit corrected:** a variable that a Verilog `case` of an expression leaves as it was, `case (s + 1)` with the choices
  `0` to `3` and no `default`, lost its value in the circuit.

In detail:

- **The choices of a Verilog `case` are counted at the width its selector is worked out at (#11881).** With plain numbers as choices,
  `s + 2'd1` is worked out at 32 bits: 4 is none of `0` to `3`, and the variable keeps its value, as the simulation did. The four
  choices were taken for all the values of two bits. The same with `-s`, `~s`, `s << 1`, a product or a `?:` of them. An expression
  that does not go past its operands' width (`s & m`, `s >> 1`) and a `case` with choices of the selector's own width stay as they were.
