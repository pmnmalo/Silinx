In short:

- A Zynq program that reads a pin of the PL or one of its registers in a loop simulates about 15 times faster.

In detail:

- **A Zynq program's reads of an input are asked once a window (part of #10589).** The PS's default engine, the C interpreter in its
  Worker, stopped and waited for the bench at every read of an EMIO line or of a register of the PS–PL map. An input's line and an
  `ro` register change only between two of the scheduler's windows, so their value is now kept for the rest of the window; a line both
  ways, an `rw` register and the function in the PL are still asked for each time. gpio-zynq's 20 ms simulated go from about 23 s
  of work to 1.4 s, with the same results.
