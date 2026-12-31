In short:

- **A VHDL `case` with `"XX"` among its choices, or with a range of a single bit (`'0' to '1'`), no longer makes a false latch.**
- **A range of `std_logic`, `when 'U' to 'X'`, chooses the type's values** in the simulation and in the circuit: it could take `'0'` too.

In detail:

- **A choice that no circuit has, `"XX"`, `"ZZ"` or `"--"`, no longer hides that a `case` of an operation on a slice is complete
  (#12055)**: it made a latch, with its warning. With a value really missing, the latch and its warning stay.
- **A range of `std_logic` or `bit` as a choice is its values, one by one, in the type's order (#12055)**: `'U'`, `'X'`, `'0'`, `'1'`, `'Z'`,
  `'W'`, `'L'`, `'H'`, `'-'`, as GHDL has it. It was compared as a number, so `'U' to 'X'` before `'0'` took `'0'` in the simulation, a
  circuit of `'U' to '0'` was wrong, and all nine values written still made a latch.
- **`'L'` and `'H'` written before `'0'` and `'1'` in a `case` no longer take their place in the circuit (#12055)**, where a signal has its level
  alone. Test: synth-case-complete.
