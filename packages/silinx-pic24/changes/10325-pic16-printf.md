In short:

- **`printf` and `sprintf` in `silinx-pic24/pic16-cc`:** whole numbers and text, only what the formats ask for in the program.

In detail:

- **`<stdio.h>` (#10325):** the format is a string in the call, read by the compiler, and each value is checked against it. `printf`
  sends by the program's `putch`; `sprintf` warns of an array that its shortest text does not fit in. Checked against avr-gcc's
  library, by random formats too.
