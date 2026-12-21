In detail:

- **The 7-series' timing on nextpnr's own routed design, by Vivado (#9216):** `scripts/xc7-timing-vivado.mjs --routed`
  fixes nextpnr's placement and routing in Vivado (each net's PIPs as `FIXED_ROUTE`, `scripts/xc7-timing-routed.mjs`) and
  times the same design nextpnr estimated: Vivado's Fmax and nextpnr's critical paths between the same cells, against that
  run's estimate; the nets Vivado routes instead (constants, route-throughs, refused routes) counted, a route Vivado
  changed found by its nodes. The Arty A7's -35 and -100, the Cmod A7-35T, the Zybo Z7's and the Arty Z7's -10 and -20
  join the boards the script measures. `test/xc7-timing-routed.test.js` checks it without Vivado (the routes read, the
  Tcl run on Vivado's commands stubbed) and the recorded comparison, which it skips until its numbers are committed.
