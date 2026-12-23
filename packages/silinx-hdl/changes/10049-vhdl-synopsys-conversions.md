In short:

- **VHDL: `conv_unsigned` and `conv_signed`** extend an `unsigned` and a `std_logic` with zeros; they repeated the left bit.

In detail:

- **`std_logic_arith`'s conversions (#10049):** `conv_unsigned` and `conv_signed` extend their argument by its type: a `signed` with
  its sign, an `unsigned` and a `std_logic` with zeros. `sxt`, `ext` and `conv_std_logic_vector` give a `std_logic_vector`: `sxt`'s
  result was signed, and `std_logic_signed` did not read the other two as signed.
