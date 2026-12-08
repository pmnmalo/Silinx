In short:

- **A PIC24 node's assembly built as XC16 builds it, word for word:** the program from 0x104 (after the vector table and
  the linker's default handler), the device's names XC16's; the Explorer 16/32 examples' firmware changes accordingly.

In detail:

- **silinx-pic24's assembler against XC16's oracle (#7895, #5936, #5937):** its linked layout, `handle()`'s jump
  table, the data sections' order, `clr WREG`, `tblpage()`, `.org` and `.align`, and the instructions refused after a
  REPEAT as XC16 2.10's xc16-as and xc16-ld (#7904 to #7909); the PIC24FJ1024GB610's names XC16's (the trap vectors
  `__GeneralError`, `__NVMError`; the device's pins and RPINRs only; `FNOSC_OSCFDIV`). The oracle's every-form source
  gives each REPEAT an instruction XC16 takes, and its linker script is read as xc16-ld reads it, its `#if`s
  preprocessed (#7911: the configuration words at 0xABF00, a single partition's). Tests: pic24-asm-xc16 (XC16's words
  recorded), pic24-asm, xc16-pic24-oracle. WREG as a W register where xc16-as refuses it is #7910, open.
