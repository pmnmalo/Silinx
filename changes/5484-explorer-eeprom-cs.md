In short:

- A PIC24 node's Explorer 16/32: its EEPROM answers on RG0, as on the board with the PIM's jumpers as they come. A
  drawing's port on RG0 is warned of as the EEPROM's CS, and RD12 is free.

In detail:

- **The Explorer 16/32's EEPROM CS on RG0 (part of #5484):** the board's schematic (revision 6.3) and the PIM's
  information sheet (DS50002423A) put the 25LC256's CS on the PIM's pin 79. With the PIM's jumpers as they come, that is
  RG0; RD12 needs them moved to their 16-bit EPMP position. The emulator (silinx-pic24) now selects the EEPROM on RG0.
  A drawing in a PIC24 node (core/reactive-c-pic24.js) warns of a port on RG0, the EEPROM's CS, and takes RD12 among
  its free pins, where RG0 was. Tests: pic24-gpio (the board's pins from the schematic's nets), pic24-spi-i2c (a
  program writes the EEPROM and reads it back, CS on RG0).
