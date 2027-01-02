In short:

- In VHDL, `when 3 to 1 =>` in a case no longer covers 1 to 3: a null range covers no value.

In detail:

- **VHDL: a null range as a case's choice (#12263)**: `when 3 to 1`, which covers no value, was taken as 1 to 3, in the simulation and in the synthesis, with no
  message; the same in `with … select`, and with an enumeration's or a character's values. Test: vhdl-null-range-choice.
