In short:

- The bench's **Try it** runs the devices inside its sub-circuits too, with the rest of the bench.

In detail:

- **A bench's sub-circuits' devices run with the bench (#7852):** the bench's run read the bench without the project's
  circuits, so the devices its sub-circuits hold (#7716) were listed among the project's nodes but not run. It reads them
  now (`server/mcp-system-sim.js`, `web/js/system-emu-open.js`: `readSystem` with the project's circuits), its circuit
  node's circuit the flattened bench (`flattenBench`: their device parts and cables on it), and the bench's Try it runs
  in place when its devices are only in its sub-circuits (`web/js/circuit-try.js` benchRuns). Emulate Bench, the MCP's
  `try_it` and `simulate` the same. Docs: systems.md,
  SYSTEMS.md. Tests: circuit-try-subcircuit (UI: uart-fpga-pico's Pico moved into a circuit placed on the bench, its line
  on the FPGA's LEDs; no warning), mcp-bench-subcircuit (the same bytes as on the bench, the Pico among the boards; no
  warning); both fail on the old code.
