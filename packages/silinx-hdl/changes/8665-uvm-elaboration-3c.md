In short:

- SystemVerilog: `break` and `continue`, an enumeration's methods (`name()`, `next()`…), `$typename`, associative
  arrays keyed by a class's handle or a process, a class's own `localparam`, and property initializers that use the
  object's other properties and methods.

In detail:

- **Accellera's UVM library, part 3c (#8665):** a package's classes declared later by `typedef class`: its functions
  call their methods, a class extends one, one is a typedef of a specialization, its static initializers run at the
  package's end; an enumeration's methods (`first`, `last`, `num`, `name`, `next(N)`, `prev(N)`) and `$cast` to an
  enumeration; `break` and `continue`; associative arrays keyed by a class's handle or a process, a property's too
  (`h.succ[k] = 1`, `foreach (h.m[k])`); `$bits` and `$typename` of a type (`$bits(logic [5:0])`); a property's
  initializer reads the properties before it and calls methods, `this` the object being made; a class's `localparam`
  and `parameter`, `C::P`; a library's `$cast` between unrelated classes failing when it runs; a Verilog subprogram's
  body past 16 calls deep bound once its outermost caller's is, calls nesting at most 64 levels deep in Verilog
  (UVM's nest 51). Tests: lang-verilog-sv-uvm-3c, deep-calls, deep-if-chain.
- **A localparam string (#9052):** its value is text (`P.len()`, `%s`), not the literal's bits.
- **A function calling an impure one (#9055):** it is impure too, so its calls run each time instead of being worked out
  once at elaboration (a class's property written, a `$display` in the callee, were lost).
