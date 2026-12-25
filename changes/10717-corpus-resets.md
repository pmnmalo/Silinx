In detail:

- **The designs corpus drives each design's reset, and says when a comparison tells nothing (#10717):** the netlist's comparison with the RTL knew a reset by a list of names, so
  `i_rst`, `i_Rst_L`, `rst_i`… were driven at random and an active-low `rst` was held; these designs hardly ran, and passed. The reset is now the manifest's, or the input that
  clears the netlist's flip-flops, at its level. A comparison whose outputs never change is `idle`, no longer `pass`. The designs concerned (serv, the nandland SPI, sha1,
  the IWLS SPIs, I2C, PCM and USB PHY, Femtorv32, light8080) pass, compared while they run.
