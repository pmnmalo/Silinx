In short:

- **Zybo Z7, Arty Z7, Arty A7, Arty S7, Nexys 3 and Atlys:** the Pmods' pins are where the boards have them on the bench; a
  circuit saved before keeps its connections.

In detail:

- **Six more Digilent boards' Pmods' pins in their places (#10440):** the pins 1–6 were in the row by the edge, and on
  a bottom edge pin 1 was at the left; each board's reference manual shows them in the upper row of the socket, pin 1
  at the right seen from outside: the row away from the edge. Each pin's FPGA pin is as it was. A circuit saved before
  has its wires' ends moved with their pins as it is read, once, as the Basys 3's (#9710). A board changed for one
  whose pins did not move no longer keeps the mark of it (`pinout`) in the bench's file. On the Arty A7's drawing, the
  Pmods' GND and VCC are written under their pins, 5 and 6, as its manual's photo has them: they were one pin to the
  left.
