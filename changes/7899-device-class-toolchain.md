In detail:

- **The families' toolchain in the classes' registry (#7899, its fifth part):** the Silinx toolchain's back end of each
  FPGA family is in its row of `core/device-classes.js`; `core/tool-descriptors.js` chooses a device's tool by it. No
  change in what Silinx does.
