In short:

- SystemVerilog randomization's soft constraints, `rand_mode` and `constraint_mode`, `pre_randomize` / `post_randomize`, and `std::randomize`.

In detail:

- **SystemVerilog randomization, its third part (#8821, phase 4 of #8664):**
  - A `soft` constraint is met when it can be: a later one wins over an earlier one, and a `with` block's over the class's.
  - `h.x.rand_mode(0)` keeps a property as it is, `h.c.constraint_mode(0)` leaves a block out, and `h.x.rand_mode()` says which. Both work for the whole object, and inside a method for its own object.
  - A class's `pre_randomize()` and `post_randomize()` run around each `randomize()`. A failed one skips `post_randomize()`.
  - `std::randomize(v, …) with { … }` gives a test bench's variables new values.
