In detail:

- **The PIC32MX360F512L's own C runtime (#11103):** `<xc.h>` and `<sys/attribs.h>` (the 246 registers with their CLR, SET
  and INV ones, their bit fields and masks, the interrupts' vectors and `__ISR`, the core's registers), the linker script
  and the start-up code, generated from a table made of the chip's data sheet (DS61143H), whose misprints are corrected and
  said there; no file of Microchip's compiler was read. An interrupt's handler is a plain C function, called through common
  code that saves the interrupted program and lets a higher priority interrupt it, priority 7's shadow registers included.
- **`#pragma config` read by the build (#11103):** `src/config.js` makes the four configuration words of the pragmas of each
  preprocessed source, says a setting or a value that the chip does not have at its file and line, and gives the compiler
  the source with those lines blank, so that no warning is left of a pragma it does not know.
