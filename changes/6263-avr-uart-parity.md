In short:

- **The System's Arduino nodes check a received byte's parity:** a program that set its USART to even or odd parity
  sees UPE0 with a byte of the wrong parity, and the console says it.

In detail:

- **The AVR node's UART receiver checks parity (#6263):** core/system-sim-avr.js samples the parity bit it used to
  discard: a byte of the wrong parity sets UCSR0A's UPE0 (cleared by the next byte of the right one) and its warning,
  "D0 (RX): a parity error (even parity) at 9615 baud: 0x43 received". A UART frame's levels and a line's level at a time
  are written once (core/system-decode.js `uartFrameBits`, `lineLevelAt`), the AVR's, the RP2040's and the ESP32's
  transmitters on them (silinx-pic24's, a package of its own, keeps its own). Tests: system-sim-avr (UPE0, the warning,
  the echo sent in 8E1 read back with no error), system-decode (each frame's levels, read back by the decoder).
