In short:

- **A Zynq's PL's interrupt simulated, and an example of it:** Simulate Bench and Try it run a program that the logic interrupts, its
  PS's program simulated as compiled ARM code. The new example **irq-zynq** shows it. It was not tried on a real board.

In detail:

- **The interrupt in the simulation (#4692):** the PS's model has its interrupt controller's registers for IRQ_F2P[0], and the module's
  output reaches it 1 µs late. A request answered calls the function once; one never answered, over and over. The C interpreter
  refuses such a map, and names the setting to change.
- **The example irq-zynq (#4692):** a counter on a Zybo Z7 that interrupts the program at each step; the program sleeps until then and
  prints the count.
