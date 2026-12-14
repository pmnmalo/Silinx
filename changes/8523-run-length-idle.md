In short:

- **Try it on the bench:** Pause and Stop answer at once after a board is powered on again, on a slow computer too.

In detail:

- The bench's Try it's worker stops each run once it has taken about RUN_MS (50 ms) of its engine's time, at the end of a
  scheduler window, short of the length it was asked for (#8523: the page's run message's `budget`, `core/bench-host.js`;
  the scheduler's run's `deadline`, `core/bench-sim.js`, `core/bench-stimulus.js`). While the engine idled (a board powered off) the length grew to its
  most, 50 ms of board time, and the first run once busy again could take seconds. A stimulus's step not reached by a
  run cut short is left for the next one; a run with no budget (a step, the MCP's, a stimulus's) goes to its end, unchanged.
