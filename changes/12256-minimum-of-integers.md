In short:

- VHDL-2008: `minimum(4, 3)` of two integers is no error any more when `numeric_std` is used.

In detail:

- **VHDL-2008's `minimum` and `maximum` of two values of one type are taken beside `numeric_std`'s (#12256)**: Check Syntax said that `minimum(4, 3)` needs an
  unsigned. The language declares them with every scalar type and every array of one: integers, a design's own enumeration, `real`, `time`,
  `std_logic_vector`. The same with `numeric_bit` and `numeric_std_unsigned`. A wrong argument is said as before.
