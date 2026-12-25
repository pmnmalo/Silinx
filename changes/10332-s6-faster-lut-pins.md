In short:

- **Faster circuits on the Spartan-6 boards:** Place & Route routes the critical connections again on the pins of their LUTs reached soonest,
  which shortens the period: by about 16 % on average by ISE's timing, on eight designs. micro80-fpga now meets the Mimas V2's 100 MHz.

In detail:

- **The Spartan-6's critical connections on faster LUT pins (#10332):** the packer gives a LUT's nets to its pins in order and
  nextpnr routes to the pins it is given. After each seed's routing (`fpga/s6/faster-pins.js`), with every site where it is, the
  connections of each clock's slowest path take the pin of their LUT, and the route on free switches, that make the period the
  shortest; the net on that pin takes the one left, and the LUT's equations are rewritten for its pins. No clock's period, path
  between clocks, path at a pad or hold time is made worse. The seed kept is the fastest after it. The console gives the
  period before and after. By ISE's trce, eight designs (clock and micro80 on the Nexys3 and
  the Atlys, stopwatch on the Nexys3, one with LUT RAMs, one with shift registers, one of LUTs with both outputs) are 10 to 26 %
  shorter (micro80 on the Atlys counted against the placement kept without the step), their DRC clean and their bitstreams ISE's
  byte for byte; by Silinx's timing the 44 examples and boards are 7.9 to 32.2 % shorter, 18.6 % on average.
- **micro80-fpga meets the Mimas V2's 10 ns clock (#9940):** 9.07 ns by ISE's trce, 9.01 by Silinx's timing
  (10.69 before); its warning is gone.
  Tests: s6-faster-pins, nextpnr-s6, examples-nextpnr-s6.
