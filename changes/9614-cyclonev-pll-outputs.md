In short:

- The Clocking Wizard says how many outputs of a DE10-Nano's PLL the Silinx toolchain routes, and from which clock.

In detail:

- **The outputs of a Cyclone V PLL the Silinx toolchain routes (#9614):** four from the DE10-Nano's `clk` (PIN_V11) and
  `fpga_clk3_50` (PIN_E11), eight from `fpga_clk2_50` (PIN_Y13), of the nine Quartus Prime takes. The Clocking Wizard and the MCP's
  `clock_manager` say which clock to connect above four and refuse nine, when the project's toolchain is Silinx's; Place & Route
  stops before it starts when more are used than the reference's pin takes, naming the PLL, the pin and the number, where
  nextpnr-mistral said only "no FPLL left with clock buffers for its outputs".
