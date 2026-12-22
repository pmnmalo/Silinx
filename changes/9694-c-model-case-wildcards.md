In short:

- **View C Model:** the wildcards of a Verilog `casez` or `casex` and of VHDL-2008's `case?` and `?=` are wildcards in the
  C too.

In detail:

- **The C model's `casez`, `casex` and `case?` (#9694):** their wildcards were read as ones or zeros, with no message
  (`3'b1??` as `== 0x7`). The C now takes the branch the simulator takes: `?` and `z` match any value in `casez`, `x` too in
  `casex`, in the items and in the expression, the first item that matches first; an item with an x or a z that is no
  wildcard matches nothing, a plain `case`'s too. The MCP's `related_view` gives the same C.
- **The C model's comparisons with an x, a z or a `-` (#9694):** VHDL's `?=`, `?/=` and `std_match` take a constant's `-` as
  a wildcard; Verilog's `===` and `!==`, and VHDL's `=` and `/=`, find no value equal to one. What is known only at run time
  is refused, with its line. Tests: `test/hdl-c.test.js`, the C compiled and compared with the simulator on every value.
