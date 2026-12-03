In short:

- The BBC micro:bit's examples: blinky, traffic, stopwatch, clock, lock and uart in MicroPython, on a shield of LEDs and
  switches on its edge connector, with its own buttons, its touch logo and its display; and the System example
  uart-fpga-microbit, a micro:bit and an FPGA cabled by UART.

In detail:

- **The micro:bit's examples (#6646, phase 5):** `blinky-microbit` … `uart-microbit` (core/examples.js
  `PROCESSOR_EXAMPLES.nrf52`), single device projects of the micro:bit on its bench, made by scripts/microbit-examples.mjs: LD0..LD7
  on P0, P1, P2, P8, P9, P12, P13, P14 and SW0..SW3 on P15, P16, P19, P20. Its buttons A and B, A and B together and its
  touch logo stand for the FPGA boards' buttons, its display and its console for the LCD; `uart-microbit` echoes each byte
  on its console (its stimulus file types "Hi"). New Project's Board Type micro:bit and the MCP's `list_examples
  board_type: nrf52` list them.
- **`uart-fpga-microbit`:** the System example of a micro:bit and the uart-fpga example's FPGA, cabled by UART (P1 TX,
  P2 RX, 9600 baud): each line echoed turns the heart on the micro:bit's display over. Its uart on its pins, it prints
  nothing, as on the real board, whose console leaves USB then (Silinx's does not yet: #7096).
- Not yet, each an issue of its own: `print` on a UART moved to pins (#7096), the compass (#7097), `audio`'s sounds
  (#7098).
- Tests: processor-examples-microbit (each example checked and emulated, its LEDs, its display, its console, no
  warning), system-example (uart-fpga-microbit checked, simulated and emulated), mcp-microbit (list_examples), and the
  examples' lists (processor-examples, project-system, system-kinds-examples, project-assembly, quickfix, server-api,
  project-store, UI projects). Docs: SYSTEMS.md, the user guide's modes and systems.
