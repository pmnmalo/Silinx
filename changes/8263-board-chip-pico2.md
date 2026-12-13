In short:

- **Show inside on the Pico 2 and the Pico 2 W:** their RP2350A wired to their headers, their LED (the W's wireless
  chip), their crystal, their flash, BOOTSEL, the USB socket, the SWD pads and the regulator; a double click on it opens
  the program.

In detail:

- **The Pico 2s' RP2350A under Show inside (#8263, part of #8225):** `core/board-chip-mcu.js` holds the RP2350A's QFN-60
  pins, read from Raspberry Pi's RP2350 datasheet (its copy pinned by its SHA-256, `PINNED`, so the monthly pins check
  sees a new revision), and the Pico 2's and the Pico 2 W's fixed wiring, the Pico's and the Pico W's but for the RP2350's
  own pins. Tests: `test/board-chip-mcu.test.js` (the datasheet's pin numbers, the 30 GPIOs and the four ADC inputs, each
  header pin one GPIO's, the supplies), `test/ui/board-chip-mcu.test.js`.
