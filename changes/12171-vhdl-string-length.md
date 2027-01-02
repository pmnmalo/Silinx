In short:

- **A VHDL function may declare a string of its parameter's length, `string(1 to x'length)`.**

In detail:

- **VHDL: a string of a length known only as it runs (#12171)**: a subprogram's variable or constant `string(1 to x'length)`, `string(x'range)` or
  `string(1 to n)` was refused, "expression is not constant". It is made at each call; a value of another length given to it stops the simulation.
  `for i in x'range` runs over such a string. Test: vhdl-string-run-length.
