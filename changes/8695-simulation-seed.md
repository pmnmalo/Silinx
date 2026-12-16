In short:

- **A random seed for the simulation:** a test bench's *Simulation Properties…* (the Simulation tab's menus) take a
  random seed (and New Seed) that `$random` and `$urandom` draw from; the same seed, the same run.

In detail:

- **The simulation's random seed (#8695):** the project's Simulation Properties keep a seed (core/bench-alone.js:
  `system.simulate.seed`, 1 to 2^32 − 1), set by a test bench's Simulation Properties (web/js/sim-properties.js, web/js/tasks-sim-tree.js's menus)
  and by the MCP's `set_process_properties` (`simulation: { seed }`); Simulate Behavioral Model and the MCP's `simulate`
  run with it and say `Random seed: N`. Written in docs/SPECIFICATION.md and the user guide (simulating.md).
