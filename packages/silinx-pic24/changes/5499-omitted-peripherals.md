In short:

- **A peripheral that is not emulated is said when a program turns it on.**

In detail:

- **The PIC24's SPI and I²C slave modes (#5499):** a warning, once, when SPIxCON1L turns the module on with MSTEN clear and
  when an address is written to I2CxADD.
- **The PIC16F877A's (#5499, src/pic16/omits.js):** the A/D converter, the CCP modules, the MSSP, the data EEPROM and the
  program memory's access, the comparators and their reference, Timer1's own crystal: a warning each, once, when their
  register turns them on; the register holds what is written, as before.
