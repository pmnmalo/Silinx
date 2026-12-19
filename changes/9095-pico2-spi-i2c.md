In short:

- **A Pico 2's SPI and I²C cables:** a Raspberry Pi Pico 2 or Pico 2 W on its emulated firmware is now the master of an
  SPI or I²C cable to an FPGA, as the Pico is: `machine.SPI` / `machine.I2C` and `busio.SPI` / `busio.I2C` reach it.
  An SPI transfer of 32 bytes or more (its firmware's by DMA) is not simulated yet, and a warning says so.

In detail:

- **The Pico 2's SPI and I²C (#9095, phase 2a):** the RP2350's SPI and I²C masters, modelled by silinx-cortexm, are
  joined to the emulated Pico 2's pins (`core/bench-sim-rp2350-emu.js`): the same buses as the Pico's (`SPI0`, `SPI1`,
  `I2C0`, `I2C1` on MicroPython's default pins), its I²C cable's pull-ups held on its pins (`pullUps`, as the Pico's,
  `core/bench-kinds.js`), the fidelity notes and the specification updated. The DMA, for longer SPI transfers, is phase
  2b.
