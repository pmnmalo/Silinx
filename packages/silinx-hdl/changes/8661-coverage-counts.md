In detail:

- **A simulation's code coverage (#8661):** src/sim-coverage.js, `simCoverage(sim)`: the statements run, the branches taken
  (each arm of an `if` chain and its else, the implicit one too; each item of a `case` and its others / default; the implicit
  one of a case whose choices leave values out, never in VHDL) and each
  port bit's rises and falls (between known values), per instance; interp.js's exec and the Simulator's signal changes
  tell it, a run with no collector counting nothing. The declarations' initial values are processes marked `init`.
