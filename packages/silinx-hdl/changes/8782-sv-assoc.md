In detail:

- **SystemVerilog's associative arrays (#8782):** the Verilog parser reads `[*]` and `[type]` dimensions; src/sv-queue.js
  types them (`kind: 'assoc'`, a value a Map of the keys), binds `m[k]`, `m[k] = v`, their methods and `foreach` over the
  keys in order, and evaluates them; the simulator compares arrays' elements by sameDeep (a string element's change was
  missed); synthesis refuses them.
