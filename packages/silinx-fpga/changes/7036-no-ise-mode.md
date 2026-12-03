In detail:

- **No "ISE mode" advised (#7036):** Xilinx ISE's XST is no toolchain of the Silinx IDE's since its #6940, so the
  messages no longer send the user to an ISE mode: `ISE_HINT` (its name kept, the API's) is "The Silinx toolchain does
  not support this yet."; the Spartan-6's status of a part or a package it has not (src/fpga/s6/devices.js) says "not
  the …"; the power report's estimate says to measure the board for a figure to rely on (src/power.js). Tests:
  nextpnr-engine, s6-devices, power, flow-ide.
