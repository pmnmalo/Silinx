In detail:

- **The Arduino Pro Mini at 3.3 V and 8 MHz (#10430):** `arduino-pro-mini-3v3`. A board at another clock than 16 MHz has its Arduino core, Wire
  and SPI compiled for it from the package's sources on its first build, kept by the toolchain (`coreOf`).
