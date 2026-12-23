In short:

- **VHDL with `std_logic_signed`:** `(a & b) < 0`, `(not a) < 0`, `(a and b) < 0`, `abs a`, a slice with moving bounds and a
  function's result were read as unsigned, in simulation and on the board. Silinx 16.0.3 has the fault.
- **VHDL functions whose first argument is an integer:** the `std_logic_vector` such a function returns was read as
  signed: with `std_logic_unsigned`, `gate(1, c) > 7` was false for `c` = "10000". Silinx 16.0.3 has the fault.

In detail:

- **`std_logic_signed` on vectors made of others (#9955):** a concatenation, a slice whose bounds are signals, `not`, `-`,
  `and`, `or`, `xor`… of `std_logic_vector`s, and the result of a function that returns one, are `std_logic_vector`s, which
  its operators read as signed; `abs` is the signed one's.
- **`=` between vectors of different lengths (#9955):** without `std_logic_signed` or `std_logic_unsigned`, `(a & b) = "1000"`
  or `(a and b) = "1000"` of another length is false, as for a signal: it was extended with zeros. A vector made of a slice
  whose length is known at run time only (`'0' & c(k downto 0)`) is compared, and read, as before.
- **The sign of a function's result (#10516):** the type it declares gives it, not its first argument's.
