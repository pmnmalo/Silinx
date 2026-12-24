In detail:

- **VHDL: a subtype of an enumeration, of boolean or of character keeps its range (#10472)**: with `subtype late is colour range green to blue`, a signal with no initial
  value starts at `green`, `late'left` is `green`, `for c in late loop` goes from `green` to `blue`, and an array indexed by `late` has 3 elements. The whole enumeration's
  bounds were taken, with no message, in the simulation and in the synthesis.
