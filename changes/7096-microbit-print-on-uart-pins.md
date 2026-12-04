In short:

- **micro:bit: `print` follows the UART:** after `uart.init(tx=…, rx=…)` the micro:bit's `print` and `input` go to
  those pins, as on the board, and `uart.init()` brings them back to USB.

In detail:

- **The micro:bit's REPL output on the UART's pins (#7096):** once `uart.init` moves the UART to pins, `print` writes
  there (as `uart.write`) and `input` reads and echoes there; with no pins they are the USB console again.
