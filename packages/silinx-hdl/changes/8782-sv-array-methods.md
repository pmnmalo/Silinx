In detail:

- **SystemVerilog's array methods (#8782):** the Verilog parser reads `with (…)` after a method (and `.and`, `.or`,
  `.xor` as method names); src/sv-queue.js binds the locators, reductions and ordering methods, their iterator in a scope
  of its own, and evaluates them; a method without arguments may be called without parentheses.
