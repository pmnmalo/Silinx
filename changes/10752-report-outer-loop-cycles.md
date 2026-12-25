In detail:

- **Silinx HLS's report: the cycles of a loop with others in it (#10752):** the inner loops' turns are counted. It gave the
  states of one turn, each once, times the turns: 36 cycles for a loop of 161. The function's latency was right,
  but for a loop that copies a struct's member array of more than 64 elements: a cycle a copy too many, now not counted.
