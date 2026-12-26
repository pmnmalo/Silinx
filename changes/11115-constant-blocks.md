In detail:

- **The flat Verilog of a design (#11115)**: a block that reads only constants is written `always_comb`, no longer `always @*`, whose signals stayed unknown in other simulators (Icarus Verilog).
  The synthesis makes the same netlist.
