In detail:

- **The stimulus file's `node` key in the specification (#8940):** `docs/SPECIFICATION.md` wrote a step's device as
  `"device"`, which the reader (`core/bench-stimulus.js`, `core/bench-expect.js`) and the examples' files never took: it
  says `"node"` now, the file's key kept, and a test checks the specification's format against the examples' files.
