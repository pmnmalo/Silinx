In short:

- **Show inside on the ESP32 boards:** the DevKitC, the C3-DevKitM-1 and the S3-DevKitC-1 now show their module wired to
  their headers, their buttons, their USB serial chip, their RGB LED and their regulator; a double click on it opens the
  program.

In detail:

- **The ESP32 boards' modules under Show inside (#8262, part of #8225):** `core/board-chip-mcu.js` holds the ESP32-WROOM-32's,
  the ESP32-C3-MINI-1's and the ESP32-S3-WROOM-1's pads, as Espressif's datasheets number them, along the sides the boards'
  drawings turn them to, and each board's fixed wiring. A header pin among several of its name (a GND's) is the nearest
  beyond the pin's side, a point behind the chip reached round it; `core/board-chip-route.js` routeWires packs the lanes
  of wires whose runs do not overlap (`pack`, the microcontroller boards'). Tests: `test/board-chip-mcu.test.js` (the
  datasheets' pin numbers, no wire across the module nor off the board), `test/ui/board-chip-mcu.test.js`.
