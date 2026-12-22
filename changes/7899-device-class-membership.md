In detail:

- **The device classes in one registry (#7899, its first part):** `core/device-classes.js` holds the FPGA,
  microcontroller and co-design classes with their families and architectures, and the places that are no device (the
  bench, the Library). The tests of what a node is (a PIC24's, an STM32's, an MSP430's, a Pico's C, a node's kind of
  device) read it, and a Zynq's PS UART is offered by its board's processing system, no longer by its board's name. No
  change in what Silinx does: the same answers for every board and every example's bench.
