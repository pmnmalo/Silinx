In short:

- **Simulator:** VHDL-2008's `case?` and `with … select?` no longer take an `X` as "any value": an unknown expression goes to
  `when others`.

In detail:

- **VHDL-2008's `case?` and `with … select?` (#9785):** an `X` was a wildcard, in the expression and in the choices: an
  unknown value took the first branch. A choice is taken when `expression ?= choice` is `'1'`; one with an `X`, a `Z`, a `W`
  or a `U` only by a `-`, and never in synthesis, whose hardware has none.
- **`std_match` of operands of different lengths, or of none:** false, as numeric_std's.
  Tests: `test/lang-vhdl-match.test.js`, `test/hdl-c.test.js`.
