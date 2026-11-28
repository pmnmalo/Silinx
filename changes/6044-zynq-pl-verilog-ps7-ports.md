In detail:

- **The Zynq PL top in Verilog builds in Vivado with no warning (#6044):** Vivado 2025.2 gave 101 warnings (Synth 8-7071
  and 8-7023) on the PS7 ports the Verilog top left out. Now the top connects all 620, as Vivado's processing_system7
  wrapper does: the inputs it does not use are tied low, and the outputs and inouts it does not use go to wires of their
  own. The VHDL top is unchanged: its component declares only the ports it uses, and Vivado gave it no warning. The ports
  come from Yosys's cells_xtra.v, generated into `packages/silinx-hdl/src/unisim-ps7-ports.js` by
  `scripts/ps7-ports.mjs`, whose `--check` the tests run against the installed Yosys. Silinx's model of the PS7 declares
  every port too, its unused inputs low by default. The Silinx toolchain builds both tops as before: synthesized, placed
  and routed, with a bitstream and no warning. Tests: zynq-pl-top (the table, every port connected once, the Verilog
  top's ties and wires, the VHDL top's ports as before, the tops simulated), system-example-regs-zynq, zynq-pl-build,
  hdl-boundary.
