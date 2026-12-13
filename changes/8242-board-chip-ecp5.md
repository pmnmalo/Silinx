In short:

- **Show inside on the ECP5 boards:** the ULX3S, the OrangeCrab and the Colorlight i5 now show their FPGA wired to their
  LEDs, switches, buttons, clock and connectors.

In detail:

- **The ECP5 boards' chips under Show inside (#8242, part of #8225):** `core/board-chip-ecp5.js` holds the ULX3S's, the
  OrangeCrab's and the Colorlight i5's chip places and connection points (their -vga variants by their drawing's): the
  ULX3S's buttons each by its own lane, the OrangeCrab's reset at J2's RST pad. Tests: blinky-fpga on each board (its
  wires, the MCP's line), `test/ui/board-chip-ecp5.test.js` in English and Portuguese.
