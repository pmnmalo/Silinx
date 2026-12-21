In short:

- A Verilog module with `>>`, `>>>`, `/` or `%` on signed values, or on the result of another operator, shown or
  converted as VHDL now gives the Verilog's values.

In detail:

- Verilog translated to VHDL: an operator's operands are read at the width and with the sign of the whole expression, as
  Verilog does (#9334): `>>` of a signed value shifts zeros in, `>>>` of an unsigned one too, `%` of signed values is `rem`,
  the result of a bitwise operation on signed values is signed (`(x | y) / 3`), a signed operand beside an unsigned one
  is unsigned, and the bits above an operand are kept where the operator brings them down (`(x + y) / 2`, `~x / 3`,
  `x / 300`, `x << 2` given to a wider vector).
