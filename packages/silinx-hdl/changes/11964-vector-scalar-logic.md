In short:

- **A wrong circuit corrected, in VHDL-2008**: `v and en`, a vector and a single `std_logic`, takes each bit of the vector with `en`. Only the last
  bit was, and the others were taken with '0', in the simulation and in the circuit, with no message.

In detail:

- **`and`, `or`, `xor`, `nand`, `nor` and `xnor` of a vector and a single value (#11964)**, on either side, of a `std_logic_vector`, an `unsigned`, a
  `signed` or a `bit_vector`: the single value is repeated to the vector's length (IEEE 1076-2008, 9.2.2), a slice of run-time bounds' too.
