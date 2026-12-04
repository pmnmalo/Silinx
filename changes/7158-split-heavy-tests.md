In detail:

- **Every unit test file within its 15 minutes again, the parts balanced by their times (#7158):** seven files took 15
  to 20 minutes on CI's Linux runner, the timings unrefreshed since: each split in two, the tests moved as they were
  (no test changed; their helpers in test/device-folder-examples-lib.mjs, test/examples-nextpnr-s3e-lib.mjs and
  test/hdl-to-sch-lib.mjs): device-folder-examples (clock to lock in its -2), examples-nextpnr-s3e (clock to lock in its
  -2), hdl-to-sch (micro80's examples in hdl-to-sch-micro80), open-flow-clocks (two DCMs, twelve clocks and a pad's
  buffer into a DCM in open-flow-clocks-dcm), sim-model-par-examples-stopwatch (isqrt and lock in
  sim-model-par-examples-isqrt), sim-model-s6 (micro80 in sim-model-s6-micro80) and sim-model-s6-vga (its Verilog model
  in sim-model-s6-vga-verilog: examplePostSynthTests's `langs`); the heavy ones' halves in HEAVY with them.
  test/timings.json refreshed from CI's run of 2026-12-04 (the new halves' times their file's, shared as their tests'
  times in that run; c-bind's, c-mathlib's and c-mathlib2's left as they were, inflated by #7157's slowdown), so the
  files new since the last refresh are no longer weighed at the median (#7118, #7122).
