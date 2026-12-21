In short:

- **Verilog, a negated decimal literal in an expression wider than 32 bits:** `x + -1`, `x & -8` with an unsigned 64-bit
  `x` are right.

In detail:

- **A negated decimal literal takes the width of its context (#9285):** the parser's `-1` is one literal, marked `neg`,
  that `ctxSize` works out again at the context's width (extended, then negated, IEEE 1364-2005 5.5.2); it was
  zero-extended from 32 bits. `constOf` sizes a Verilog constant expression by its own operands, and so are an index, a
  part-select's bounds, a delay and an assertion's condition (`vsize`). `bindTo` binds a value and sizes it by its
  target: a class's property or parameter, a queue's or an associative array's element, a mailbox's message, a pattern's
  element; a task's arguments are sized by its parameters, as a function's were.
