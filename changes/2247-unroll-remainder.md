In short:

- **Silinx HLS: `UNROLL factor=N` is as fast when the count is no multiple of N:** 30 iterations by 4 take 19 cycles, and took 27;
  with `PIPELINE off` 26, and took 100. The logic is smaller too.

In detail:

- **A loop unrolled by a factor that does not divide its count has no exit between its copies (part of #2247)**: those past the last
  iteration do nothing. For a constant count, a counter the loop declares, and a body with no `break`, `continue`, `return` or stream that
  a pipeline can make under a condition; the others keep an exit after each copy.
