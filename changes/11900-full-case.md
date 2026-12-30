In short:

- **Wrong circuit corrected:** a `case` of an expression with every value it can have, as `case (a == b)` with 0 and 1, or
  `case (c[1:0] & c[3:2])` with its four values, no longer gives a false latch, nor a wrong value where a branch gives a constant.
  In VHDL too, with `when others => null` or without it.

In detail:

- **A full `case` of an expression is written for synthesis with its selector in a cast of its own width (#11900).** Yosys did not see that
  the choices are all its values: with plain numbers the expression was written at their 32 bits, and Yosys takes an operation on a part
  of a signal at 8 bits. Only where the expression cannot leave its width (`s & m`, not `s + 1`) and every value is given; any other
  `case` is written as before. A `casez` or `casex` of an operation has the cast always.
