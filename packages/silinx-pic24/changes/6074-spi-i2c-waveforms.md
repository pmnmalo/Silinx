In short:

- The SPI and I²C masters put their words and events on the pins as waveforms. A peripheral outside the device (a
  System link's) hears them and answers on MISO or SDA.

In detail:

- **SPI's waveforms (#6074):** a word written to SPIxBUF becomes SCK's cycles and SDO's bits, MSB first, on the
  pins the program maps SCKxOUT and SDOx to. It follows the module's rate and mode: CKP SCK's rest level, CKE which
  edge the data changes on. SDI's pin is read at each bit's sampling edge (SMP 1: at its end). The word read is the
  pins' when no device of the board answers; with no pin for SDI it is ones, as before. SCK rests at CKP while the
  module is an enabled master.
- **I²C's waveforms (#6074):** SCL and SDA are on the module's own pins (I2C1 RA14 / RA15, I2C2 RA2 / RA3, I2C3
  RE6 / RE7), open drain: pulled low or released while the module is enabled. Waveforms: start, repeated start,
  stop, a byte's 8 bits MSB first with the acknowledge's clock, a read's 8 clocks, the master's acknowledge. When
  no device of the board answers an address, the acknowledge and a read's bits are read on SDA's pin.
- **`ports.override` takes null (#6074):** a pin released by its peripheral, an open drain's 1.
- **`Pic24Node` stamps an output at its clock event's own time (#6074):** not at the instruction that reached it,
  so a waveform's edges keep their spacing.
- Tests: pic24-spi-i2c (modes 0 and 3 against the SPI decoder, a peripheral's MISO; an I²C peripheral that
  acknowledges and answers a read, the I²C decoder, a NACK).
