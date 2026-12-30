In detail:

- **Check Constraints asks no pin for a Zynq's ports joined to its processor (#11742):** its register map's registers, their strobes, its interrupt
  and the PS's clock. A build of `regs-zynq` has no warning again; a port that leaves the chip with no pin is still said.
