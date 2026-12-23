In short:

- **A VHDL source shown in Verilog** has the right values with `std_logic_signed` and `std_logic_arith`: a signed
  comparison, product or `conv_integer`, and an `unsigned` beside a `signed`, were written as if unsigned, or a bit short.
  Two functions of one name are told apart, and `conv_unsigned`, `conv_signed`, `ext` and `sxt` are translated.

In detail:

- **VHDL translated to Verilog by the declaration each operator and call is (#9992, #9759, step 2):** the translator asks
  the type pass (`core/translate-vhdl-types.js`) which operator or function VHDL chooses, and gives its operands their
  sign and length: `std_logic_signed`'s `std_logic_vector`s signed, `std_logic_arith`'s `unsigned` one bit longer beside
  a `signed`, its `std_logic` 0 or 1. Functions of one name are written `f`, `f_2`…; `conv_unsigned`, `conv_signed`,
  `ext` and `sxt` are written; `resize(u, W + 1) + K`, of a generic's width, is no longer refused.
- **Refused with a message, where the Verilog could be wrong (#9992):** a call that may be of two functions, an operator
  the design declares itself, and an operation whose types are not known in a source of `std_logic_signed` or
  `std_logic_arith`.
