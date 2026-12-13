In short:

- **Show inside on the Gowin boards:** the Tang Nano 9K, 20K, 4K and 1K and the Tang Primer 20K and 25K now show their
  FPGA wired to their LEDs, keys, clock and connectors.

In detail:

- **The Gowin boards' chips under Show inside (#8245, part of #8225):** `core/board-chip-gowin.js` holds the Tang Nano 9K's,
  20K's, 4K's and 1K's and the Tang Primer 20K's and 25K's chip places and connection points (their -vga variants by their
  drawing's): their oscillators, their USB bridges' UART, their onboard LEDs, keys and DIP switch. Tests: blinky-fpga on
  each board (its wires, the MCP's line), `test/ui/board-chip-gowin.test.js` in English and Portuguese.
