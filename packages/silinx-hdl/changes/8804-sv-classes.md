In detail:

- **SystemVerilog's classes (#8804):** the Verilog parser reads `class … endclass` (in a module or before the modules)
  and `new(…)`; src/sv-class.js declares a class (its type `{ kind: 'class', cls, w: 0 }`), binds its properties
  (`{ k: 'svc', op: 'prop' }`, written in place in the object), its methods (functions whose first parameter is `this`),
  `new` and handle comparisons, and evaluates them; a handle's value is the object `{ cls, id, f }`, null's
  `values.js`'s `NULL_H`. It is re-exported by verilog/sv-interfaces.js and reached through sv-interfaces-lazy.js's
  `svClasses()`, so it loads with the interfaces' flattening (awaited by `loadInterfaces()`). Synthesis refuses its nodes.
