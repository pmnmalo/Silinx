In detail:

- **The designs corpus's itc99-b15 re-recorded (#6963):** since #6682 (df1dfe37c), the open synthesis picked another
  netlist for itc99-b15, iwls05-usb-phy and spi-fpga-slave (the Nightly of 2026-12-02 failed on their size). With the
  wide functions' rule of 493053b9e, usb-phy and spi-fpga-slave are back to their recorded figures; itc99-b15 is
  1245 slices, 2479 LUTs (1260 and 2508 before) and 21.906 ns (19.747 before), recorded in
  `test/designs-corpus/expected.json` and the README's table.
