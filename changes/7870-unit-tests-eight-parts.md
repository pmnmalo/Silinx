In detail:

- **CI's unit tests in eight parts (#7870):** Linux's six parts took 62 to over 90 minutes on 2026-12-08, and the
  sixth was cancelled at the job's 90-minute limit; the unit tests now run in eight parts on Linux, macOS and Windows
  (every part of every system), each about three quarters of a part before (`.github/workflows/ci.yml`). Tests:
  ci-workflow, test-shard (eight balanced parts).
