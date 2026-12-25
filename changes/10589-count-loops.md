In short:

- A Zynq's program that waits in a delay loop, `for (volatile uint32_t i = 0; i < 20000000u; i++) { }`, runs much faster in Try it and in a
  bench's simulation.

In detail:

- **A Zynq program's delay that only counts is passed (part of #10589).** The PS's default engine, the C interpreter, ran each turn of a
  `for` or a `while` whose body, step and condition do nothing but count one variable. It now works out how many turns nobody would
  notice and passes them at once (`core/c-interp-count.js`), leaving the variable and the time as those turns would. It stops short of
  the scheduler's next window, and never passes the first turn, the last condition or the count's wrap. The engine's own work for
  0.17 s simulated goes from about 9 s to 0.6 s for uart-zynq and regs-zynq, with the same results. The C simulation of Silinx HLS
  runs every turn, as before.
