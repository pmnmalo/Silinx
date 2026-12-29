In short:

- **Silinx HLS: a loop with an `if … else` that writes an array in both branches is as fast as one with no branch**: 32 iterations
  take 35 cycles, not 195, and 19, not 171, unrolled by 4.

In detail:

- **A branch in a pipelined loop (part of #2247)**, pipelined by its pragma or automatically: a write of a memory in each branch of an
  `if` is one access, the address and the data those of the branch run, and an element the `if` reads more than once is read once.
  So the loop starts an iteration a cycle, and the copies of an `UNROLL` share the memory's two ports. It took a state an access. AMD's
  `perfect_loop` example takes 543 cycles, not 1723, and `manual_burst_with_conditionals` 5669, not 6862. Two writes of a memory on
  one way through the `if`, or a branch that changes an index or reads what the `if` writes, still take a state an access, with the warning.
