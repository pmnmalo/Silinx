In short:

- **Simulation:** selecting a signal in the wave window no longer sends the Simulation tab's tree back to its top: it keeps
  its place and shows the simulated test bench's row.

In detail:

- **The processes' tree drawn again keeps its scroll (#11872):** `renderProcessTree` emptied its box, which went back to its
  top at every redraw (a wave row selected, a state changed); the scroll of the boxes holding it is restored, and the
  Simulation tab's tree scrolls its selected row, the instance shown in Objects, into view.
