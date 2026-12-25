In short:

- **The MSP430 LaunchPads take an SPI and an I²C bus on the bench:** + SPI and + I²C are offered on them, as on the other boards.

In detail:

- **+ SPI and + I²C on the MSP430 LaunchPads (#10565):** their buses were simulated but never offered, in the Properties nor by
  the Cable tool. The MSP-EXP430FR2433's SPI is on the module of its second UART, which gives way to it when it has no cable and is
  back when the bus is removed; the MSP-EXP430G2ET's SPI and I²C are one module's, one at a time, said.
- **Their tips give the board's own pins (#10565):** those of a Mega 2560 and a Leonardo gave the Uno's, those of the ESP32-C3,
  ESP32-S3 and ESP8266 boards the ESP32 DevKitC's.
