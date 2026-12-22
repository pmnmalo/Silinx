In short:

- **Try it's buttons:** a click made just after a run starts is no longer let go too soon for a design's debouncer on
  a slow computer.

In detail:

- **An FPGA board's button clicked as a run starts (#9207):** a button let go is held for 100 ms of the board's time, a
  second of the user's at most. That second was foreseen from the run's rate, measured many times too low while the
  engine warms up, so the click ended early (0.6 s on an engine ten times slower) and a 20 ms debouncer could miss it.
  The second is now counted as it passes, while the board runs (`core/emulate-press.js`).
