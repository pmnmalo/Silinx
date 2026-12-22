In short:

- The Silinx synthesis builds VHDL's rotations by a variable amount (`rotate_left(x, n)`, `rol`, `ror`) and the shifts of a
  `bit_vector`.
- `sll` and `srl` by a variable amount that is negative shift the other way in the synthesized circuit too, as in the
  simulation.

In detail:

- **VHDL's shifts and rotations by any amount in the synthesis (#9560, #9561):** rotations by a variable amount, shifts by a
  negative constant and those of a `bit_vector` were refused; a variable amount below 0 gave zeros in the circuit, with no
  message, where the simulation shifts the other way. Test: synth-shifts.
