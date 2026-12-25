In short:

- **PIC24:** a program that turns an SPI module off in the middle of a word gets its SCK and SDO pins back at once.

In detail:

- **The PIC24's SPI turned off in the middle of a word (#10639):** its edges to come no longer drive SCK and SDO after SPIEN is cleared
  (`packages/silinx-pic24`).
