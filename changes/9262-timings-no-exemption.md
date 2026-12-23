In detail:

- **No unit test file is exempt from the 15 minutes any more (#9262):** `test/timings.json` is refreshed from the
  nightly run of 2026-12-23, where micro80's netlist simulation on the ECP5 takes 527 s (957 s before it was sped
  up), and its exemption is removed from `test/test-shard.test.js`. The files split in two since that run (#10022)
  have the times of their own tests in it. A pull request's tests in up to 36 parts (`MAX_PARTS`, 32 before): the whole
  suite's 963 minutes by these timings made parts of just over 30 minutes in 32, past half the job's 60.
