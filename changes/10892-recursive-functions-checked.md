In short:

- **Check Syntax works on a design whose function calls itself:** it stopped with an internal error, "Maximum call stack size exceeded".

In detail:

- **The design checks on a recursive function (#10892):** the check of the nets driven twice reads each function's body once for a
  `Z`; it followed a function's call of itself without end.
