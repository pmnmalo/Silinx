In short:

- **The starter programs of the STM32, PIC24 and MSP430 boards** say to try them on their board with Try it, no
  longer with the retired Emulate Node.

In detail:

- **Processor boards' starters (#9168):** the header comment of a new STM32, PIC24 or MSP430 project's `main.c` ends
  "then try it on its board (Try it) or program the board", not "emulate it (Emulate Node)"
  (`core/processor-board.js`); a regression test checks every board's starter.
