In short:

- **Show inside on the Spartan-6 boards:** the Nexys3, the Atlys, the Mimas V2, the Cmod S6 and the EDGE Spartan 6 now
  show their FPGA wired to their LEDs, switches, buttons, displays, clocks and connectors.

In detail:

- **The Spartan-6 boards' chips under Show inside (#8237, part of #8225):** `core/board-chip-s6.js` holds the Nexys3's,
  the Atlys's, the Mimas V2's, the Cmod S6's and the EDGE Spartan 6's chip places and connection points: their
  expansion connectors' pins (the Nexys3's VHDC, the Atlys's VHDCI, the Mimas V2's P6–P9), the Atlys's display on its
  VHDCI module, the EDGE's peripherals; a button enclosed by others reached through the gaps between them. Tests:
  blinky-fpga on each board (its wires, the MCP's line), `test/ui/board-chip-s6.test.js` in English and Portuguese.
