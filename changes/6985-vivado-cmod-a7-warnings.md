In detail:

- **The Vivado test's Cmod A7 has its expected warnings (#6985):** `test/vivado/examples.test.js` built the examples on the
  Cmod A7, but `VIVADO_WARNINGS` had no entry for it, so each of its tests failed on reading them. Its 12 MHz clock is the
  Arty S7's, so it expects the same (vga's unused `pace` counter, stopwatch's multipliers with no DPOP-2); run on Vivado,
  it also merges stopwatch's `x2` and `x3` into `x1`, as the Boolean and the Urbana do. The test takes its boards from `VIVADO_TEST_BOARDS` (`test/vivado-examples-config.mjs`), and a unit test checks
  that each one has its warnings. Tests: vivado-examples-config (fails on the old code).
