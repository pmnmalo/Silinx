In short:

- A UVM test bench can override the factory's classes, give `uvm_config_db` settings by wildcard, and print, clone,
  compare and copy its objects through the field macros.

In detail:

- **UVM's factory and field macros (#9087, #8665's part 4c):** the factory's overrides by type and by name, of a type
  and of an instance's path; `uvm_config_db`'s wildcards; the field macros' `print`, `sprint`, `clone`, `compare` and
  `copy` of integral, enum, string, queue, array, real and object fields and their flags; a class's own `do_print`,
  `do_compare`, `do_copy` and `convert2string`; the factory's `print()`. Tests: uvm-lib, lang-verilog-sv-uvm-4c.
- **`c ? a : b` between two structs with a string or a class member (#9100):** an internal error; the one chosen now.
- **A string literal for a byte argument of a call that is a statement (#9101):** it stayed a string (`%0d` printed
  `.`); it is the vector of its characters, as in a call that is an expression.
- **`c ? "literal" : s`, `s` a string (#9102):** an internal error; a string now.
- **`===` and `!==` between two unpacked arrays or queues (#9103):** refused; compared element by element now.
- **A keyword type as a class's type parameter (#9106):** `C #(real)`, `C #(logic [7:0])`, `C #(integer)` and
  `C #(time)` were syntax errors.
