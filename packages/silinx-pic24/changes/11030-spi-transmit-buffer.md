In short:

- A PIC24's SPI takes a second word while the first one shifts.

In detail:

- **The PIC24's SPI transmit buffer (#11030):** a word written while one shifts waits (SPITBF) and goes out right after it; one more
  is lost and said. SPITBE and SPITBF are the buffer's, and SPIxSTATL has SRMT (DS30010074 register 17-4).
