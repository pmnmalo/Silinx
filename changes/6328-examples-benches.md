In short:

- The System examples hold their boards on a bench, their links its cables: renaming a node renames its board and its
  cables on the bench, and a board of a bench is removed on the bench.

In detail:

- **The examples on a bench (#6328's fourth step, the assembly model's phase 3):** uart-avr, spi-avr, i2c-avr,
  regs-avr, uart-fpga-esp32, uart-fpga-pic24 and uart-fpga-pico hold their boards on a bench (`bench/bench.circ.json`),
  their links its cables, the System document's links empty; the bench node is marked `bench: true` (adc-pmod's too).
  A bench runs with its boards, never alone (core/system-alone.js `runnableNodes`, `runningSystem`), and a bench of
  boards alone is left out of the run (core/circuit-cables.js `withoutBareBenches`, core/system-run.js);
  `check_system` describes the cables as links, and the System editor's Wiring view draws them pin by pin
  (web/js/system-wiring.js; a click selects the cable). A renamed node's board and cables follow it on its bench (the System
  editor's save, web/js/system-folders-ui.js; the MCP's `edit_system`, server/system-folders.js `followBenches`;
  core/circuit-cables.js `renamedInBench`); a node that is a board of a bench is not removed in the System editor nor by
  `edit_system`'s `remove_node` (core/system-check-circuit.js `benchBoardRefusal`). Tests: the examples' tests
  (system-example, system-kinds-examples, system-alone, project-assembly, mode changes), mcp-system-folders,
  mcp-bench-cables, system-circuit, the UI tests system-node-folders (Portuguese) and system-wiring.
