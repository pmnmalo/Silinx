In detail:

- **The Verilog preprocessor reads Accellera's UVM's macros (#8665 part 2a):** a `` `define `` continues past a `//`
  comment that ends in `\`; `` `__FILE__ `` and `` `__LINE__ `` (IEEE 1800-2017 22.13); a macro's argument keeps a string
  literal whole, its commas and parentheses included; `` `ifdef `` / `` `ifndef `` / `` `elsif `` read one identifier
  and leave the rest of the line, so `` `ifdef A x `else y `endif `` works on one line and in a macro's body. Tests:
  lang-verilog-diag.
