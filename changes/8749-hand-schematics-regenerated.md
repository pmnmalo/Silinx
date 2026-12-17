In detail:

- **The schematic corpus's hand-made schematics regenerated (#8749):** 11 files of `test/schematic-corpus/hand/` were
  no longer what `make-hand.mjs` writes, Beautify Sheet having changed since they were drawn, so a run of the script
  rewrote them in an agent's worktree. Nothing of the tests, scripts or workflows runs the script (no test imports it,
  related-tests and test-shard take only `*.test.js`, the test designs are copied from `test-designs/`): it was run by
  hand. The files are now regenerated as today's Beautify Sheet lays them out (the same nets, the wires drawn again),
  their load, check, simulation and synthesis as `expected.json` records, and the script's header says a run rewrites
  them.
