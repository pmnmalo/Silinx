In short:

- **The Clocking Wizard on the DE10-Nano:** a module with a Cyclone V PLL (`altera_pll`) for up to nine frequencies, the
  settings Quartus Prime would choose (integer or fractional-N), which the Silinx toolchain's place and route programs.

In detail:

- **The Clocking Wizard's Cyclone V PLL (#9219):** on the 5CSEBA6 (the DE10-Nano's part; the DE0-CV's and the DE1-SoC's
  not yet) the wizard writes an `altera_pll` with the parameters Quartus Prime's IP generator writes for a "General" PLL
  (VHDL `library altera_lnsim`, or Verilog), up to nine outputs from one VCO of 300 to 1600 MHz, each 0.586 to 550 MHz, no
  phase, no IBUFG. `core/pll-solver-intel.js` ports DeanoC's solver of Quartus Prime 17.0.2's settings (ISC; NOTICE,
  THIRD-PARTY-NOTICES), the one @silinx/nextpnr-mistral 0.2.0 programs: the frequencies each output gets are the ones the
  board makes, and those whose settings were not measured against Quartus are refused. `core/clocking-intel.js` plans and
  writes the module; the family profile's clock manager, the resources model's Cyclone V PLLs (six on the 5CSEBA6); the
  MCP's `clock_manager` makes it too, with the same refusals. Checked against the 218 PLLs Quartus compiled that the place
  and route's solver is checked against (`test/pll-solver-intel.test.js`), simulated in VHDL and Verilog, synthesized by the
  Silinx toolchain (`test/clocking-intel.test.js`), `test/mcp-intel.test.js` and the UI test.
