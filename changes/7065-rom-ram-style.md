In short:

- **Synthesis: rom_style and ram_style honoured:** the Silinx toolchain builds a memory as its HDL's `rom_style` or
  `ram_style` asks ("block", "distributed", "logic"), as XST does, and warns when the device cannot.

In detail:

- **A memory's rom_style and ram_style read (#7065):** from a VHDL attribute specification on the signal (its value
  may be a generic) and from a Verilog attribute instance. They are written on the memory for Yosys's memory mapping,
  and a ROM's "distributed" means LUTs (XST's). A style the device cannot build is left out with a warning:
  distributed RAM on the iCE40 and the GW5A, a block RAM read with no clock.
- **micro80 asks for its microcode ROM in a block RAM (#7065):** light8080's ROM has `rom_style` "distributed" (LUTs),
  bigger and slower than a block RAM on every family (#7179); micro80's top passes the core's generic
  `UCODE_ROM_STYLE => "block"`, the core as it is: every toolchain builds it in a block RAM, ISE and Vivado too, which
  had it in LUTs.
