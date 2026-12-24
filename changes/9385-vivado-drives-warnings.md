In detail:

- **The drives' Vivado test expects Vivado's warning on its design (#9385):** the design is buffers alone, which Vivado's
  synthesis says (Synth 8-3330, an empty top module); the warnings and the DRC's findings are compared together, so that one
  does not hide the other. The first scheduled run read every drive as expected: LVCMOS33 at 4, 8, 12 and 16 mA, LVTTL at 4,
  8, 12, 16 and 24, and both with none asked.
