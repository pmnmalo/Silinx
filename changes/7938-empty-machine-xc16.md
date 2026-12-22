In detail:

- **An empty state diagram's and ASM chart's C for the PIC24 compiled in the tests (#7938):** `test/empty-machine.test.js`
  builds it with its node's `main.c` by Silinx's XC16, by Build's steps, asserts no warning, and reads its outputs' default
  values on the emulated PIC24's pins.
