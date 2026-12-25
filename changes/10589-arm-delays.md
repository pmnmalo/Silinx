In short:

- A Zynq program simulated as its compiled ARM code costs about four times less while it waits in a delay loop.

In detail:

- **The compiled ARM program's delays are passed (part of #10589).** A loop that only adds the same to its registers and to words of
  the program's memory at each turn, as `for (volatile int i = 0; i < n; i++) { }`, is no longer run turn by turn: the engine works out how
  many turns go the same way, adds what they add and runs the last one. The registers, the memory, the flags and the time are those of
  every turn run. Over 0.17 s simulated the engine's work goes from about 3.4 s to 0.8 s for uart-zynq and from 3.6 s to 1.1 s for
  regs-zynq, with the same results. A loop in the Thumb state, or one that does more than count, is run whole, as with a debugger.
