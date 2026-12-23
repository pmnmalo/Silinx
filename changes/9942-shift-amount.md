In detail:

- **Verilog translated to VHDL, a shift's amount (#9942):** it is the unsigned number Verilog reads, at its own width: a product
  (`a << (h * 2'd3)`) is cut to its low bits, and a signed amount below 0 (`2'sd3 + 1'sd1`, in Verilog 2) is no longer a
  shift by a negative number.
