In detail:

- **The nightly's failures of 2026-12-11 mended (#8101, #8103, #8111, #8105, #8102, #8104, #8100, #8108, #8112,
  #8107, #8109, #8110, #8099):** the MCP's `check_drawing` of a bench says the design's signals at its boards and chips
  (`Signals at fpga (Digilent Basys2): …`, #8070, as docs/SYSTEMS.md specifies), and `project_info`'s Hierarchy a
  device's constraints file under it (#8069); the tests that assert those outputs line by line (system-example,
  system-example-zynq, system-example-regs-zynq, chip-node, module-uses) now expect them.
