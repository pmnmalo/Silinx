In short:

- **Show inside on the Pico and the Pico W:** their RP2040 wired to their headers, their LED (the W's wireless chip),
  their crystal, their flash, BOOTSEL, the USB socket and the SWD pads; a double click on it opens the program.

In detail:

- **The Picos' RP2040 under Show inside (#8263, part of #8225):** `core/board-chip-mcu.js` holds the Pico's and the Pico
  W's RP2040 (its QFN-56, the datasheet's pins) and their fixed wiring; a side pin's wire to a point behind the chip goes
  round it. The Pico 2s wait for the RP2350A's pin table. Tests: `test/board-chip-mcu.test.js` (the datasheet's pin
  numbers, each header pin one GPIO's), `test/ui/board-chip-mcu.test.js`.
