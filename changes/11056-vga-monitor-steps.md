In short:

- **The Board Emulator's VGA monitor draws straight edges** for a design whose pixels' clock is no whole division of the board's.

In detail:

- **The monitor's samples (#11056):** where a DCM's or a PLL's clock rises at different moments of the board's cycle (11/14 of it),
  the monitor looks at each step of the cycle, as for a faster clock (#10609); it saw some pixels up to a cycle late. A clock
  divided by a whole number is sampled once a cycle, as before. Tests: example-clock.
