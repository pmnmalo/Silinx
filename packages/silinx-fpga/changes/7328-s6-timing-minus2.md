In detail:

- **The Spartan-6's -2 speed grade timed (#7328, #7066's phase 4):** a timing model of the -2 grade,
  `fpga/s6/timing-model-2.js` (`S6_SPEED_2`), for the Mimas V2's XC6SLX9. It is fitted by `research/s6/fit-model6.mjs
  --grade=2` on night 1's 24 designs routed by ISE at -2: the arcs and the pads are trce's, and the wires and the clock
  net are -3's × 1.1655, fitted on trce's net delays. Its minimum periods are within 3.1% of trce's (the median of 22
  designs); -3's model was 14% too fast at -2. `analyzeTimingS6` and nextpnr's netlist arcs choose the model by the
  design's part's grade (`speedModelS6`), -3's for another part. The XC6SLX9 is not yet in the open flow (#7066's
  phase 5).
