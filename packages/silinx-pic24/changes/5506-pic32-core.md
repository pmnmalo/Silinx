In short:

- **The PIC32MX's core:** `silinx-pic24/pic32` runs a PIC32MX360F512L's instructions from its `.hex`, without its peripherals.

In detail:

- **The PIC32MX's core (#5506):** an entry of its own, `silinx-pic24/pic32` (`Pic32Cpu`, `Pic32Mcu`, `Bus`, `parseHex`,
  `writeHex`): MIPS32 release 2's integer instructions with their delay slots, MIPS16e, coprocessor 0, the exceptions, an
  external interrupt controller's vectors with the shadow register set, the fixed mapping of the addresses, WAIT, the
  `.hex` with its configuration words. Its registers, exceptions, vectors and memories are checked against
  Microchip's manuals; the instructions' encodings, MIPS16e's above all, are not yet checked against MIPS's.
