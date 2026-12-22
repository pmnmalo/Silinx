In short:

- **gpio-zynq**, a new example: a Zybo Z7's C program reads a switch and lights an LED through the FPGA.

In detail:

- **The gpio-zynq example (#9245):** LD0 follows SW0, by the PS's program over two EMIO lines; the logic's own module blinks LD3. The
  user guide says how a program uses the lines; the specification, why there is no AXI GPIO.
