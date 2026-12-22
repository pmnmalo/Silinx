In detail:

- **A `switch` after a `continue` or a `break` of its loop (#9381)** ran anyway in the generated HDL; so did a `while` or a
  `do … while` in a combinational module, a `switch` after the `break` of the `switch` around it, and the rest of an
  iteration after a `continue` inside two `switch`es. The C simulation was right.
- **A `break` or a `continue` of an inner loop that accesses a memory, in a pipelined loop or function (#9382),** was made
  the outer loop's. The loop around it is no longer pipelined, and a warning says why.
