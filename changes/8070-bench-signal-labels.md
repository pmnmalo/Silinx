In short:

- **The design's signals on the bench's boards and chips:** an FPGA board on the bench shows, under each LED, switch,
  button and digit, the signal its constraints put there (`led<1>`, `sw<0>`, a dash where none is), as the Board Emulator
  does, while designing and in Try it alike; a bare FPGA chip shows them at its pins. They follow the constraints file
  as it changes.

In detail:

- **The signals at a bench's FPGA boards and chips (#8070):** the bench's board drawing (`web/js/circuit-draw-board.js`)
  draws its layout's `port` places, which only the emulators drew: the port the device's constraints put on each part's
  pin, in the emulator's yellow under the part's silkscreen (dark on a white board, written downwards where the emulator
  does), a dimmed dash where none is; a device's own chip (`web/js/circuit-draw-chip.js`) its ports at its pins, a QFP's
  out of its leads, a BGA's under its balls. Read from the FPGA nodes' constraints files (`core/bench-signals.js`
  partSignals; a single device's bench its own System), again when a part of the bench changes and when a file is saved
  or changed on disk (`web/js/circuit-signals.js`). The MCP's `check_drawing` of a bench says them before its check's lines, a line per
  board or chip (`Signals at fpga (Digilent Basys2): led<0> at LED0 (M5), …`), and in its data's `signals`. Tests:
  bench-signals (unit), ui/bench-signals (the bench's Basys2 in design, its constraints changed on disk, its Try it; a
  multi-device bench; a bare chip in design and Try it; the Board Emulator's and the System Emulator's labels), mcp
  check_drawing; the specification (SYSTEMS.md, UI-GUIDELINES.md, circuits reference).
