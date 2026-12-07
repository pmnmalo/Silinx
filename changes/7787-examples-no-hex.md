In short:

- The Arduino, PIC24 and MSP430 examples ship no `.hex`: each firmware is built from the example's program when it first
  runs or is programmed, so what runs is always what the sources say.

In detail:

- **The examples' firmware built, none shipped (#7787, part 3):** the 28 `.hex` of the Arduino, AVR, PIC24 and MSP430
  (G2ET, FR2433) examples are removed, and each bench's node names `<id>/build/<name>.hex`, which Emulate, Simulate,
  Program and the MCP build first (part 1): an Arduino's sketch by Silinx's avr-gcc, an assembly program by Silinx's AVR
  assembler or silinx-pic24's, an MSP430's C by msp430-elf-gcc, in both editions. The STM32 examples keep theirs until
  the local server downloads clang-arm on first use (#7817). A PIC24's C still needs XC16, on a local server that has
  it. `scripts/msp430-examples.mjs` builds each example's firmware as a check and writes none. The release zip and the
  site are 246 KB lighter (#7689).
