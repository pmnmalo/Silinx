In short:

- **A bare LCMXO3-4300 CABGA400:** an FPGA example made on it with no board gets every port of its bench wired to the
  chip, its clock on a primary clock pin.

In detail:

- **The LCMXO3-4300's CABGA400 pins known (part of #8212):** Project Trellis has no such package, so Silinx knew none of
  its pins. `scripts/gen-package-io-trellis.mjs` now reads it from Lattice's public pinout file ("MachXO3-4300 Pinout
  400 Ball", checked by its SHA-256) the way it reads Trellis's packages. That gives 336 pins, the datasheet's 335 and
  one, as Trellis gives every MachXO package, with the configuration pins last and the PCLKT clocks. It gives the
  LCMXO3L-4300C's and the LCMXO3LF-4300C's BG400. The reader is checked against Trellis on the LCMXO3-6900's pinout
  file: all 5 of its packages give the same pins.
- **Tests:**
  - package-pins: every MachXO package known, the CABGA400's pins and clocks, the pinout reader;
  - examples-bare-chips: every example on a bare LCMXO3L-4300C BG400;
  - check-pins: the new pinned source.
