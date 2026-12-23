In detail:

- **Verilog translated to VHDL, a case item of another width than its selector (#9781):** `-1` or `9` with a selector of 3 bits was
  cut to them and matched; items are compared at Verilog's width and sign, one that cannot match, or is given twice, left out, and
  one that is not a constant, which VHDL does not have, is refused with its line.
