In detail:

- **The XC6SLX9's bitstream format and its device description (#7066's phase 1):** `fpga/s6/bitstream.js` has the
  Mimas V2's XC6SLX9: IDCODE 0x04001093, FLR 0x380, four rows of 18 columns (507 frames), 576 frames of block RAM.
  The writer writes night 0's two empty bitstreams byte-identical, with the CRC on and off. Its columns come from its
  grid by the rule that gives the XC6SLX16's and XC6SLX45's measured ones (`research/s6/columns6.mjs`).
  `devices/xc6slx9csg324-3.json.gz` is its device description, from ISE's device report. The Silinx toolchain does
  not implement the board yet. Tests: s6-bitstream, s6-device-desc, the standalone site's devices.
