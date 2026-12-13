In short:

- **Show inside on the other Spartan-3E boards:** the Nexys2, the Spartan-3E Starter Kit and the Papilio One now show
  their FPGA wired to their LEDs, switches, buttons, displays, clocks and connectors, as the Basys2 does.

In detail:

- **The Spartan-3E boards' chips under Show inside (#8233, part of #8225):** `core/board-chip-s3.js` holds the Basys2's,
  the Nexys2's, the Spartan-3E Starter Kit's and the Papilio One's chip places and connection points (the helpers in
  `core/board-chip-points.js`): a point for each of the board's I/O, which `test/board-chip-wiring.test.js` checks for
  every board drawn so; the Starter Kit's direction buttons placed by their resources. Tests: blinky-fpga on each board
  (its wires, the MCP's line), `test/ui/board-chip-s3.test.js` in English and Portuguese.
