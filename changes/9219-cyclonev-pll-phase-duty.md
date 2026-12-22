In detail:

- **A Cyclone V PLL's phase shifts and duty cycles in simulation (#9219):** an `altera_pll` written by hand is simulated with them;
  they were ignored, with no message. The Silinx toolchain still refuses them (Quartus Prime takes them).
- **A Cyclone V PLL checked without a board (#9219):** the wizard's module in VHDL built to its `.rbf` and the PLL's bits read back,
  the 25 / 40 / 100 MHz case and the fractional-N audio clocks planned, simulated in both languages and built.
