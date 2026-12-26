In detail:

- **`numeric_std`'s comparisons and `to_integer` with unknown bits (#11109):** false (`/=` true) and 0; the node of a comparison says it with `meta`, that of a conversion to an integer with
  `known` (`'all'`, or `'bits'` for `std_logic_arith`'s `conv_integer`).
