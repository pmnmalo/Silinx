In detail:

- **The Zynq PL top built by Vivado (#5985):** `scripts/zynq-pl-vivado.mjs` builds the PL top Silinx writes (the PS7, its
  M_AXI_GP0 bridged to the register map's AXI4-Lite slave, the module; #4688 part 2) with AMD Vivado 2025.2 on the ISE
  runner's machine. It builds regs-zynq's node on the Zybo Z7-20 and the Arty Z7-20, its top and its map's slave in VHDL
  and in Verilog with the PS7's fixed IO through BIBUFs, and once with no fixed IO (the Silinx toolchain's top). Each goes
  through the application's Vivado flow, with FCLK0 constrained as Vivado's processing_system7 wrapper does (20 ns on
  the PS7's `FCLKCLK[0]`); it prints Vivado's warnings, utilisation, timing and DRC (`--dry`: the builds written, Vivado
  not run). Measured: all five synthesized, placed and routed, with no DRC error and a bitstream. FCLK0's 20 ns is met
  (137–151 MHz), with 61–62 LUTs and 165 registers. The PS7's names and widths elaborate, its unconnected inputs need no
  tie-off, and the fixed IO place with no constraints (the BIBUFs not needed: the top without them builds the same).
  VHDL gives no warning; Verilog gives Synth 8-7071 and 8-7023 on the PS7's unconnected ports (#6044). The script reads
  the ISE machine's ssh key and port from the configuration. Tests: zynq-pl-vivado (the builds, their sources elaborated
  with Silinx's stand-ins, the LEDs and FCLK0 constrained, the Vivado folder's run.tcl, run.sh).
