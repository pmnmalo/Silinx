In short:

- A Zynq board alone on its project's bench is now built with its register map and its EMIO lines, as it is beside a
  terminal or another device. Before, Implement built the module without them and said nothing.

In detail:

- **A Zynq device alone on its bench (#9683):** its Implement builds the top Silinx writes (the PS, its register map's
  registers, its EMIO lines, the module) with the Silinx toolchain, on the local server and in the browser edition;
  Check Circuit says its PS's problems; Program, the reports and the timing read the new bitstream, `<module>_zynq.bit`. A project
  that chose AMD Vivado is built by the Silinx toolchain when its device has a register map or EMIO lines, and its Toolchain list
  is locked. The MCP server's `simulate` runs the bench of a device alone too (`top`: `bench.circ.json`).
- Silinx HLS no longer reads the PS's program of a Zynq device whose other files are at its folder's root (`zybo/ps/main.c`
  beside `zybo/counter.vhd`): Check Syntax and Implement warned of it.
