In detail:

- **`numeric_std`'s comparisons and `to_integer` with unknown bits (#11109):** false (`/=` true) and 0; the node of a comparison says it with `meta`, that of a conversion to an integer with
  `known` (`'all'`, or `'bits'` for `std_logic_arith`'s `conv_integer`).
- **`std_logic_arith`'s comparisons:** a design unit that uses the package has `arith`, and its comparisons' `meta` is `'arith'` (`unknownCompare`, `interp.js`), as for a `std_logic_vector` with `slvArith`.
