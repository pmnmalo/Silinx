In detail:

- **VHDL to Verilog: an array of vectors assigned or compared whole (#10476)**, `q <= x & q(0 to 2)`, `v(1 to 3) := v(0 to 2)`, `q <= (others => (others => '0'))`, is written
  one element at a time, as Verilog has it: it was SystemVerilog, `q <= {x, q[0:2]}`, in a `.v` that other Verilog tools refuse, or was not translated. A slice whose bounds
  are not constant is refused with a message.
