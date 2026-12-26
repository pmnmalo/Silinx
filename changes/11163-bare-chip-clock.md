In short:

- **An FPGA chip with no board runs at its design's clock:** its clock source is at 50 MHz (or what the design says), not
  50 Hz, so clock-fpga shows its four digits and counts the seconds, as on a board. A bench made before is corrected when its
  project opens.
- **Try it's panel:** a clock source is not among the inputs any more; its name and frequency are on a row of their own.

In detail:

- **A bare FPGA chip's bench gave its design 50 Hz where it is written for 50 MHz (#11163):** one digit lit, the clock stopped.
  Its clock source is now at the top's `CLK_HZ`, else at its constraints' period, else at 50 MHz, in every family. Beside an FPGA a
  clock source goes up to 200 MHz; above 50 Hz it is the clock of the FPGA it is wired to, run by the FPGA's engine as a board's
  oscillator (`core/bench-own-clock.js`), not an event of the circuit at each edge.
- Check and Try it warn when a clock source is not at the frequency the design is written for, and when a fast one has
  another part on its wire. A bench made before, its source at 50 Hz, is set to its design's frequency when its project opens, its
  version before kept; one the user set to 50 Hz, or wired to another part, is left.
- Try it's panel says each clock source's name and frequency, with no level, on the row Clocks; the bench's lamps are its
  Outputs (it said "No outputs"), and its rate counts the FPGAs and processors with no board (it said "0 devices").
