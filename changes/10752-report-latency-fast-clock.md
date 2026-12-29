In detail:

- **Silinx HLS's report: the latency at a fast clock (#10752)** is the co-simulation's. It was a cycle too low each time a loop ran whose
  end is known only in its pipeline's last stage, or whose test takes more than a cycle: 39 cycles for 43 where the loop is in
  another of 4 turns. Each loop's own cycles are counted the same way, as the function's; a few were a cycle off. The hardware is the
  same.
