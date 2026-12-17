In short:

- SystemVerilog classes' `static`, `local`, `protected` and `const` members, `extern` methods, `typedef class` and
  `new h` (a copy of an object).

In detail:

- **SystemVerilog class qualifiers (#8804, phase 2 of #8664, its third part):** static properties (`C::x`, one per run)
  and static methods (`C::f()`, through a handle too); local and protected members checked where they are used; const
  properties assigned by their declaration or their class's constructor; extern methods' bodies `function C::f(…)`
  after the class; `typedef class C;` for classes that refer to each other; `new h`, a shallow copy. A call `C::f(…);`
  as a statement; a function that uses a class's members is no longer folded to a constant when the design is
  elaborated.
