In short:

- **Verilog, a negative number in a wide expression:** `x + -1` or `x & -8` with a 64-bit unsigned `x` is right, in
  simulation and in synthesis: the number took only 32 bits, and the high ones were lost.

In detail:

- **A negated decimal literal takes the width of its context (#9285):** `-1` in an unsigned expression wider than 32 bits
  is extended, then negated (IEEE 1364-2005 5.5.2), in both simulators and the synthesis. A constant expression, an
  index, a part-select's bounds, a delay and an assertion's condition are sized by their own operands too
  (`localparam W = 64'd100 + -1;`, `wire [64'd8 + -1:0] r;`, `8'h13 & ~4'd0`), and a value given to a task's or a class
  method's argument, a class's property or parameter, a queue, an associative array, a mailbox or an assignment pattern by
  its target's width.
