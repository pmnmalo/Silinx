In detail:

- **A truth table named `foo__bar` or `foo_` (#10819)** is an error in VHDL, whose names have no `__` and no `_` at the end: its entity did
  not compile. In Verilog it is a valid name, as before.
