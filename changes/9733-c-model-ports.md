In short:

- **View C Model:** a design with a record or an array port, or with a name that is a word of C (`int`, `do`), has a C model
  that compiles.
- **Simulator:** a VHDL slice whose bounds come from a signal (`u(to_integer(k) + 3 downto to_integer(k))`) has the
  width its bounds say, and a slice of a slice counts by the first slice's own range.

In detail:

- **The C model's ports (#9733):** a record's or an array's port is an array of its elements, a record's fields listed in its
  comment (it was a number, used as an array); a name C keeps for itself has a `_` after it; a vector of no bits shifts
  nothing. Every model given of the designs corpus and the examples compiles: 378, of which 28 did not.
- **The C model's indexed part selects (#9783):** `x[i +: n]` past the vector shifted by more than its field's width.
- **VHDL slices of a width known at run time (#9734):** their width was the one of the signals' first values, a bit when
  they had none: wrong in the simulation and in the C model. Probed as a variable's is; one that changes keeps its own.
- **VHDL slices of slices (#9735):** `a(11 downto 4)(7 downto 4)` is bits 7 to 4 of `a`: it was 11 to 8. Tests:
  `test/lang-vhdl-slices.test.js`, `test/hdl-c.test.js`.
