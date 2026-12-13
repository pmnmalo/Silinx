In short:

- **Show inside on the MSP430 LaunchPads:** the MSP-EXP430G2ET and MSP-EXP430FR2433 show their MSP430 wired to their
  headers, their LEDs, buttons, crystal, reset and the eZ-FET's J101; a double click on it opens the program.

In detail:

- **The MSP430 LaunchPads' chips under Show inside (#8265, part of #8225):** `core/board-chip-mcu.js` holds the
  MSP430G2553's PDIP-20 and the MSP430FR2433's VQFN-24, as TI's datasheets number their pins, and each LaunchPad's fixed
  wiring. Tests: `test/board-chip-mcu.test.js` (the datasheets' pin numbers, each port pin its own header pin),
  `test/ui/board-chip-mcu.test.js`.
