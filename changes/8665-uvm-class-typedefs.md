In detail:

- **SystemVerilog's typedefs in classes (#8665 part 2e, for Accellera's UVM):** a class's types (`C::t` outside it),
  `C #(…)` inside a parameterized class `C`, a static member through a typedef of a specialization (`sp::get()`); `++i`
  and `--i` as a loop's step, as `i++` and `i--` are. Tests: lang-verilog-sv-class, lang-verilog-sv-incdec.
