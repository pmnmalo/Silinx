In short:

- SystemVerilog test benches can use the array methods: `q.sum()`, `q.max()`, `q.find with (item > 3)`, `q.sort()`,
  `q.unique()` and the others.

In detail:

- **SystemVerilog's array methods (#8782, phase 1 of #8664):** the locators, reductions and ordering methods of IEEE
  1800 7.12, with `with (…)`, `item` (or a named iterator) and `item.index`, on queues, dynamic, fixed and associative
  arrays; methods called without parentheses. Simulated, read by Check Syntax and the MCP's `simulate`.
