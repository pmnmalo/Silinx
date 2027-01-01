In short:

- **A VHDL string declared with other bounds, `string(4 downto 1)`, is numbered as it is declared.**

In detail:

- **A VHDL `string` keeps the bounds it is declared with (#12140)**: `string(4 downto 1)` and `string(3 to 5)`, their characters, slices,
  `'left`, `'range` and the others, an alias in the other direction, and a parameter
  or a constant with no bounds, which takes its value's, a slice's too (`f(s(3 to 5))`: `x'left` is 3). Each was numbered
  from 1 upwards, with no message, so `s(4)` was the last character where it is the first. An alias of another length is an error, as a
  vector's. Test: vhdl-string-bounds.
