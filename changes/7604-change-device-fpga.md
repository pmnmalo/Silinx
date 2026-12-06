In short:

- A device's menu (its row in the Design pane, its part on the bench) has **Change…**: an FPGA board becomes another FPGA
  board, of any family, or a device on its own chip, in the language chosen (New Project's fields), with its interfaces,
  cables, wires and constraints following it.

In detail:

- **Change… a device, its FPGAs (#7604, its first part):** the dialog has New Project's fields (Evaluation Development
  Board, Family, Device, Package, Speed, Preferred Language: a board's variant by its Device; None Specified, the device on
  its own chip) and says what will change. Its part takes the new board's place on the bench; its interfaces go to the same connectors
  of the new board, else to its first free Pmod, else they and their cables are removed; a wire on one of its pins goes
  to the new board's pin of that name, else it is removed. Its constraints are written in the new board's format, each
  port on the pin of the same name, the others by Auto-assign from Board, those left listed. A name that is the old
  board's default follows the new board, its folder with it; a single device's board, device and toolchain change as
  Design Properties changes them; a new language makes its drawings' HDL again in it. A version is kept first, and one Undo brings it all back. The MCP's `change_device`
  does the same (core/device-change.js, server/mcp-device-change.js, web/js/device-change-ui.js).
