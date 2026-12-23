In detail:

- **No unit test file is exempt from the 15 minutes any more (#9262):** `test/timings.json` is refreshed from the
  nightly run of 2026-12-23, where micro80's netlist simulation on the ECP5 takes 527 s (957 s before it was sped
  up), and its exemption is removed from `test/test-shard.test.js`. The files split in two since that run (#10022)
  have the times of their own tests in it.
