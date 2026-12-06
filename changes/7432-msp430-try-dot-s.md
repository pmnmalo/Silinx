In short:

- **Try it on an MSP430's `.S`:** the editor of an MSP430 LaunchPad's preprocessed assembly (`#include <msp430.h>`)
  offers its routines too, as its `.s`; an Arduino's `.S` still has none.

In detail:

- **Try it an MSP430's `.S` (#7432, follow-up of #7082):** the code editor's Try it button, hidden on every `.S` since
  #6769 (an Arduino's is avr-gcc's preprocessed assembly, which Silinx's AVR assembler cannot read), is shown on an MSP430
  node's: msp430-elf-gcc preprocesses and builds it (web/js/try-routine-button.js `tryButton` given the file's processor).
  Its routines (core/try-asm-msp430.js `msp430AsmLabels`) leave out its preprocessor's lines, the names it `#define`s,
  its C comments and its macros' bodies. Tests: try-asm-msp430, UI try-msp430.
