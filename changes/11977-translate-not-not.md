In detail:

- **VHDL to Verilog: a `not` of a `not` is written `!(!(a == b))` (#11977)**, and a reduction of a `not` `&(~a)`: a unary operator's operand in
  brackets, as IEEE 1364-2005 has it. `!!(a == b)` stops Icarus Verilog. Test: translate-not-not.
