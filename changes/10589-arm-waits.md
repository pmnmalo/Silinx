In short:

- A Zynq program simulated as its compiled ARM code costs far less while it waits, for its UART or for a pin of the PL.

In detail:

- **The compiled ARM program's waits are passed (part of #10589).** With a device's PS program simulated as its compiled ARM code, a
  loop that leaves everything as it was is no longer run turn by turn: one turn is run and looked at, and those after it are passed
  up to the first clock at which what it read can change, never past the scheduler's window. gpio-zynq's program takes about 25 times
  less work, with the same results. A breakpoint, a step, or the program's variables or registers in the waves run every instruction,
  as before. A loop that counts, a delay, is still run whole.
