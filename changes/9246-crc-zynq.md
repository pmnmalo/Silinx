In short:

- **crc-zynq**, a new example: a Zybo Z7's C program whose CRC function you move into hardware, compare and move back.

In detail:

- **The crc-zynq example (#9246, step 5):** the PS's program prints the CRC-32 of a text on the USB serial port; its function
  `crc_byte` can be moved into the PL and back, and the terminal shows the same line. The user guide goes through it step by
  step.
