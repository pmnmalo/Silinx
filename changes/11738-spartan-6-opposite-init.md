In short:

- **On the Spartan-6, an `FDP` or `FDS` instance with `INIT` 0 starts at 0**, and an `FDC` or `FDR` with `INIT` 1 at 1. They
  started at the value of their set or reset, without a word. An `FD`, `FDE`, `LD` or `LDE` with `INIT` 1 starts at 1 too: it
  started at 0.

In detail:

- **A flip-flop or latch instance whose `INIT` is the opposite of its set or reset, on the Spartan-6 (#11738):** the device has
  one setting for both, so the instance is made as the synthesis makes a register of the source, and as ISE does. With a
  synchronous set or reset it is a flip-flop that starts at `INIT` and the set or the reset in its data's logic. With an
  asynchronous one it is two flip-flops (or latches) and a latch, with a warning that names the instance. One with neither (`FD`,
  `FDE`, `LD`, `LDE`) and `INIT` 1 is one flip-flop or latch that starts at 1, with no warning.
