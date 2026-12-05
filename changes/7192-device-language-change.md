In short:

- **Changing a device's language:** its drawings' code is made again in the new one (a single device's HDL, an FPGA
  node's, a microcontroller's code); a microcontroller's change is refused when its own sources cannot run in it, named.

In detail:

- **A device's language changed with content (#7192, part of #7189):** in its Properties and through `edit_circuit`'s
  `set`, a microcontroller's language its sources written by hand cannot run in (a sketch and MicroPython) is refused,
  naming them (core/system-layout.js langChangeRefusal, core/bench-node.js setNodeProps' sources, nodeSources); an FPGA's
  is always taken, its HDL written by hand in the other language staying (VHDL and Verilog mix). Then its drawings' code
  is made again in it: a single device's every drawing's HDL (the project's language its part's, #7191), a multi-device
  project's FPGA node's drawings in its folder, a microcontroller's drawings' code (server/mcp-circuit.js,
  web/js/device-language-ui.js; core/drawing-sync.js and web/js/drawings-lang.js drawingsInLanguage's `only`).
  Portuguese. Tests: device-language-change (unit, the MCP: an Arduino refused, traffic to Verilog compiled and
  simulated), UI device-language-change (Portuguese).
