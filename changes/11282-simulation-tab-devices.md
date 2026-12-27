In short:

- **The Design, Simulation and Implementation tabs' trees look the same**: the same rows, one step to the right a level, the
  mark of a state (done, out of date, failed) right after the name, a long name cut with "…" and shown whole as its tip.
- **The Simulation tab shows the device**, with one device too, and the test benches under whose they are: the device's, the
  bench's own, the Library's. The tree stays while a test bench is simulated.

In detail:

- **The Simulation tab with a test bench simulated (#11282):** the tree stays as it was: the project's row, with several
  devices Simulation Properties… and Simulate Bench, each device's row with its runs; the simulated test bench's row, in its
  place, is the one that opens into its instances and processes, the Objects under the tree. With several devices it became a
  single device's tree, so no other device could be simulated from it until the simulation was closed. A test bench simulated
  already is brought to the front from its row.
- **A single device's Simulation tab has the device's row (#11282)**, its menu and its Simulate Device as with several devices;
  the test benches are listed under whose they are: a device's under its row, the bench's own (`sim/`) under the project's,
  the Library's (`lib/sim/`) under a Library row. The MCP's `project_info` says whose each one is (`simulationTree`: `device`,
  `place`).
- **[Add] on the project's row with several devices too (#11282):** New Test Bench… makes the bench's own, in `sim/`; the row
  has a menu, a single device's with Simulate Bench and Simulation Properties…. It was a single device's alone.
- **Test benches of one name in several places (part of #11308):** the Simulation tab lists each place's own, and its row's
  commands act on that one; it listed one alone, the last device's.
- **One row for every tree (#11282):** the arrow, the icon, the name, the state's mark, the badges, what is in brackets, the
  tags, in the Design pane, the Simulation tab and the Implementation tab, before a run and with a simulation open; an
  instance is `uut : clock` everywhere, the top module is bold in the Implementation tab too. An empty place was kept for a
  process's state before the icon of some rows only. A Library
  module's uses (×N) are after its badges. A guided lab's ✓ and a class's marks are after the names too.
