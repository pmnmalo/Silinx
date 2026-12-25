In short:

- **vga-fpga gives a picture on boards with a 10 or 12 MHz clock:** the iCEBreaker + VGA, the iCEstick + VGA, the GateMate
  Evaluation Board + VGA and the Elbert V2. The FPGA's own PLL or DCM makes the pixels' clock.
- **The Board Emulator runs the iCE40's and the GateMate's PLLs at full speed,** and its VGA monitor sees every pixel of a
  picture whose clock is faster than the board's.

In detail:

- **vga-fpga's pixels' clock (#10609):** a project of the example on these boards has one more source, `vga_clock.vhd`, its
  family's PLL (SB_PLL40_PAD, SB_PLL40_CORE, CC_PLL) or DCM (DCM_SP): 25.125 or 25.2 MHz, HSYNC at 31.4 or 31.5 kHz, where it was
  at 15 or 12.5 kHz. The design is in reset until that clock is locked. The other boards' projects are unchanged. Changing a project's board puts it in or takes it away, and the
  console says so (`core/example-clock.js`). Tests: example-clock, examples-gatemate, ise/examples (the Elbert V2's).
- **The compiled engine (#10609)** has models of SB_PLL40_CORE, SB_PLL40_PAD and CC_PLL (`core/compiled-prims-pll.js`), and in a
  design with a PLL's or a DCM's clock faster than the board's its VGA monitor samples at each step of the clocks, not once a
  cycle of the board's; in any other it is as it was. Tests:
  compiled-sim, example-clock.
- **GateMate primitives in a design (#10692):** a CC_PLL, a CC_BUFG… instantiated in a design is synthesized: it was refused as a
  netlist's.
