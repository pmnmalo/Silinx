In short:

- A Verilog module with a negative number after an operator (`x + -1`, `x * -3`, `x > -2`) shown or converted as VHDL is
  now valid VHDL with the same values.

In detail:

- Verilog translated to VHDL: a negated literal after an operator is written as VHDL allows it: `x + -1` as `x - 1`, the
  other operators' with the number at Verilog's width (`to_signed`, a bit string when it does not fit), for `+ - * /`,
  the bitwise operators and the comparisons, signed and unsigned (#9304).
- Verilog translated to VHDL: a signed product, or a wider signed value, given to a narrower vector is cut to its low bits,
  as Verilog does, no longer with the sign bit kept (#9333).
