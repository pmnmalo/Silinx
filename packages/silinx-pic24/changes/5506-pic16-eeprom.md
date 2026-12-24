In short:

- **The PIC16F877A's data EEPROM** is emulated: `silinx-pic24/pic16` reads the `.hex`'s bytes and writes them.

In detail:

- **The data EEPROM (#5506):** from the data sheet (DS39582C section 3): EEADR and EEDATA, a read by RD, a write by WR only
  after 55h and AAh in EECON2, with WREN, done 4 ms later with PIR2's EEIF, in Sleep too; WRERR after a reset in a write. Said
  once each: a write with no WREN or out of the sequence, the program memory's access (EEPGD 1), which is not emulated.
