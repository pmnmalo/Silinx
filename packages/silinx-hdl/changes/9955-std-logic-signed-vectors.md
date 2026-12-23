In detail:

- **The type of VHDL vectors made of others (#9955):** a concatenation, a slice with bounds not constant, `not`, `-` and the
  bitwise operators keep the type of their `std_logic_vector`s or `bit_vector`s, by which `std_logic_signed`'s operators
  read them as signed, std_logic_1164's `=` is false at different lengths and an overloaded subprogram is chosen. `abs` of a
  `std_logic_vector` with `std_logic_signed` is the signed one's.
