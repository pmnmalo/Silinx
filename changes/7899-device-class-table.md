In short:

- An assistant's `list_devices` says the class of each board and family: FPGA, microcontroller or co-design device.

In detail:

- **The device classes in the documents and in the MCP server (#7899):** `docs/SPECIFICATION.md` has a table of every
  family and architecture, with its boards, its languages, what builds it and what programs it, made from
  `core/device-classes.js` by `scripts/device-classes-table.mjs` (a test fails when it is not today's); `list_devices`
  gives each board's and family's `class` (`fpga`, `codesign`, `mcu`), and its text marks a co-design device.
