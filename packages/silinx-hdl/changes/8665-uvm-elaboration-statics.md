In detail:

- **Accellera's UVM library, part 3b (#8665):** a class's static property initialized by a call (`static bit done =
  register();`, UVM's factory registration) is worked out before time 0, once the classes it reads are declared, for
  each specialization used (not the one a parameterized class's defaults make to be checked); `p::x` and `p::t` inside
  package `p` itself; `T::f()` through a type parameter or a typedef; an extern method's body automatic; a library's
  parameterized classes not checked in their defaults' specialization, its non-integral random properties refused
  where `randomize()` is called; the read/write analysis walks each function and task once (UVM's call graph made it
  never end). Tests: lang-verilog-sv-uvm-3b.
- **test/uvm-lib.test.js (#9053):** Accellera's UVM library compiles with no error since #8665 part 2k: its test
  asserted one was left.
