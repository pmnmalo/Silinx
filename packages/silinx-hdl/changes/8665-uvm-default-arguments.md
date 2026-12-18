In detail:

- **SystemVerilog's default argument values (#8665 part 2b, for Accellera's UVM):** a function's, task's, constructor's
  or method's argument may have a default value, which a call that leaves the argument out or empty (`f(1, , "y")`)
  takes; an extern constructor's body, `function C::new(…)`, is read; an extern method's body in a package, after its
  class, is found. Tests: lang-verilog-sv-class.
