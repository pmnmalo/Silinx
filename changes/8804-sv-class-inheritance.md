In short:

- SystemVerilog classes may extend one another: `extends`, `super`, `virtual` methods chosen by the object's class,
  `pure virtual` methods in a `virtual class`, and `$cast`.

In detail:

- **Inheritance of SystemVerilog's classes (#8804, phase 2 of #8664, its second part):** `extends B` and `extends
  B(args)`, `super.new(…)` and its implicit call, `super.x` and `super.m()`, a base's handle holding a derived object,
  `virtual` methods dispatched by the object's class, `virtual class` and `pure virtual` methods, `$cast` as a function
  and as a statement; every method of a class checked with its module, called or not; a call on an indexed handle
  (`q[i].m();`) as a statement.
