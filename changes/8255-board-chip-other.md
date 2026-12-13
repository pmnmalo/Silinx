In short:

- **Show inside on the other FPGA boards:** the Spartan-3 Starter Board, the Spartan-3A Starter Kit, the Elbert V2, the
  STEP MXO2, the MachXO3LF Starter Kit and the GateMate evaluation board now show their FPGA wired to their LEDs, switches,
  buttons, displays, clock and connectors.

In detail:

- **The other boards' chips under Show inside (#8255, part of #8225):** `core/board-chip-other.js` holds the Spartan-3
  Starter Board's, the Spartan-3A Starter Kit's, the Elbert V2's, the STEP MXO2's, the MachXO3LF Starter Kit's and the
  GateMate evaluation board's chip places and connection points: their clocks, VGA, PS/2, RS-232 and audio connectors,
  the Spartan-3A's knob, LCD and FX2 connector, the Elbert's headers, the MachXO boards' and the GateMate's onboard LEDs,
  keys and switches, the GateMate's banks on their connectors. Tests: blinky-fpga on each board (its wires, the MCP's
  line), `test/ui/board-chip-other.test.js` in English and Portuguese.
