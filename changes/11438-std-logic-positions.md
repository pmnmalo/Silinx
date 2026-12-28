In detail:

- **VHDL's `'pos`, `'val`, `'succ`, `'pred`, `'leftof`, `'rightof` and bounds of `std_logic` and `std_ulogic` (#11438)** are those of the type's nine values: `std_logic'pos('1')` is 3, not 1, and `std_logic'succ('1')` is 'Z'. Past the type's
  ends, `bit`'s too, the simulation stops with an error.
