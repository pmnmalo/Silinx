In short:

- **Elbert V2:** its drawing has the board's real size, headers and buttons, and its LED0 is D8, the leftmost; a circuit saved
  before keeps its connections.

In detail:

- **The Elbert V2's drawing by Numato's schematic and dimensions' figure (#10721):** the board is 122 x 86 mm, not 104 x 75. Its
  headers P1, P2, P4 and P6 are right-angle sockets at its lower edge, pin 1 the upper right one, and P5 is a pin header, pin 1
  the lower left one; Show inside wires each header's signals to those pins. Its LEDs follow the schematic: `led<0>` (P46) is D8,
  the leftmost, and `led<7>` (P55) is D1. Its buttons are round with white caps, and its DIP switch has 8 at the top, where
  DPSwitch0 is. No FPGA pin changes. A circuit saved before has its wires kept on their pins. Its display's segments are as they
  were: Numato's schematic and demo give them differently, and a real board has to decide it.
