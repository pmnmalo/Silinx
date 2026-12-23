In detail:

- **Verilog translated to VHDL, the value of a localparam, a parameter or a reg's initial value (#9966):** it is computed at the
  width it is declared with: `localparam [5:0] P = ~4'd1` is 111110, not 001110.
