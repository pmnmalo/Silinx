In detail:

- **The Verilog lexer's `tokenize` under 300 lines with room (#8888):** reading a macro use's arguments and parsing a
  `` `define ``'s text move out of it, as they were, into `macroArgs` and `defineOf`; the same tokens on every Verilog
  file of the repository and on Accellera's UVM (its 170 files and the whole `uvm_pkg` expanded). Tests:
  verilog-lexer-macros.
