In short:

- **VHDL: a function's or a procedure's variable** may take its initial value from a parameter, `variable r : integer := w + 1;`: it was refused, "expression is not constant".

In detail:

- **The initial values of a subprogram's variables and constants (#10460)** may read its parameters and what is declared before them, and are evaluated at each call: of
  any type, simulated and synthesized as an assignment before the first statement is. They were taken only in a call whose arguments were constant. A constant's bounds or
  a variable's that depend on a parameter's value stay refused.
