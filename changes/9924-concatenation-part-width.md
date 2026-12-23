In detail:

- **Verilog translated to VHDL, the width of a part of a concatenation (#9924):** a part, or a replicated value, whose VHDL is
  narrower than Verilog's (`a % 6'd9` with an `a` of four bits, six bits in Verilog) moved the parts to its left; it is now resized
  to its Verilog width. `~^` of such a remainder and a condition, which was made an equality, is refused with its line.
