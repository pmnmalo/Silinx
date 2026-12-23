In short:

- On the 7-series the timing says which blocks nextpnr did not time in full: LUT memories, RAMB36E1s, DSP48E1s with registers,
  the pins' DDR registers and SERDES.

In detail:

- **The blocks with paths nextpnr does not time on the 7-series (#9916, #9958):** the timing step and timing.txt count them, say
  which of their paths were left out, and that the constraints were met on the paths timed (timing-untimed.js,
  `untimedBlocks`); report.timing.untimedBlocks holds the counts, only when there are some, kept with nextpnr's report. The
  delays themselves are the engine's to add (#9958). Tests: timing-untimed, and the examples on the 7-series' boards.
