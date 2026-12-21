In short:

- **Verilog: a negated literal wider than 32 bits:** `x + -1` of an unsigned 64-bit `x` is `x - 1`.

In detail:

- **A negated decimal literal takes its context's width (#9281):** the elaborator keeps the operator and the literal of a
  folded `-1`, so that it is evaluated again at the width and the sign of its context; it was extended with zeros above 32
  bits in an unsigned expression.
