In short:

- **A Pico 2's long SPI transfers:** an SPI transfer of 32 bytes or more on a Pico 2's emulated firmware, which
  MicroPython and CircuitPython give the DMA, is now simulated whole, its bytes on the cable.

In detail:

- **The Pico 2's DMA (#9095, phase 2b):** the RP2350's DMA, modelled by silinx-cortexm, moves `machine.SPI`'s and
  `busio.SPI`'s transfers of 32 bytes or more on the emulated Pico 2; its fidelity notes and the specification say it.
- **CircuitPython on the Pico 2 (#9126):** an `MRS` whose destination is LR, which CircuitPython runs after an SPI
  transfer by DMA, no longer stops its program with a UsageFault.
