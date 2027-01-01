In short:

- **VHDL-2008's `?=`, `?<` and the others may be given to a signal, `q <= v ?= "01--";`, and are synthesized.**

In detail:

- **VHDL-2008's matching operators give a `std_ulogic` (#11992)**, `'1'`, `'0'` or `'X'`, as the standard says: they gave a boolean, so
  `q <= v ?= "01--";` was refused and `to_string` of one wrote `true`. The synthesis, which refused `?=`, `?/=` and `std_match`, compares the bits that
  are not `-`. Test: vhdl-matching-logic.
