In short:

- A drawing's badges in the Design pane follow its device: a processor board's shield shows [Circuit] alone (no Schematic,
  no VHDL), a microcontroller's state diagram its drawing and its C; an FPGA's as before.

In detail:

- **A module row's badges by its device (#6157):** `core/source-types.js` deviceViews (a table of what each kind of
  device shows beside a drawing: an FPGA its gate-level schematic and its HDL, a design project its schematic, a
  microcontroller and a node that is no device neither), the Design pane's rows and Simulate's tree through
  `web/js/design-system.js` fileDevices (a file's node's kind of device). A shield's circuit: [Circuit] alone, its tip
  Open, its row's menu its drawing's (no Set as Top Module, View RTL Schematic, Verify, Test Bench); a drawing's Set as
  Top Module none on a microcontroller or a node that is no device. The MCP's related_view schematic and convert_module
  refuse the same (`server/mcp-util.js` fileDeviceKind, noGatesRefusal).
