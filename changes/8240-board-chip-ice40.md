In short:

- **Show inside on the iCE40 boards:** the iCEBreaker and the UPduino now show their FPGA wired to their LEDs, buttons,
  clock, UART and connectors.

In detail:

- **The iCE40 boards' chips under Show inside (#8240, part of #8225):** `core/board-chip-ice40.js` holds the iCEBreaker's
  and the UPduino's chip places and connection points; the iCEBreaker's middle LEDs and Button 2 reached through the gaps
  of its LED cross; a part the drawing names by its pin (LEDG_N, LEDR_N, the UPduino's RGB LED) found by that pin's
  resource (`web/js/circuit-draw-board-chip.js`). Tests: blinky-fpga on each board (its wires, the MCP's line),
  `test/ui/board-chip-ice40.test.js` in English and Portuguese.
