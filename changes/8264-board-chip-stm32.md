In short:

- **Show inside on the STM32 boards:** the Nucleo-F401RE and the Blue Pill show their STM32 wired to their headers, their
  LEDs, buttons, crystals, BOOT jumpers, SWD and USB; a double click on it opens the program.

In detail:

- **The STM32 boards' chips under Show inside (#8264, part of #8225):** `core/board-chip-mcu.js` holds the STM32F401RE's
  LQFP-64 and the STM32F103C8's LQFP-48, as ST's datasheets number their pins, and each board's fixed wiring (the
  Nucleo's morpho connectors, LD2, B1, B2, X2 and ST-LINK; the Blue Pill's rows, LED, reset, crystal, BOOT jumpers, SWD
  and USB). Tests: `test/board-chip-mcu.test.js` (the datasheets' pin numbers, each port pin its own header pin),
  `test/ui/board-chip-mcu.test.js`.
