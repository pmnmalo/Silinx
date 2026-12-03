In detail:

- **The tests' timings refreshed (#6975):** test/timings.json from CI's scheduled run of 2026-12-02 (46936992978), so
  that it measures the UI test files added since (test-shard failed on main: 525 of 659 UI files measured), and the
  parts are balanced by today's times. With them the toolchain's heaviest unit tests (`HEAVY` in scripts/test-shard.mjs,
  run on Linux only) were 37% of the unit tests' time, under the "about half" test-shard checks: the Arty Z7's and the
  iCE40's routed examples (test/arty-z7-routed.test.js, test/ice40-routed.test.js, about 1400 s each) join them. Tests:
  test-shard.
