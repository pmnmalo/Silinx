In detail:

- **VHDL's `=`, `/=`, `<` and `case` of `std_logic` values compare the weak ones as values of their own (#11184)** in the simulation, with a warning where the level would give another answer. Designs that compare a
  pulled-up line with `'1'` simulate differently: read it with `to_X01`.
- The model of `IOBUF` gives the level of a weak pin.
- `to_X01` of a `'Z'` is `'X'`.
