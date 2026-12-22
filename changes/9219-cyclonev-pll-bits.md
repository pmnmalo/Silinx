In detail:

- **A Cyclone V PLL's bits checked in the `.rbf` (#9219):** a test reads back the `.rbf` the Silinx toolchain writes for the
  Clocking Wizard's `altera_pll` and compares each of the PLL's settings with Quartus Prime 17.0.2's and with the wizard's.
