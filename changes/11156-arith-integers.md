In short:

- **`std_logic_arith`'s comparisons with an integer that does not fit the vector** are now what the hardware does, with a warning.

In detail:

- **A vector of `std_logic_arith`, `std_logic_unsigned` or `std_logic_signed` compared with an integer that does not fit it (#11156)** is compared as ISE's XST builds it, in the simulation and in the synthesis: the integer cut to the
  vector's width, one bit more beside an unsigned (4 bits: `u = 32` is `u = 0`, `s = 15` is `s = -1`). It was compared by its value. A constant that the vector cannot hold has a warning, with the value it is taken as.
- **An unsigned compared with a negative integer (#11152):** `u > -1` is true; the integer was taken as a large number.
- **An operand with an unknown bit, beside a wider vector or an integer (#11156):** the orders are GHDL's (`x <= "00001111"` is false for an unknown `x` of 4 bits).
- `numeric_std` compares by value, as before.
