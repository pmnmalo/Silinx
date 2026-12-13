In short:

- **Show inside on the Explorer 16/32:** its PIC24 wired to the I/O headers, its LEDs, buttons, potentiometer,
  temperature sensor, UART, crystal, EEPROM and LCD; a double click on it opens the program.

In detail:

- **The Explorer 16/32's PIC24 under Show inside (#8266, part of #8225):** `core/board-chip-mcu.js` holds the
  PIC24FJ1024GB610's TQFP-100, as Microchip's datasheet numbers its pins, each device pin wired to the headers' pins the PIM
  puts it on (`PIM_PINS`), and the board's parts; `web/js/circuit-draw-board.js` draws it on the Explorer's drawing
  (`EXPLORER_NC` exported by `core/circuit-boards.js`). Tests: `test/board-chip-mcu.test.js` (the datasheet's pin numbers,
  each header pin the PIM's device pin), `test/ui/board-chip-mcu.test.js`.
