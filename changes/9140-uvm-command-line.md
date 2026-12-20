In short:

- A UVM test bench takes all of UVM's command-line options as plusargs (`+UVM_VERBOSITY`, `+UVM_TIMEOUT`,
  `+uvm_set_config_int`…), and UVM no longer warns that it runs without its C.

In detail:

- **UVM's command line and regular expressions (#9140):** the simulator gives UVM's C functions for its command line
  (the run's plusargs, Silinx's name and version) and its regular expressions itself, so the library is compiled with
  only its HDL access left out (`UVM_HDL_NO_DPI` instead of `UVM_NO_DPI`). Every option of UVM's command line runs as on
  any simulator, with UVM's own lines: `+UVM_TESTNAME`, `+UVM_VERBOSITY`, `+UVM_TIMEOUT`, `+UVM_MAX_QUIT_COUNT`,
  `+uvm_set_verbosity`, `+uvm_set_severity`, `+uvm_set_action`, `+uvm_set_config_int`, `+uvm_set_type_override`,
  `+UVM_DUMP_CMDLINE_ARGS`…; UVM checks its components' names. A UVM run's warnings `NO_DPI_USED` and `NO_VISIT_CHECK`
  are gone, and its notes `NO_DPI_TSTNAME` and `UVM/COMP/NAMECHECK`. Tests: uvm-lib, mcp-uvm, sv-dpi-builtin.
- **A case on a string (#9155):** its items are compared by their text; before, the first item ran whatever the string.
  Tests: lang-verilog-sv-string.
- **return '{…} (#9157):** an assignment pattern returned by a function, or a queue's `{…}`, takes the function's
  type; before, it was refused. Tests: lang-verilog-sv-pattern.
