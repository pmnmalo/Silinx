In short:

- **The design's signals at the Pmod pins:** an FPGA board shows, at each pin of its Pmods and headers, the signal its
  constraints put there (a UART's `tx` at JA2, `rx` at JA3), on the bench while designing and in Try it, in the Board
  Emulator, the System Emulator and I/O Pin Planning's Board view; never over the board's silkscreen, a pin with no room
  for it naming it in its tip.

In detail:

- **The signals at an FPGA board's connector pins (#8074):** `web/js/board-header-signals.js` writes the port on each of
  a board's connector pins (its bench part's pins with a package pin) by the pin, toward the board's nearest edge over
  the connector's body, else away from it or along its row, cut shorter where it would cover the silkscreen, a part of the
  board or another label (`boardObstacles` in `web/js/circuit-draw-board.js` measures them once per board), in the
  emulator's yellow, outlined; the bench draws them with its board's other signals, the Board Emulator, the System
  Emulator (`web/js/emulator-board.js`) and I/O Pin Planning's Board view (`web/js/pinplanner-board.js`) as an SVG over
  their drawing. A board's or chip's pin on the bench says its port in its tip too (`F1 pin 2 (JA2) = tx`). The MCP's
  `check_drawing` already names them (`tx at JA2 (A3)`, #8070). Tests: ui/pmod-signals (the bench's Basys2 in design and
  Try it, its pins' tips; the Board Emulator, Pin Planning, the System Emulator; the Arty A7's two-row Pmods, none over
  the silkscreen nor another); the specification (SYSTEMS.md, UI-GUIDELINES.md).
