In detail:

- **The Verilog parser counts a unary operator and the parenthesis after it as one level of nesting (#11198)**, as the VHDL parser does with `not (`.
