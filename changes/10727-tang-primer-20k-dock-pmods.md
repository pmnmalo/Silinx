In short:

- **Tang Primer 20K:** its Dock's Pmods and DIP switch are where the board has them on the bench; a circuit saved before keeps
  its connections.

In detail:

- **The Tang Primer 20K Dock's Pmods and DIP switch in their places (#10727):** the four Pmods were drawn in the opposite order,
  each turned end for end, so a wire placed by the drawing reached another pin of the real board. By Sipeed's schematic and
  board map of the Dock, PMOD3 is at the left, under DISPLAY, and PMOD0 at the right, under GPIO; each has its 3V3 and GND at its
  left end, and each signal is in the row the board has it in. The DIP switch has SW5 at the top and SW1 at the bottom. Each
  pin's name and FPGA pin are as they were; the + VGA board's module is over the same pins. A circuit saved before has its
  wires' ends moved with their pins as it is read, once.
