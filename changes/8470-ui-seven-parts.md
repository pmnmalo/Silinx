In detail:

- **CI's UI tests in seven parts (#8470):** two of the six parts (about 32 minutes each by `test/timings.json`) were
  cancelled by the step's 40 minutes in the nightly CI of 2026-12-14, in their last files, on runners about 25% slower
  than the measured one; seven parts of about 27 minutes each leave that margin, as six did for five in #7149.
  `.github/workflows/ci.yml`'s `ui` job, `test/ci-workflow.test.js` and `test/test-shard.test.js`'s balance follow it.
