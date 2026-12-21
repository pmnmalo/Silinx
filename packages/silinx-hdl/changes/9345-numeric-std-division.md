In detail:

- VHDL: `numeric_std`'s `/` has its dividend's width, `rem` and `mod` their divisor's, no longer the wider operand's
  (#9345): `z8 <= a8 / b12` compiles. A quotient given to a signal of the divisor's width (`z12 <= a8 / b12`), accepted
  until now though an error in VHDL, is reported as a width mismatch, and so is a remainder given to one of the dividend's.
