In detail:

- **Verilog translated to VHDL, a division by a constant 0 (#10008):** `4 / 0` and `a % 4'd0`, x in Verilog, are refused with their
  line; they were written as they are, which VHDL does not compile. What is refused in the value of a parameter, a localparam or a
  reg's initial value is said with the line of its declaration, not the module's.
