In short:

- **DE0-Nano:** the pin 1 of its header JP2 (GPIO 1) is at the right end, as on the board. A circuit saved before keeps its wires
  on their pins.

In detail:

- **The DE0-Nano's JP2 the right way round (#10730):** the header along the bottom edge was drawn, and wired, from left to right as
  JP1. By Terasic's user manual (Figure 3-9) its pin 1 is at the right end of the inner row, so each hole now reaches the
  FPGA pin, the 5 V, the 3.3 V or the GND that the board has there. A wire saved on one of JP2's pins moves with it.
