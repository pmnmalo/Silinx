In short:

- **[I/O Pins] on a device's top module:** in the Design pane, the top module's row opens I/O Pin Planning for its device
  and module; the constraints files are no longer rows of it (the Files view lists them). The first time a module is the
  top, its pins start from the board's, matched by its ports' names.

In detail:

- **The Design pane's [I/O Pins] (#8302, phase 2):** a device's top module's row has an `[I/O Pins]` tag that opens I/O
  Pin Planning for that device and module (`web/js/design-constraints.js` pinsTag, the device's menu's item), a lone
  FPGA's and an FPGA's on a bench of several; #8069's constraints rows gone. The MCP's `project_info` gives the top's row
  in `instances` its `pins` (`[I/O Pins: <file>]`) instead of a constraints row. A top whose file is not there yet: I/O
  Pin Planning starts from the board's pins by name (Auto-assign from Board), said in the console, written when saved;
  the MCP's `pin_planning` alike, `auto` or not, its default file named after the top. Tests:
  `test/ui/design-constraints.test.js`, `test/mcp-constraints-hierarchy.test.js`, `test/mcp-top-constraints.test.js`, the
  tests of the old rows updated.
