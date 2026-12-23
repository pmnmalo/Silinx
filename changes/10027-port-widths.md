In detail:

- **Verilog translated to VHDL, a name connected to a port of another width (#10027):** it goes through a signal of the port's
  width, extended or cut as Verilog does; the port map gave the port a vector of another length, which VHDL does not allow. An
  inout of another width is refused, with its line.
