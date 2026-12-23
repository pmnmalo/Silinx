In detail:

- **A simulated Zynq PS's pins and registers apart from what runs its program (part of #4690):** `core/bench-sim-zynq.js`'s `ZynqPsNode`
  keeps the C interpreter's Worker; its pins, its registers and its messages are a class of their own, `PsNode`, for another
  engine to use. Nothing changes in a run.
