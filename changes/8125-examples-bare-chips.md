In detail:

- **Every example on a bare chip of each family, tested (#8125):** `test/examples-bare-chips.test.js` makes each example
  with no board on a chip of each FPGA family that has one (the MCP's new_project_from_example, board none: Spartan-3E,
  Spartan-3, Spartan-6, iCE40, ECP5, Gowin, MachXO2, MAX 10, Cyclone IV and V) and asserts every part on its top's ports
  wired to the chip, Check Bench with no error nor warning, the same sources on every chip and its test bench passing on
  the bare XC6SLX4; on a package whose pins Silinx knows not (the XC3S250E PQ208) none wired, New Project's line saying
  so, and Check Bench's warnings each input's. The XC7A35T CPG236 (#8123) and the GateMate FBGA324 (#8124) wait on their
  issues.
