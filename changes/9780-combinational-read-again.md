In detail:

- **Verilog translated to VHDL, a combinational block that reads again what it assigned (#9780):** `y = a; y = y + 1;` was
  written with signals, which do not have the new value yet, and computed others with no message; such a reg is a variable of the
  block, given to its signal at the end.
