In short:

- **VHDL's `/`, `mod` and `rem` by an integer too large for the vector** gave a wrong result, in simulation and on the
  board: `e(1 downto 0) mod 5` divided by 1. They now give numeric_std's.

In detail:

- **numeric_std's `/`, `mod` and `rem` of a vector and an integer that does not fit it (#11206):** the integer was cut to the
  vector's width, with no message. The division is done at the wider width and its result resized to the vector's,
  unsigned and signed, with the integer on either side, a constant or not: in the simulator, the synthesis, the C model
  and Convert to Verilog, checked against GHDL's values. A divisor whose range is not declared (`natural`,
  `integer`) now makes a divider of its whole width: declare its range.
