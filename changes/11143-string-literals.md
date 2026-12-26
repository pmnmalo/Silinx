In detail:

- **A Verilog string literal's `\x42`, `\101`, `\v`, `\f` and `\a` are the characters they name, and a line that ends in a backslash goes on in the next (#11143)**,
  in simulation and in the circuit, whose registers and memories held other characters;
  `$display("%0d", "A")` writes 65, not A.
