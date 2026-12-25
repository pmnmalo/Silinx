In short:

- The examples build on the Spartan-3E Starter Kit: the seven-segment display it has not is wired to its headers J1, J2 and J4.

In detail:

- **The Spartan-3E Starter Kit's headers (#8997):** its board data has the 6-pin accessory headers J1, J2 and J4 and the free
  pins of its FX2 connector, from Xilinx's UG230 (chapter 15); they were not tried on a board. The examples' ports the kit has
  no part for go on them, each with its warning, so that all twelve build where gates-fpga alone did: the display on J1, J2 and
  J4, isqrt's, micro80's and selftest's switches 4 to 7 on the FX2 connector, pulled to off, vga's colours past their first bit on J1
  and J2 (its VGA connector stays one bit a colour). A new project's bench has the display wired to the headers. The bench's
  part has the three headers' pins, its 3V3 and GND too; a project made before keeps its pins and its bench.
