In short:

- The Circuit editor's Parts panel has a Chips group: every FPGA the toolchains support, in each package, placeable on a
  bench as a device of its own.

In detail:

- **The bare chips in the Parts panel (#7658, the maintainer's):** a Chips group (core/chip-parts.js: list_devices's 106
  devices in each package a chip is drawn for, 277), folded at first, found by a search on its part, its previews drawn
  lazily as the boards' (#7616). A chip placed on a multi-device project's bench is a device of its own, an FPGA node named
  after its part (xc3s250e, then xc3s250e2), as a board's (core/circuit-cables.js placeBoard, core/system-edit.js addNode's
  chip); its folder made with its first file, its row in the Design pane (with #7657's fix). The MCP's `edit_circuit` adds
  one the same. The microcontrollers' bare chips are not parts yet (a follow-up). Tests: the UI test chips-group
  (Portuguese), mcp-chips.
