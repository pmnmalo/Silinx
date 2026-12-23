In short:

- **VHDL with `std_logic_arith`: `conv_unsigned` and `conv_signed` to a longer size** gave a wrong value for an `unsigned` or a
  `std_logic` whose left bit is 1, in simulation and on the board: `conv_unsigned(a, 6)` of `"1001"` is now `"001001"`, not
  `"111001"`. Every release up to 16.0.3 has the fault.

In detail:

- **`std_logic_arith`'s conversions (#10049):** `conv_unsigned` and `conv_signed` extend an `unsigned` and a `std_logic` with zeros
  and a `signed` with its sign, by the text of Synopsys's package. The result of `sxt` is a `std_logic_vector`: `g = sxt(e, 6)` was
  false for a negative `e`. With `std_logic_signed`, the results of `ext` and `conv_std_logic_vector` are read as signed numbers, as
  any `std_logic_vector`.
