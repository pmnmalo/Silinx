In short:

- A `do … while` loop in a C simulation, and in a Zynq's program run by the interpreter, runs its right number of turns when its condition
  changes something.

In detail:

- **A `do … while`'s condition is evaluated once a turn (#10664).** The C interpreter evaluated it twice, at the turn's end and before
  the next one: `do { n++; } while (--k);` with k at 5 ran 3 times, not 5, with no message, and a register read in the condition was
  read twice. It reached the C simulation and the co-simulation of Silinx HLS, and a Zynq's PS program with the default engine,
  whose times change a little where it has such a loop (a turn takes fewer steps). The ARM engine and the PIC16's compiler were
  right: the same loops are now compared on the three.
