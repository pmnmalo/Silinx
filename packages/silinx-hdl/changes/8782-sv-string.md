In detail:

- **SystemVerilog's string (#8782):** the Verilog parser reads `string` as a data type (a name after it); the
  elaborator binds its comparison, concatenation, replication, indexing and methods (src/elab-call.js), the
  interpreter evaluates them (src/interp-format.js); an array element of a string is written and compared as text
  (interp.js's applyElem, the simulator's element write); synthesis refuses it.
