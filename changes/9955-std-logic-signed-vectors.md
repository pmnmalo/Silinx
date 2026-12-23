In short:

- **VHDL with `std_logic_signed`:** `(a & b) < 0`, `(not a) < 0`, `(a and b) < 0`, `abs a` and a slice with moving bounds were
  read as unsigned, in simulation and on the board. Silinx 16.0.0 has the fault.

In detail:

- **`std_logic_signed` on vectors made of others (#9955):** a concatenation, a slice whose bounds are signals, `not`, `-`,
  `and`, `or`, `xor`… of `std_logic_vector`s are `std_logic_vector`s, which its operators read as signed; `abs` is the
  signed one's.
- **`=` between vectors of different lengths (#9955):** without `std_logic_signed` or `std_logic_unsigned`, `(a & b) = "1000"`
  or `(a and b) = "1000"` of another length is false, as for a signal: it was extended with zeros.
