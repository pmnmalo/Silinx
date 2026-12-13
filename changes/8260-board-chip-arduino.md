In short:

- **Show inside on the Arduinos:** the Uno and the Nano now show their ATmega328P wired to their headers, their LED L,
  their reset button, their crystal and their supply; a double click on the chip opens the program.

In detail:

- **The Arduinos' chips under Show inside (#8260, part of #8225):** `core/board-chip-mcu.js` holds the microcontroller
  boards' chips (the Uno's PDIP-28, the Nano's TQFP-32) and their fixed wiring, each pin to its header's pin and the board's
  own parts; `web/js/circuit-draw-mcu-chip.js` draws it, each wire out of the chip by its pin's side; a double click on
  the chip opens the node's program (`web/js/device-menu.js` openPartProgram). The MCP's `check_drawing` with `inside`
  gives a line per microcontroller board. Tests: `test/board-chip-mcu.test.js` (against the boards' schematics, no wire
  across the chip), `test/board-chip-wiring.test.js` (the MCP's line on blinky-arduino), `test/ui/board-chip-mcu.test.js`
  in English and Portuguese.
