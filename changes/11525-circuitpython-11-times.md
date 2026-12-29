In detail:

- **Tests of a bench's Try it with CircuitPython 11 (#11525):** `uart-fpga-pico` runs for 400 ms, not 300: the Pico's first
  byte leaves 3 ms later than with CircuitPython 10.3.2, the firmware's own start-up. The grading guide says that in a bench
  a program with variables of its own starts at about 320 ms.
