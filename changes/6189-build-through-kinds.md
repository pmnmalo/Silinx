In detail:

- **Every System node built through its kind, behind the node contract (#6189, part of the architecture audit #5902):**
  `buildSystem` (core/system-build.js) makes each node by its kind (core/system-kinds.js, #6183) instead of a chain of
  conditions on its kind and its board's architecture: an unknown kind or board, or a design node, is now an error
  rather than an idle terminal; a Zynq's PS and a board's USB serial terminal by their kinds too. Every node can save and
  restore its state (the ESP32's and the Zynq PS's refuse, saying why: their engines run in Workers of their own). A
  circuit's pin is weak while the other node's kind says its pin is pulled up (no duck typing on the engine). The run's
  report, the ESP32's back-end line and the System Emulator read a node's engine through the contract (`engineOf`), and
  a circuit board's switches, sensors and keypads are set through the node's controls, kept for a replay. The MCP's
  System simulation is built by `systemRun` (server/mcp-system-sim.js), split out of `simulateSystem` with no change.
  The runs, reports and warnings are the same. Tests: system-kinds-examples (each of the ten System examples built as
  Simulate System builds it, every node saved mid-run, restored on a new node and given the same inputs, the same at
  the end; the ESP32's and the Zynq PS's refusals); the tests that read a node's engine read it through `engineOf`;
  kind-conditions' counts lowered (system-build.js: 5 conditions on an architecture and 4 on a kind fewer).
