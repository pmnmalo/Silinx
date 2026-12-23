In detail:

- **Verilog translated to VHDL, a port connected to something of another type (#10025):** an expression, a vector or a bit
  connected to a signed port, a signed vector to an unsigned one, and an output the same way go through a signal of the port's
  type; the VHDL did not compile in tools other than Silinx. An inout of another type is refused, with its line. The low bit of a
  signed vector given to a bit is no longer refused.
- **Verilog translated to VHDL, two numbers beside a signed value (#10025):** `c + (1 & 1)`, with `c` signed, adds a number; it
  added an unsigned to a signed, which VHDL does not have. Compared with a signed value it is no longer refused.
