In detail:

- **The test rig reads the logic analyzer (#1830):** `scripts/rig.mjs` builds `vga-fpga` and `stopwatch-fpga` for a Basys2 or a
  Nexys2 with a capture, reads it on the board and compares its samples with the simulation of the same design. The dry run
  has simulated FPGA boards whose captures are right, wrong or never triggered. Tried on simulated boards only, no real one
  yet.
