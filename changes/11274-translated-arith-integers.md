In short:

- **VHDL translated to Verilog**: `std_logic_arith`'s comparisons with an integer that does not fit the vector are the simulation's and the hardware's.

In detail:

- **A vector of `std_logic_arith`, `std_logic_unsigned` or `std_logic_signed` compared with an integer, translated to Verilog (#11274):** the integer is cut to the vector's width as the simulation and the synthesis cut it (#11156): `i < 19`
  of 3 bits is `i < 3`; the translation compared by its value. An unsigned compared with a negative integer (`u > -1`) is true, as in the VHDL. Constants, integers of a subtype, loops' variables and generics, and vectors of a generic's width.
  An integer whose subtype has a generic as its lower bound, compared with such a vector, is refused with its line: its sign is not known, and it was compared by its value.
