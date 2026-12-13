In short:

- **A schematic on the bench runs by its own Try it engine:** a schematic's chip on a bench or in a circuit is run
  by the engine of the schematic's Try it, not by its generated HDL file.

In detail:

- **A schematic's chip by Try it's engine (#8219's phase 2, the maintainer's D1):** `core/sch-chip.js` runs a
  schematic placed as a chip by `core/schlive.js` (the schematic elaborated in memory, its module symbols from the
  project's HDL and its drawings' HDL made in memory, its palette's flip-flops' primitives), its engine `sch` in
  `withDrawingModels`, in the interface's Try it and Check Circuit, the MCP server's and a multi-device bench's run.
  Proved equal to its HDL's live model on every schematic of the repository (the examples', the test designs', the
  schematic corpus': 29, the same outputs over 64 seeded random vectors, its clocks among them; the corpus' two
  wrong ones refused with their HDL's error). One that cannot run so is run by its HDL as before (phase 5 refuses it).
