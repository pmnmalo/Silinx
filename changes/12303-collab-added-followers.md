In detail:

- **A test file's process ends with its last test (#12303):** `test/collab-added.test.js` closed its relay with a follower
  still in it, which tried the relay again for five minutes. It closes its followers first, and checks that no timer is left.
