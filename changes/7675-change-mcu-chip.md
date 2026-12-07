In short:

- Change… works on a microcontroller's bare chip: an ATmega328P becomes an Arduino Uno (or a Nano) and back, its wires
  following. A chip's default name, its part's, now follows the new board or chip, as a board's does.

In detail:

- **Change… a microcontroller's bare chip (#7675):** it was taken for an FPGA's ("'arduino-uno' is no FPGA board"): a
  microcontroller chip is now a processor device (core/device-change-mcu.js isProcessorDevice, core/device-change.js
  fpgaDef), its targets its type's boards and chips (an ATmega328P's the Uno and the Nano; an Uno's its ATmega328P too),
  each wire on the pin its board names the same (its PB5 the Uno's D13: movedWires by a chip pin's board pin; a wire whose
  both ends moved no longer loses its second end to the elbow added at its first). Its default name, its part's
  (atmega328p; an FPGA chip's xc3s250e), follows the new board or chip, its folder with it, as a board's default name does
  (#7604's decision 3, the maintainer's; core/device-change.js nameBase). The MCP's `change_device` the same (a chip:
  board none, part and package). Tests: device-change-mcu (unit), mcp-chips, the UI test device-change-processor
  (Portuguese).
