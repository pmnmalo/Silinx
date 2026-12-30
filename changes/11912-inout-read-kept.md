In short:

- **A wrong circuit corrected**: a variable that keeps its value on some path, then given to a procedure that only reads it as an `inout`, is read
  there as it was kept, as in the simulation. The circuit read the new data.

In detail:

- **An `inout` that the procedure only reads (#11912)** counts as a reading of the variable given, in a combinational process, in VHDL and in
  Verilog: what the procedure works out from it takes the latch's output, not its data. With an `in` parameter it was right.
