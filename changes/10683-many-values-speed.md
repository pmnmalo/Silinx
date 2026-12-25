In short:

- **Try it of a large design on an FPGA board** runs faster in the page: micro80 on the Nexys2 at 0.43 of real time (0.28 before).

In detail:

- Try it of a design of many values: the compiled engine's code runs in calls of 400 clock cycles, not 10,000, when the design
  has more than 160 values (pong, micro80, lock and clock among the examples), too short for Chrome to replace the code while it
  runs and refuse it for its stack frame; the code is compiled for its next call instead, with all its values in registers
  (#10683). The results are the same. In the page, on a Mac: micro80 at 0.35 to 0.45 of real time (0.26 to 0.29 before); pong,
  lock, clock, stopwatch, blinky and vga at real time as before, pong with less to spare.
