In detail:

- **A bench's run settings load when they are needed (#9988):** `core/bench-alone.js`, with `core/bench-trigger-list.js` and
  `core/circuit-cables.js`, is no longer part of the page's start-up (three modules, 14 KiB): Simulate Bench, Simulate Device
  and Simulation Properties… load it. What the Simulate task's tree reads, the nodes that can run, is in
  `core/bench-doc.js`.
