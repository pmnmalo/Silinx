In detail:

- **The specification's SPI and I²C masters (#8946):** `docs/SPECIFICATION.md`'s co-simulation scheduler says what the
  Raspberry Pi boards do now: the Pico and the Pico W have no SPI or I²C cable (their boards list no bus), and the
  Pico 2's buses are its behavioural engine's, SPI and I²C not modelled on its emulated firmware; building them is
  #9095. The ESP32's simulated `network` the audit found missing is its board's since #9038.
