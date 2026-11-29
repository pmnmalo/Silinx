In detail:

- **An AVR node's MISO and SDA histories bounded (#6251):** with no SPI transfer or TWI step under way, the levels D12
  and SDA got before the CPU's time are dropped but the last one, the level a transfer to come starts from. Before, a
  program using D12 or A4 as an ordinary input kept every change, and each transfer scanned them all
  (core/system-sim-avr-spi.js, core/system-sim-avr-twi.js).
