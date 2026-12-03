In detail:

- **No test file past 15 minutes (#6991):** the 14 unit test files that took 15 to 41 minutes on a Linux runner (the
  scheduled CI run of 2026-12-02) are split by example, by board or by part, their tests moved as they were into files of
  their own with their helpers in shared modules: the examples' Post-Translate and Post-Map models (four files), the
  examples' builds (a file a board's family: Basys2, Nexys2, Nexys3 and the iCE40's, Atlys), the Zynq-7000's routed models (a
  file a part), the iCE40's (vga apart), the ECP5's, Gowin's and GateMate's netlists (micro80 apart: `netlist-sim-lib.mjs`),
  the Atlys's nextpnr Map, the examples' Post-Place & Route and Post-Synthesis models, the open synthesis's memories, the
  Pico's examples, and micro80's schematics laid out again (a test a module, light8080's ELK layout in a file of its own). A part that checks what the examples were made
  of (their cells, their periods' average) checks its own examples'. `test/test-shard.test.js` holds every unit test file
  within 15 minutes, by `test/timings.json`; the parts of the heaviest files join them in `HEAVY`.
