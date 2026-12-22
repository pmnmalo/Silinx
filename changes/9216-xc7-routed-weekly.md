In detail:

- **The 7-series' timing estimate measured by the weekly Vivado tests (part of #9216):** `test/vivado/estimate.test.js`, in
  Wednesday's run: nextpnr's routed designs (the examples, a board of each part of `scripts/xc7-timing-vivado.mjs` first)
  timed by Vivado, blinky on the Basys 3 first and the others only when it is timed on nextpnr's routes, no board started
  after 90 minutes. Vivado refusing the routes is a result in the log; a script or a Vivado that breaks fails the test. The script's `--out`
  writes the numbers to a file (the run's artifact `xc7-routed-timing`), the recorded measurement left as it is, with the
  connections' delays on nextpnr's routes, and says why a net was not fixed or Vivado failed. No estimate changes.
