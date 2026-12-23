In detail:

- **Verilog translated to VHDL, `$signed(1 | e)` (#9871):** a bit whose expression is wider in Verilog, by an unsized number, gave VHDL
  that does not compile, an aggregate with `others` and no length; it is resized to that width.
