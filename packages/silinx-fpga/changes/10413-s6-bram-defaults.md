In short:

- **Spartan-6:** an instantiated block RAM whose port width is left out takes that port as unused, Xilinx's default, not as 36 or 18
  bits wide.

In detail:

- **An instantiated block RAM's parameters left out on the Spartan-6 (#10413)** take Xilinx's defaults, all of them written in the
  XDL. A width left out (`DATA_WIDTH_A`, `DATA_WIDTH_B`) was taken as 36 bits (RAMB16BWER) or 18 (RAMB8BWER), and the bitstream was
  that block's. The reset's and the write's settings left out had the right bits, but ISE refused the XDL without them.
  Tests: s6-bram-defaults.
