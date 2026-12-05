In detail:

- **A device's own chip on the bench is an FPGA node (#7204, part of #7189):** the chip of an FPGA with no board (#6840) holds
  its node settings on its part as a board does (its top module, constraints file, language: its Properties and
  `edit_circuit`'s `set`, refused before); in a multi-device bench its node is said not run yet (its pins are not simulated),
  a warning rather than the error of an FPGA node with no board. Portuguese. Tests: chip-node, UI chip-node.
