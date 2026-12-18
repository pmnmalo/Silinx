In detail:

- **SystemVerilog's `ref` arguments, `chandle` and end labels (#8665 part 2d, for Accellera's UVM):** a `ref` argument
  (an `inout`'s, copied in and back) and a `const ref` one (an `input`'s); `chandle`, a handle C gives (null until then,
  no methods, no `new`); an end keyword's label (`endfunction : f`, `endtask`, `endclass`, `endpackage`, `endmodule`,
  `endprogram`) read and checked against the name it ends. Tests: lang-verilog-sv-class.
