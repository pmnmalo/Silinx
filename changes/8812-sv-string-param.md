In detail:

- **A SystemVerilog `string` function returned "" for a value that came in through a `string` parameter (#8812):** a
  string literal given for a `string` parameter is now converted to its text, and so is a `string` function's return
  value, as an assignment to a string is.
