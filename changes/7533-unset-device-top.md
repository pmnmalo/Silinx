In short:

- A device's top module in a multi-device project can be unset: Unset as Top Module on its row (and its drawing's and
  HDL's menus), that device left with none, the others keeping theirs.

In detail:

- **Unset as Top Module of a device's top (#7533):** in a multi-device project the FPGA board's top module (bold under its
  device) has Unset as Top Module in its row's menu, its drawing's and its HDL's, and in the Project menu when it is the
  selected module, where before it had Set as Top Module again. It clears the top module of the board whose folder holds
  it (`core/system-top.js` nodeUntop): the other devices keep theirs, a module of the same name in another board's folder
  too, and the bench stays the project's top. Its bench is written, one Undo, the Design and Processes panes drawn again,
  the console saying `Unset as Top Module: 'uart' is no longer fpga's top module: fpga has none (Set as Top Module makes
  one; the System uart_avr stays the project's top).`, in Portuguese too. The MCP's `unset_top` does it with `top` (and
  `path`, its file, when two boards have a top module of that name), where it refused before. Tests: system-top,
  mcp-system-top, the UI test unset-device-top (in Portuguese too).
