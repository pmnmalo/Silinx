In short:

- **The simulated STM32's, Pico 2's, PICs' and MSP430's warnings in Portuguese:** what a program does wrong, or uses that
  is not simulated, and its faults and resets, in the console.

In detail:

- **The engines' own warnings have their Portuguese (#9830):** some 250 texts of `silinx-cortexm`, `silinx-pic24` and
  `silinx-msp430` (a peripheral with its clock off, a lost character, a mode not modelled, a HardFault, a trap, a lockup, a
  watchdog's reset), the reasons and words inside them too (`web/js/i18n-fidelity.js`). `test/i18n-engine-warnings.test.js`
  reads them from the engines' code: a new one with no Portuguese fails.
