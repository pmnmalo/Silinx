In short:

- **`for i in bit loop` turns twice, `for i in std_logic loop` nine times, and a table indexed by `bit` or `std_logic` has all its elements.**

In detail:

- **`bit`, `std_logic`, `std_ulogic` and `character` as a range have all their values (#12070)**, in a loop, in a generate and as an array's index,
  whole, with `range` or by a subtype, in the simulation and in the circuit. They had one value or none: a loop turned once and a table kept its
  first element alone, with no message. The loop's parameter is now the value, so it goes to a function of `bit`, or to a `'image`.
- **A loop over the nine values of `std_logic` whose parameter is used as a value is refused by the synthesis (#12070)**: a circuit has `'0'` and `'1'`
  alone. Test: vhdl-logic-range.
