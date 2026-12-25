In detail:

- **Silinx HLS's report: the shortest latency of a function with loops (#10752)** counts the turns of a loop of a constant count: it
  was the way round the loop, never taken (2 to 19 cycles for a loop of 16 turns, now 19). A loop that a `break` or a `return` may
  leave early has a shorter one. The hardware is the same.
