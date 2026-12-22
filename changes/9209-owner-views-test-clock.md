In detail:

- **Tests: the pace of an owner's views (#9209):** `test/collab-pace.test.js` runs on mocked timers, so each view's time
  is the pacer's own and the pace is checked exactly, with no tolerance. By the machine's clock, read a little after the
  pacer's, two views 150 ms apart measured 147 ms on a loaded runner.
