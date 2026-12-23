In detail:

- **Verilog translated to VHDL, a concatenation of one `?:` (#9949):** `{(e ? c : d)}` of signed values is unsigned, as Verilog
  has it: extended with zeros, not with the sign.
