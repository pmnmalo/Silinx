In short:

- **Show inside on the Terasic boards:** the DE10-Lite, the DE0-CV, the DE0-Nano, the DE1-SoC, the DE10-Nano and the
  DE2-115 now show their FPGA wired to their LEDs, switches, keys, HEX displays, clocks and connectors: every FPGA board
  does.

In detail:

- **The Terasic boards' chips under Show inside (#8256, part of #8225):** `core/board-chip-intel.js` holds the DE10-Lite's,
  the DE0-CV's, the DE0-Nano's, the DE1-SoC's, the DE10-Nano's and the DE2-115's chip places and connection points: each
  HEX display's segments on its digit's top, from lanes of their own over the displays, their VGA connectors' pins, their
  clocks, the DE2-115's LCD, RS-232, PS/2, SMA clocks and green LEDs; their LEDs and switches down channels between their
  parts (the channel helper moved to `core/board-chip-points.js`). Tests: blinky-fpga on each board (its wires, the MCP's
  line), `test/ui/board-chip-intel.test.js` in English and Portuguese.
