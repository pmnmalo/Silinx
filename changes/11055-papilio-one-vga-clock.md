In short:

- **vga-fpga on the Papilio One gives a 60 Hz picture:** it ran 27 % too fast on its 32 MHz clock; the FPGA's DCM makes the
  pixels' clock now.

In detail:

- **The Papilio One's pixels' clock (#11055):** 25.143 MHz from the board's 32 MHz by a DCM_SP (11/14), HSYNC at 31.43 kHz, in the
  project's `vga_clock.vhd`, as on the boards of a slower clock (#10609). A project already made changes only when its board is
  set again. Not tried on a board. Tests: example-clock.
