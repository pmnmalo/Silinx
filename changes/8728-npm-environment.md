In detail:

- **The npm packages published from the environment npm (#8728):** the publish jobs of silinx-fpga, silinx-pic24,
  @silinx/avr-gcc and the MSP430 and XC16 toolchains run in the environment `npm`, which takes the packages' version
  tags only and which npm's trusted publishers name.
