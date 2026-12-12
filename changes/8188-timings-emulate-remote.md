In detail:

- **The test timings without the Board Emulator's removed test (#8188):** `test/timings.json` no longer lists
  `test/emulate-remote.test.js`, deleted by #8051, so `test/test-shard.test.js`'s check of the repository's timings
  passes again (the nightly's unit part 4/8 on every system: #8185, #8186, #8106).
