In short:

- **Simulator:** VHDL's `?=`, `?/=` and `std_match` take a `-` as "any value" in a signal or a variable too, not in a literal
  only, and no longer an `X`.

In detail:

- **VHDL's `-`, a value of its own (#9708):** `?=`, `?/=` and `std_match` took a `-` as a wildcard only in an operand that is
  wholly a constant, and a constant's `X` as one too. A `-` of a signal, a variable, a slice, a concatenation, an aggregate
  or a line read by textio is one now, and an `X` is none: `?=` gives `'X'` for it (`h ?= "1X0"`), unless another bit differs,
  and `std_match` false. `'-' = 'X'` is false; an operator on a `-` gives an `X`, and so does a `-` driven beside another
  driver, as IEEE 1164's tables say. `std_logic'image`, `to_string` and textio's `write` write it `-` (it was `X`), and
  `write` an `L`, an `H` and a `W` as such.
  The C model (View C Model) follows it. Tests: `test/lang-vhdl-match.test.js`, every pair of std_logic values against the
  standard's tables, and `test/hdl-c.test.js`.
