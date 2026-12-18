In detail:

- **SystemVerilog's method of a call's result and a specialization's static members (#8665 part 2f, for Accellera's
  UVM):** `f().g()` as a value and as a statement (UVM's `` `uvm_error `` and `` `uvm_info `` expand to one); `C #(T)::m`
  and `C #(T)::f(…)` in an expression and as a statement; a `` `define ``'s parameter default with parentheses of its
  own, read to the list's closing one (`` `uvm_report_begin ``'s `RO=uvm_get_report_object()`). Tests:
  lang-verilog-sv-class, verilog-lexer-macros, verilog-parser-parts.
