In short:

- **A VHDL `case` with every value chosen and a choice of `"XX"` besides no longer makes a false latch.**

In detail:

- **A choice that no circuit has, `"XX"`, `"ZZ"` or `"--"`, no longer hides that a `case` of an operation on a slice is complete
  (#12055)**: it made a latch, with its warning. With a value really missing, the latch and its warning stay. Test: synth-case-complete.
