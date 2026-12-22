In detail:

- **VHDL's shifts and rotations by any amount in the synthesis (#9560):** `rol`, `ror`, `rotate_left` and `rotate_right`
  by a variable amount (modulo the width: its low bits when the width is a power of 2), the six operators by a negative
  constant, and those of a `bit_vector` (its `sla` / `sra` filled with its rightmost / leftmost bit) were refused.
- **A variable amount that is negative shifts the other way (#9561):** its bits were read as an unsigned number, so the
  netlist shifted everything out where the simulation shifts the other way, with no message. The logic for it is made
  only for an amount that can be below 0. Test: synth-shifts.
