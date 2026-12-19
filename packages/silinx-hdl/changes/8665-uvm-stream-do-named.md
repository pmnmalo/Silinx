In detail:

- **SystemVerilog's streaming concatenations, do … while and arguments by name (#8665 part 2h, for Accellera's UVM):**
  `{>> {…}}` and `{<< s {…}}` (`s` bits or a type's, `byte`) as a value and as a target, over vectors, strings,
  queues and dynamic arrays; `do s while (c);`; `f(.b(5), .a(1))` and `.b()` (its default) to functions, tasks, methods
  and `new`, with errors for a name given twice or a positional argument after a named one. A derived class sees its
  own type parameters and the names of the scope it is declared in (before, only its base's scope). Tests:
  lang-verilog-sv-stream, lang-verilog-sv-do-named, lang-verilog-sv-class.
