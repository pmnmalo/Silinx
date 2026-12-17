In short:

- SystemVerilog test benches' randomization: a class's `rand` and `randc` properties, its constraint blocks, `randomize()` and `randomize() with { … }`.

In detail:

- **SystemVerilog randomization (#8821, phase 4 of #8664, its second part):**
  - A class's `rand` and `randc` properties take new values at each `randomize()`, within its constraint blocks: relations, arithmetic, `inside`, `dist`, `->`, `if … else`, `solve … before` and a constant bit.
  - A derived class's block replaces its base's of the same name.
  - `randomize() with { … }` adds constraints for one call, which read the caller's variables too.
  - `randomize()` and `srandom(seed)` work in a class's methods, and `void'(…)` drops a function's value.
  - The same run gives the same values. A failed `randomize()` returns 0, keeps the values and warns which constraints conflict.
  - `rand` and `constraint` outside a class are errors that say they belong in a class.
  - `foreach`, `unique` and `soft` in a constraint are errors for now.
