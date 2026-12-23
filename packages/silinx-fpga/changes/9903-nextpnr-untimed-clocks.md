In short:

- With nextpnr's families too, the timing names the clocks with paths between them that were not timed, instead of saying
  "All constraints were met.".

In detail:

- **nextpnr's families name the clocks not timed against each other (#9903):** nextpnr checks no path between two clocks
  against their constraints: the timing step and timing.txt say each such pair, and that the constraints were met on the
  paths timed (timing-untimed.js, the same words as the Spartans', #9892). report.timing.untimed holds the pairs, on every
  family of the Silinx toolchain, only when there are some. Tests: timing-untimed.
