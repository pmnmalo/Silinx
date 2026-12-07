In detail:

- **XC16, the oracle of the PIC24 assembler (#5936):** every Explorer 16/32 example's program and a new source of every
  instruction form and directive (`test/fixtures/pic24-oracle/every-form.s`) are assembled and linked by XC16
  (`xc16-as`, `xc16-ld`, `xc16-bin2hex`) and by silinx-pic24's assembler, and must give the same program words, word for
  word, configuration words included. Each difference names its address, both words and the source line, and XC16's
  only warnings are the config directive's (`test/xc16-pic24-oracle.test.js`, `test/pic24-oracle-lib.mjs`).
- **XC16, the oracle of the PIC24FJ1024GB610 symbol file (#5937):** every register, bit, bit field, vector,
  configuration word and setting of Silinx's own file must sit at XC16's address or bit position (its
  `p24FJ1024GB610.inc` and `.gld`). The names XC16 has and Silinx lacks are listed as coverage, not as failures. Both
  checks run in the ISE runner's nightly, on its own XC16 image, and are skipped elsewhere, saying why. XC16's outputs
  and Microchip's files are only read at run time, never committed.
