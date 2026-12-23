In detail:

- **Verilog translated to VHDL, a literal connected to a wider port (#10028):** a signed one is extended with its sign, `2'sb10` to
  `11111110` for a port of 8 bits, and an operation of constants is computed at the port's width, `4'd9 * 4'd9` 81; the one was
  extended with zeros, the other cut to its own width.
