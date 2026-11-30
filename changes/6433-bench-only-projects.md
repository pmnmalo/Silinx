In detail:

- **A bench-only System project (#6433, the bench-only design #6431):** a System project with no System document reads its
  System from its bench (`bench/bench.circ.json`): its board parts are its nodes, their settings the parts' properties, its
  cables its links. The Design pane, Check System, Simulate and Emulate System, the build and the MCP's `project_info`,
  `check_system` and `simulate` read it as they read a System document (uart-avr, spi-avr and uart-fpga-esp32 made
  bench-only say and run what they do from their document); `edit_system` refuses it: its nodes are edited as the bench's
  parts.
