In short:

- **Try it with parts wired to an FPGA board** runs faster: blinky on the Tang Nano 20K, its display and two LEDs on the bench,
  takes about 40% less computer time; other boards 15% (blinky on the Tang Primer 25K, the least) to 43% less (gates on the
  Tang Nano 4K). An FPGA board with nothing wired to it is no slower.

In detail:

- An FPGA wired to parts on the bench runs a microsecond at a time (its wires' delay), and each of these short runs cost more
  than the design's own clock cycles in it (#10520). The compiled engine's oscilloscope probes no longer slow a run when none is
  on, and the time each LED and digit is lit is added up when it changes or is read, not at the end of every run. The bench's
  scheduler and a circuit with nothing changing do no needless work in a microsecond. The results are the same, on every board.
