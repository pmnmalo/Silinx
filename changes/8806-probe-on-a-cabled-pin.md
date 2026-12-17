In short:

- **An oscilloscope on a cabled pin:** a probe on the bench can read a board's pin that a cable also carries, such as an
  FPGA's UART TX cabled to a terminal. Check Bench no longer refuses it, and Try it no longer stops with "'fpga.tx'
  already drives a link".

In detail:

- **A board's output read by a cable and by the bench's circuit (#8806):** Check Bench now refuses a circuit's pin only
  when a cable drives that pin (two drivers). The bench's scheduler (`core/bench-sim.js`) lets one output drive several
  links, each with its own kind and lag.
