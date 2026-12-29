In short:

- **A board run by itself keeps its parts:** Try it and Simulate Device of one board run with what is wired to it (its
  LCD, LEDs and buttons) whatever other device is on the bench.

In detail:

- **A board run by itself on a bench of several devices (#11285):** the bench's circuit was left out of the run, with no
  message, unless every board on it ran: its LCD stayed blank and its buttons had no effect. It runs now with the
  devices that run; one that does not run stays on the bench, its pins driven by nothing, and a warning names it when something
  is wired to it. A device that does not run no longer has its missing constraints file warned of by the MCP server's
  `simulate` and `try_it`.
