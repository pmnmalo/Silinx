In detail:

- **Verilog translated to VHDL, a `signed` signal of one bit (#9960):** its sign is kept in a wider signed expression, where 1 is
  -1: a wire or a reg, a function's argument or result, a memory's element, a port, a localparam (`4'shc` too).
