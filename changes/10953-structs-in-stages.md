In short:

- **Silinx HLS: a pipelined loop computing on an array of structs meets the clock**, its computation cut in stages.

In detail:

- **Loops on a memory of structs or of whole vectors (#10953)**: they kept the whole computation of an iteration in one cycle, however
  long: 135 ns for a division, at a clock of 10 ns. They are now made pipelines of stages when their path does not fit the clock,
  still an element a cycle, their first result some cycles later (16 elements in 35 cycles, not 19). An inner loop on
  such a memory, or on a reshaped array whose element's place in the word is not known, is unrolled in them where the device has
  room: 8 rows of 4 in 36 cycles, not 99. A loop keeps
  its states where stages would not make it fit, or would take more multipliers than the device has.
