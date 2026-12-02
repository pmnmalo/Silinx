In short:

- **The Tang Primer 20K and 25K on the bench:** both Docks, and their + VGA boards, are parts of the Circuit editor, drawn as
  the Board Emulator draws them with their real pins; a project's bench on either board now shows its Dock.

In detail:

- **The Tang Primer Docks as Circuit editor parts (#6902):** `fpga-tangprimer20k` (its four Pmods, PMOD0_1…PMOD3_12) and
  `fpga-tangprimer25k` (its 40-pin header J3 and its Pmods J4, J5, J6), core/circuit-boards.js, each Pmod's pins 1–4 and
  7–10 its FPGA's balls, 5 and 11 GND, 6 and 12 3V3 (the breadboard's power); the 25K's J3 pins 11 and 12 drawn, not pins.
  Drawn as the Board Emulator draws them (web/js/emulator-tangprimer20k.js, emulator-tangprimer25k.js), whose headers now
  sit on the 0.1 inch grid (core/boards-tangnano9k.js `PRIMER20K_PMOD_COLS`, `PRIMER25K_PMOD_AT`; the 25K's Pmods at J3's
  pitch), every pin of the part on a pad. Their + VGA boards' VGA board over both headers' pins: a VGA board's covered pins
  may be several rectangles (`VGA_OVER`, web/js/circuit-draw-board.js), its connector and name on the widest. The parts' info
  in English and Portuguese. set_design_properties onto either board now names its Dock on the bench. Tests: circuit-boards,
  circuit-coverage, mcp-circuit, mcp-tangprimer20k, mcp-tangprimer25k, tangprimer25k, UI tangprimer-bench (each Dock and
  + VGA board placed, every pin on a pad, its info in Portuguese), UI circuit-boards.
