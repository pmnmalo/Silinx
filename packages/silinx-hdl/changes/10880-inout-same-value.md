In detail:

- **An `inout` on a part of a signal in the simulation (#10880):** its copies run when a driver of the signal changes, not only when the resolved value
  does: a bus that passed from one driver to another at the same value read `z`.
