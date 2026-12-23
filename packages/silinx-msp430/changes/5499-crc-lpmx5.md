In short:

- **The FR2433's CRC module and LPM3.5 / LPM4.5, not emulated, are said when a program uses them.**

In detail:

- **The CRC16 module's registers and PMMCTL0's PMMREGOFF (#5499, src/system.js):** a warning each, once, when a program
  writes them; the registers hold what is written, as before.
