In detail:

- **SystemVerilog's assignment patterns, `'{…}` (#8665 part 2c, for Accellera's UVM):** a queue's or a dynamic array's
  elements, an associative array's entries and its `default:` value for a key it has not, a packed struct's fields (in
  order or by name) and a fixed array's elements (in order, or by index with `default:`), typed by what they are
  assigned to; their errors (the count, keys and positions mixed, a field the struct has not, two defaults, a target of
  no such type). Tests: lang-verilog-sv-pattern.
