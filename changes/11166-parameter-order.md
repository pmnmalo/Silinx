In detail:

- **A Verilog `parameter` may use a `localparam`, a type or a function declared before it in the module (#11166),** in its value and in its range; it was refused as not declared. One declared after it is still an error.
