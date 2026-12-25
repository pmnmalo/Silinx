In short:

- **VHDL slices between two signals:** `c(h downto l)`, `h` and `l` signals, variables or a function's parameters, was one
  bit, read or written, in the simulation and on the board, with no message. Silinx 16.0.3 has the fault.

In detail:

- **A slice whose bounds are two signals, variables or parameters (#10716):** it has its run-time length, where it was taken
  for one of a constant width, 1: the bounds were tried with the same value for both.
- **View C Model** models a `signed` slice whose length is known at run time only, which it refused.
