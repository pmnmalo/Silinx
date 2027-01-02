In short:

- VHDL-2008: with `numeric_std_unsigned`, `=` and `/=` of two `std_logic_vector`s of different lengths compare their numbers.

In detail:

- **VHDL-2008's `numeric_std_unsigned` (#12267)** was not known as a package that reads a `std_logic_vector` as a number: `"10" = "0010"` was false, in the simulation and in the
  circuit, with no message. It is true, as the language says, and `minimum` and `maximum` of two lengths give the right value. With `std_logic_unsigned` or
  `std_logic_signed` too, two `bit_vector`s of different lengths are no longer compared as numbers by `=` and `/=`: they are never equal.
