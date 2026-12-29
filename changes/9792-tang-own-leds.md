In short:

- **The FPGA examples light the board's own LEDs on the Tang Nano 4K, the Tang Nano 1K and the Tang Primer 25K too:** a new
  project's first LEDs are the board's, so that it shows something with no part wired. A project already made keeps its pins.

In detail:

- **An example's LEDs on the board's own first on three more boards (#9792):** `led<0>` on the Tang Nano 4K's LED, `led<0..2>` on
  the Tang Nano 1K's RGB LED (a top with `LED_LOW`; gates-fpga's by its inverter), `led<0..1>` on the Tang Primer 25K Dock's READY and
  DONE, its + VGA board's too (that a design lights these two is not verified on a board). The display's lines that were on the
  first two boards' LEDs are on the header pins this frees: the 4K's point on P6_1, at 2.5 V, the 1K's AN0 to AN2 on P5_1 to P5_3.
- **New Project's mark (#9792):** "shows nothing on this board alone" is now for vga-fpga alone on these boards, and for the
  Papilio One's examples but uart-fpga.
- **A project made before (#9792)** keeps its pins, and its display shows the same on the bench, the board's LEDs lit by its lines.
