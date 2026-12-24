In short:

- **Verilog translated to VHDL:** a `case` whose items are signals or conditions (the one-hot `case (1'b1)`), and `casez` and
  `casex` with don't-care bits, are translated, as an `if` / `elsif` chain.

In detail:

- **Verilog translated to VHDL, a case item that VHDL has no choice for (#9982):** an item that is not a constant, or a `casez` or
  `casex` item with don't-care bits, was refused; such a case is now an `if` / `elsif` chain in the items' order, `default` its
  last `else`, each comparison at the width and the sign of all the case's expressions and, for vectors, x and z compared as
  they are. A case whose items are all constant stays a `case`.
