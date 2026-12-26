In short:

- **VHDL simulation: unknown bits in `numeric_std`'s `unsigned` or `signed`** are compared as that package says: with one, `=`, `<`, `<=`, `>` and `>=` are false, `/=` is true, and
  `to_integer` gives 0. **A test bench that passed may now fail:** two unknown values were taken as equal, so a check of an output with no value passed. Give the
  register that is never set a reset or an initial value.

In detail:

- **`numeric_std` and the unknown bits (#11109):** `x = x` was true and `x < n` was neither true nor false, so that neither branch of an `if … elsif` on it and on its `not` was taken; `to_integer`
  gave an integer that was no number, and a memory read there an unknown word: its element 0 now. `std_logic_vector`'s own `=` is as it was.
- **`std_logic_arith`'s `unsigned` and `signed`, and the vectors of `std_logic_unsigned` and `std_logic_signed`,** keep their own rule: two operands with an unknown bit are equal, and one is not equal to
  a known one. Their orders are now always true or false, as GHDL's, and `conv_integer` takes an unknown bit as a 0.
- **The micro80 example's program sets its count of ticks with `MVI A,0`**, no longer `XRA A`, which leaves an unknown A unknown in the simulation: its LEDs were unknown, and its test
  bench compared them with themselves. On the board it does the same.
