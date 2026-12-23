In short:

- **The Clocking Wizard on the DE1-SoC and the DE0-CV:** a module with a Cyclone V PLL, as on the DE10-Nano, which the Silinx
  toolchain builds.

In detail:

- **A Cyclone V PLL on the DE1-SoC's 5CSEMA5 and the DE0-CV's 5CEBA4 (#9219):** `@silinx/nextpnr-mistral` 0.4.0 programs an
  `altera_pll` on them, their settings compared with those of bitstreams Quartus Prime made; the Clocking Wizard and the MCP's
  `clock_manager` make it. Of a PLL's outputs the Silinx toolchain routes eight from each clock of the DE0-CV, eight from the
  DE1-SoC's `clock2_50` and `clock3_50`, four from its `clk` and `clock4_50`, each measured; the wizard says which clock to connect.
  The tests read the PLL's bits back from the three boards' `.rbf`. Not yet run on a board.
