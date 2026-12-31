In short:

- On the Artix-7, Spartan-7 and Zynq-7000 boards, the maximum frequency counts every path from a **block RAM read more than 18 bits
  wide**: some designs said to meet their clock are now said not to.

In detail:

- **A 7-series block RAM read more than 18 bits wide (#12094)**: nextpnr takes the outputs of its upper half as clocked by the RAM's
  other port; with that clock tied off, as a ROM's, their paths were in no clock's frequency and the constraints could be said met
  over them. They are now timed on the clock that reads the RAM: in the log, the reports, the Design Summary and
  the choice of the best seed. The example micro80-fpga does not meet 100 MHz on the Basys 3 (98.61 MHz), the Nexys A7 (99.76), the
  Arty A7 (98.07 and 96.39) and the Boolean (94.22), by nextpnr's estimate (#12095).
