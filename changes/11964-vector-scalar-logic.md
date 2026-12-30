In short:

- **VHDL-2008, a wrong circuit corrected**: `v and en`, a vector masked by a single `std_logic`, masks every bit of it. It masked the last bit and
  made the others '0', with no message; `or`, `xor`, `nand`, `nor` and `xnor` were wrong the same way.

In detail:

- **VHDL-2008: a logical operator of a vector and a single value (#11964)** takes each element of the vector with it, in the simulation and in the
  synthesis, for `std_logic_vector`, `unsigned`, `signed` and `bit_vector`, on either side.
