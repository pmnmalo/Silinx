In detail:

- **The test timings refreshed (#6975):** `test/timings.json` from the scheduled CI run of 2026-12-02, which measured
  every UI file added since the last refresh (525 of 659 measured before; `test/test-shard.test.js` failed on `main`).
  The routed tests of the newer families (`arty-z7-routed`, `ice40-routed`, `xc7-routed`, `zynq-routed`, 13 to 25
  minutes each) join the heaviest unit tests run on Linux only (`HEAVY`, `scripts/test-shard.mjs`), which had fallen to
  37 % of the unit tests' time.
