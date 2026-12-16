In detail:

- **Constrained-random values (#8689, the verification roadmap's phase 2):** core/rand.js (`rng`, a seeded xoshiro128**
  with streams of its own per name; `randomizer({ vars, constraints, seed })`), core/rand-parse.js (SystemVerilog's
  constraint syntax: relations, arithmetic, `inside`, `dist` with `:=` and `:/`, `->`, `if … else`, `solve … before`,
  sized numbers; errors with their line and column), core/rand-expr.js (the constraints' tree, unbounded integers) and
  core/rand-solve.js (the solver, with SystemVerilog's meaning: a group of variables of 2^20 combinations at most solved
  exactly, its solutions uniform or as their dist weights; a larger one searched, its relations solved for each variable
  in turn; randc's cycles; constraints that cannot be met named in the message, the fewest that conflict). For the
  test bench wizard's random stimulus and, later, SystemVerilog's `randomize()` (#8664).
