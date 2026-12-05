In short:

- **A bench's chips of the project's modules run in Emulate Bench too:** before, a module's chip on a multi-device bench
  drove nothing there.

In detail:

- **Chips in Emulate Bench (#7194, part of #7189):** when a bench's circuit holds a chip of a project's module, the System's
  run carries the project's HDL and drawings to where it runs (`core/system-run.js` systemInputs' `chips`, the plan's
  circuits; the interface's and the MCP's), and its circuit node runs them (`core/system-sim-circuit.js` CircuitNode's
  runner, `core/circuit-live-model.js` chipRunner: their HDL compiled, their drawings by their engines). Tests:
  system-bench-chips (chipRunner; a buffer's chip between a switch and an LED in a circuit node, with and without a
  runner; systemInputs asking for the chips' sources only when a circuit holds one).
