In detail:

- **The test timings refreshed, no test file past 15 minutes (#9257):** `test/timings.json` from 16.0.3's CI run (every
  unit test file's time but the newest, above the 80 % `test/test-shard.test.js` asks for), and the nine unit test files that
  took 15 to 23 minutes in it split in two by example or by board, their tests moved as they were: the Cyclone V's
  examples (the DE1-SoC apart), the Arty Z7-20's routed models, the Mimas V2's and the Atlys's examples by nextpnr's Map and
  simulated, the examples in SystemVerilog on the Basys2-250, on the 7-series' and on the Spartan-3E's and Spartan-6's
  boards, the open synthesis (its script and the mappings for depth; the rest in `synth-open-2.test.js`) and the MSP430
  LaunchPads' examples (a file a LaunchPad); their helpers in shared modules (`examples-cyclone5-lib.mjs`,
  `examples-sv-basys2-lib.mjs`, `processor-examples-msp430-lib.mjs`). The Arty Z7-20's second part checks its own
  examples' cells. The Cyclone V's, the SystemVerilog examples' and the Mimas V2's builds join `HEAVY`, with every heavy
  file's parts, the heavy share back above 40 %. `ecp5-netlist-micro80.test.js`, one
  test of 16 minutes (micro80's ECP5 netlist simulated), cannot be split: `test-shard.test.js` exempts it by name for now,
  #9262 to make it shorter. A pull request's tests in up to 32 parts
  (`MAX_PARTS`, 24 before): the whole suite's 879 minutes by these timings made parts of 37 minutes in 24, past half the
  job's 60.
