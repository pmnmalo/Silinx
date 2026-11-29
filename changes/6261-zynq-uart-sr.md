In detail:

- **The Zynq PS model's UART status read in constant time (#6261):** each read of its SR, and each byte written to its
  FIFO, scanned every byte the program had sent, so a program printing while it polls SR (the uart-zynq example's) ran
  slower and slower (20 ms of the board: 13 s). The bytes go out one after another, so the ones still waiting are the
  last few and the line is busy while the last one is: both read from the end. `test/zynq-ps-sim.test.js`: the bytes back
  to back, the FIFO's 64 kept, the run's time linear.
