In detail:

- **VHDL slices of bounds that are not constants (#10628, #10632):** `toVerilog` writes the bits of a target slice of a
  run-time length alone, and takes an ascending vector's slice from its right bound; no `width mismatch` warning where a
  length is known at run time only, but in a function (#10547).
