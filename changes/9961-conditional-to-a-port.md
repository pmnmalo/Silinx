In detail:

- **Verilog translated to VHDL, a `?:` connected to a wider port (#9961):** its signal has the port's width: `e ? c + d : c` keeps
  its carry, and a signed value its sign.
