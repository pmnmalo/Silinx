In short:

- **Change…** also changes a processor board: an Arduino Uno for a Nano, a Pico for a Pico W or a Pico 2, or a MicroPython
  program's board for an ESP32 or a micro:bit, its program kept, its cables following.

In detail:

- **Change… a device, its processor boards (#7604, its second part):** the dialog has New Project's fields for a processor
  board (Device Type, Evaluation Development Board, a Pico's Python Firmware): the boards of its type, and, its program in
  MicroPython, those of the other types that run it, the console then saying its pins differ. Its part takes the new
  board's place on the bench; its program is kept; its Python firmware is kept when the new board has it, else its
  default, said; its UARTs, SPI and I²C buses become the new board's of their kind in order, their cables following, an MQTT
  interface kept on a board with a network, an interface the new board cannot take removed with its cables; its wires
  follow the pins of the same names. A name that is its old board's default (uno) follows the new board (nano), its
  folder with it; a single device project's board changes in its silinx.json too. A version is kept first, one Undo
  brings it back; the MCP's `change_device` takes a processor board and its `runtime` (core/device-change-mcu.js,
  web/js/device-change-mcu-ui.js).
