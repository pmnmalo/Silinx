In detail:

- **`dropIdleDrivers(design)` and `idleInouts(design)`** (`synth-idle-inouts.js`, #11647): the `inout` ports that a design only reads, which Yosys
  makes a constant when they are given `'Z'`. The first, before `resolveTristates` (which takes its `idle`), leaves out the drivers that are always Z;
  the second, after it, makes an input of a port that nothing drives, connects only the driven bits of a bus, and gives the others: `idle`, `[{ port, bit }]`.
- **`resolveTristates` (#11647)**: a concatenation of parts of a net drives those bits, not all of the net's; the copy of a module's `inout` that
  nothing drives inside is kept where its module reads it.
