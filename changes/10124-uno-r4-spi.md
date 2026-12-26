In short:

- **SPI on the Arduino Uno R4 Minima and WiFi:** D11 to D13, with D10 for the slave select, on a cable to another board or on a
  circuit's parts.

In detail:

- **The Uno R4s' SPI (#10124):** the RA4M1's SPI1 (the Minima) and SPI0 (the WiFi), by its hardware manual: a master or a slave, the
  four modes, 8 to 32 bits, its rate and delays, the parity, the loopbacks, its errors and interrupts. The board's **+ SPI** gives it
  its interface, and Check Bench its pins. `ra4m1.h` has its registers (`R_SPI0`, `R_SPI1`), their bits and events. A frame the
  program loses (SPDR written while the transmit buffer is full), or a setting the manual prohibits, is said once.
