In short:

- **Faster circuits on the Spartan-6 boards:** Place & Route routes the critical connections again on the pins of their LUTs reached soonest,
  which shortens the period.

In detail:

- **The Spartan-6's critical connections on faster LUT pins (#10332):** the packer gives a LUT's nets to its pins in order and
  nextpnr routes to the pins it is given. After each seed's routing (`fpga/s6/faster-pins.js`), with every site where it is, the
  connections of each clock's slowest path take the pin of their LUT, and the route on free switches, that make the period the
  shortest; the net on that pin takes the one left, and the LUT's equations are rewritten for its pins. No clock's period, path
  between clocks, path at a pad or hold time is made worse. The seed kept is the fastest after it. The console gives the
  period before and after.
