In short:

- **A bare FPGA beside another device:** on a bench that holds an FPGA's own chip and other devices, every device can again
  be given its top module, its pins and its firmware.

In detail:

- **A bare FPGA on a bench of several devices (#11297):** writing any device's setting on such a bench was refused with
  "its board (none) has no part to place on the bench", so Set as Top Module, I/O Pin Planning's file and the firmware's
  Build failed for every device there, in the interface and in the MCP server. The chip's part is now found by its chip. Its own
  build beside other devices is refused as before, with its reason.
