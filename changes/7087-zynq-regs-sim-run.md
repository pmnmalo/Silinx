In detail:

- **The regs-zynq UI test's run 12 ms (#7087):** Simulate Bench's Run took the default 100 ms of the Simulation
  Properties, some 70 counts on the terminal, where the test reads two; set to 12 ms in the project, the case takes about
  a third of its time (100 s to 32 s on a quiet machine; 226 s under load before, against its 240 s wait).
