In short:

- **Tang Nano 9K:** its header's pins 79 to 86 are at 1.8 V, as on the board, in the constraints and on the bench.

In detail:

- **The Tang Nano 9K's J7 pins of bank 3 at 1.8 V (#9709):** Sipeed's pinout diagram has the pins 79 to 86 in the bank its
  LEDs and buttons are in, at 1.8 V; the board's description had the breadboard's display and VGA on them at 3.3 V. The
  resources' I/O standards (LVCMOS18, a pin's own where its resource has both) and the bench's part follow each pin's bank.
  The guide says which of the display's and the VGA's signals are at 1.8 V.
