In detail:

- **VHDL slices of a run-time length (#9956):** std_logic_1164's `=` and `/=` compare the lengths too, and `toVerilog` cuts
  such a slice to its length, extended by its sign when signed, but where it is assigned whole.
