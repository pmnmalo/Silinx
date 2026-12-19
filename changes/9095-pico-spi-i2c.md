In short:

- **A Pico's SPI and I²C cables:** a Raspberry Pi Pico or Pico W is now the master of an SPI or I²C cable to an FPGA:
  **+ SPI** and **+ I²C** add its SPI0, SPI1, I2C0 and I2C1 on MicroPython's default pins, and `machine.SPI`,
  `machine.I2C`, CircuitPython's `busio.SPI` and `busio.I2C` reach the FPGA on its own firmware.

In detail:

- **The Pico's and the Pico W's SPI and I²C on their cables (#9095, phase 1):** the boards list SPI0 (GP18, GP19, GP16,
  SS GP17), SPI1 (GP10, GP11, GP8, SS GP9), I2C0 (GP5, GP4) and I2C1 (GP7, GP6), the Pico 2's too
  (`core/bench-doc.js`); rp2040js's SPI and I²C masters become their pins' waveforms (`core/bench-sim-rp2040-buses.js`),
  as an AVR's SPI and TWI do: a frame on SCK and MOSI at the SPI's rate and mode, MISO read at its edges; each I²C step
  on SCL and SDA at its SCL counts' rate, SDA read back; an I²C cable's pull-ups hold its lines up (CircuitPython's
  busio.I2C looks for them). Three of rp2040js's mended: its SPI's modes 2 and 3 swapped, its master bit read in the
  wrong register, an I²C abort leaving TX_EMPTY clear (a NACKed address timed out instead of EIO). The MCP's
  edit_circuit, check_drawing and simulate take them. The Pico 2 on its emulated firmware follows (phase 2).
