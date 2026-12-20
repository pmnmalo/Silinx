In detail:

- **The simulator's own C functions (#9140, `sv-dpi-builtin.js`):** an imported function named as one of Accellera
  UVM's C functions runs Silinx's, with no C file: `uvm_dpi_get_next_arg_c` (the simulator's option `plusargs`, each
  with its `+`), `uvm_dpi_get_tool_name_c` and `uvm_dpi_get_tool_version_c` (the new option `toolVersion`),
  `uvm_re_compexecfree`, `uvm_re_buffer` and `uvm_re_deglobbed` (POSIX's extended regular expressions on JavaScript's).
  A package may hold `import "DPI-C"`; a `chandle` is an import's argument or result type (refused at a call to the
  project's C); a built-in class (`chandle`, `mailbox`…) is a type among a class's parameters, `C #(string, chandle)`;
  `simulate()` takes `plusargs`. Tests: sv-dpi-builtin, lang-verilog-sv-dpi, lang-verilog-sv-class, uvm-lib.
- **A case on a string (#9155):** its items compared by their text (`caseHit`). Tests: lang-verilog-sv-string.
- **return '{…} (#9157):** a return's assignment pattern, or a queue's `{…}`, bound with the function's type. Tests:
  lang-verilog-sv-pattern.
