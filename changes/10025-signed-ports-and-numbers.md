In detail:

- **Verilog translated to VHDL, a port connected to something of another type (#10025):** an expression, a vector or a bit
  connected to a signed port, a signed vector to an unsigned one, and an output the same way go through a signal of the port's
  type; the VHDL did not compile in tools other than Silinx. An inout of another type is refused, with its line. The low bit of a
  signed vector given to a bit is no longer refused.
