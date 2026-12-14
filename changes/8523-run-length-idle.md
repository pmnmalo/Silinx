In short:

- **Try it on the bench:** Pause and Stop answer at once after a board is powered on again, on a slow computer too.

In detail:

- The bench's Try it's worker stops each run once it has taken about RUN_MS (50 ms) of its engine's time, at the end of a
  scheduler window, short of the length it was asked for (#8523: `core/bench-sim.js`'s run's `deadline`,
  `core/bench-stimulus.js`, `core/bench-host.js`). While the engine idled (a board powered off) the length grew to its
  most, 50 ms of board time, and the first run once busy again could take seconds. A stimulus's step not reached by a
  run cut short is left for the next one; the MCP's and the stimulus runs have no deadline, unchanged.
