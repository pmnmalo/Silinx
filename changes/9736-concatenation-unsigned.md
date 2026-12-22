In short:

- **Verilog translated to VHDL:** a sum of a concatenation is legal in every tool.

In detail:

- **A concatenation used as a number (#9736):** with a vector in it, it is converted (`unsigned(a(2 downto 0) & '0')`),
  where it was qualified (`unsigned'(…)`), illegal VHDL that Silinx's own front end took; one of bits and literals only
  is still qualified, and now so is its `$signed` (`signed'(x & z)`), whose conversion has no type to start from.
