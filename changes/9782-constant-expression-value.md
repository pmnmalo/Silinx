In detail:

- **Verilog translated to VHDL, an expression of constants (#9782):** `16'd1 - 16'd2` was written as VHDL's integer -1; it is now
  the number it is in Verilog, at its width and sign (65535), in a comparison, a quotient, a shift, a sum or a product. One that
  is no VHDL integer (`16'hbeef * 16'hbeef`) is written with its bits. `~` of a signed literal keeps its sign (#9880), and
  `~^` of a condition in an expression of more than one bit is refused with its line (#9690): its high bits were lost.
