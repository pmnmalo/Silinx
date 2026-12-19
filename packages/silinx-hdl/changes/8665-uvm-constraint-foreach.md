In detail:

- **SystemVerilog for Accellera's UVM (#8665 part 2k):** `foreach (q[i]) { … }` in a constraint, over a queue or a
  dynamic array of the object's or the caller's, its items made for each element at each `randomize()`; a constraint
  block reads any expression of its object's that is not random (`lim[0]`, `used[i].hi`), which failed with "'this' is
  not declared"; `unique { a, b };` refused with its own message and no parse errors after it. Tests:
  lang-verilog-sv-rand.
