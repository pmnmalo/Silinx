In short:

- SystemVerilog: Accellera's UVM library runs a test, `run_test`, its phases, objections and `` `uvm_info `` in the
  console; `$sscanf`, a class's events and waits on its properties, a fork's own variables.

In detail:

- **Accellera's UVM library, part 3d (#8665):** the library is elaborated with no error and no warning, and a test runs
  to its report's summary and `$finish`. `$sscanf`; `$test$plusargs` and `$value$plusargs` (0: no plusargs given);
  `foreach` over an associative array's keys and its elements' indexes, through a path too, and over a string; a
  string repeated a count known as it runs; a class's events (`->h.e`, `@(h.e)`, `.triggered`, assigned); a package's
  class calling the overrides of a module's class; `$cast` into an associative array's element; `?:` between handles;
  a stream cast to an enumeration; `<=` to a variable in the NBA region; `%m` in a package's subprogram; no warning for
  a package's function writing a package's variable nor for `wait (0)`. Tests: lang-verilog-sv-uvm-3d, uvm-lib.
- **A package's class's virtual methods (#9056):** a call from the package's code runs the override of the module's
  class that extends it, not the base's.
- **An associative array as an argument (#9059):** passed by value or returned, it is copied; it was an internal error.
- **A struct with a string member (#9060):** its text is kept, and its pattern `'{"ab", 1}` no longer fails.
- **A wait on a class's property (#9061):** `wait (q.size() != 0)` on a class's queue, `@(h.n)`, and a static
  property wake when written; they waited for ever.
- **A fork's automatic variables (#9062):** each run of the fork has its own, initialized as it starts; in a loop every
  thread saw the last run's value.
- **An enumeration with no base type (#9063):** it is 2-state, 0 before any write; it was x.
